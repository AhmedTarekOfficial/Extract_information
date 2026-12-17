"""Local sentence embeddings. Run this module once to download the model."""
from threading import Lock

import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer

MODEL = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
DIMENSIONS = 384
_lock = Lock()
_backend = None


def load_model(*, download=False):
    global _backend
    with _lock:
        if _backend is None:
            def path(filename):
                return hf_hub_download(MODEL, filename, revision=REVISION,
                                       local_files_only=not download)

            tokenizer = Tokenizer.from_file(path("tokenizer.json"))
            tokenizer.enable_truncation(max_length=256, stride=0)
            tokenizer.no_padding()
            options = ort.SessionOptions()
            options.intra_op_num_threads = 2
            session = ort.InferenceSession(path("onnx/model.onnx"), options,
                                           providers=["CPUExecutionProvider"])
            _backend = tokenizer, session
        return _backend


def embed_texts(texts: list[str]) -> list[list[float]]:
    """One unit vector per input in order. Include overflow windows for long chunks."""
    if not texts:
        return []
    if any(not isinstance(t, str) or not t.strip() for t in texts):
        raise ValueError("Each input must contain text")
    tokenizer, session = load_model()
    windows = []
    sums = np.zeros((len(texts), DIMENSIONS), dtype=np.float32)
    for index, text in enumerate(texts):
        encoded = tokenizer.encode(text)
        for part in [encoded, *encoded.overflowing]:
            windows.append((index, part.ids))

    for start in range(0, len(windows), 8):
        batch = windows[start:start + 8]
        width = max(len(ids) for _, ids in batch)
        tokens = np.zeros((len(batch), width), dtype=np.int64)
        mask = np.zeros_like(tokens)
        for i, (_, ids) in enumerate(batch):
            tokens[i, :len(ids)] = ids
            mask[i, :len(ids)] = 1
        hidden = session.run(["last_hidden_state"], {
            "input_ids": tokens, "attention_mask": mask,
            "token_type_ids": np.zeros_like(tokens),
        })[0]
        # Pool only real tokens. L2 normalization cancels the mean divisor.
        for i, (index, ids) in enumerate(batch):
            sums[index] += hidden[i, :len(ids)].sum(axis=0)

    norms = np.linalg.norm(sums, axis=1, keepdims=True)
    if not np.isfinite(norms).all() or (norms == 0).any():
        raise RuntimeError("Invalid model output")
    return (sums / norms).tolist()


def embed_documents(documents):
    """Accept LangChain Documents from chunk_documents without mutating them."""
    items = list(documents)
    vectors = embed_texts([doc.page_content for doc in items])
    return [{"text": doc.page_content, "metadata": dict(doc.metadata), "embedding": vector}
            for doc, vector in zip(items, vectors, strict=True)]


if __name__ == "__main__":
    load_model(download=True)
    print(f"{MODEL} ready. Vector size: {len(embed_texts(['Voltage'])[0])}")
