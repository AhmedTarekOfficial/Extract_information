"""
Multilingual embedding pipeline for the VoltSpec / SWEDEC AI RAG system.

Uses ``intfloat/multilingual-e5-base`` via ``sentence-transformers`` (768-dim
normalized vectors supporting Arabic, English, and 90+ languages).

Notes on E5 models:
  - Queries must be prefixed with ``"query: "``
  - Document chunks / passages must be prefixed with ``"passage: "``
  - Output vectors are L2-normalized so cosine similarity equals dot product.
"""

from __future__ import annotations

from functools import lru_cache
import os
from pathlib import Path
from typing import Iterable, Sequence

from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
import numpy as np

from src.agentic_system.knowledge.chunking import chunk_book_file

DEFAULT_EMBEDDING_MODEL = os.getenv(
    "EMBEDDING_MODEL_NAME",
    "intfloat/multilingual-e5-base",
)
DEFAULT_BATCH_SIZE = 32


def _resolve_local_snapshot(model_name: str) -> str | None:
    """Return a local HuggingFace cache snapshot path if the model is already downloaded."""
    candidate = Path(model_name)
    if candidate.exists():
        return str(candidate)

    hf_home = Path(os.getenv("HF_HOME", Path.home() / ".cache" / "huggingface"))
    hub_dir = Path(os.getenv("HUGGINGFACE_HUB_CACHE", hf_home / "hub"))
    model_dir = hub_dir / f"models--{model_name.replace('/', '--')}"
    snapshots_dir = model_dir / "snapshots"
    if not snapshots_dir.is_dir():
        return None

    snapshots = sorted(
        (p for p in snapshots_dir.iterdir() if p.is_dir()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for snap in snapshots:
        if (snap / "config.json").exists():
            return str(snap)
    return None


def _resolve_device(requested_device: str | None = None) -> str:
    device = (requested_device or os.getenv("EMBEDDING_DEVICE", "auto")).strip().lower()
    if device and device != "auto":
        return device
    import torch

    return "cuda" if torch.cuda.is_available() else "cpu"


def _is_e5_model(model_name: str) -> bool:
    return "e5" in model_name.lower()


def _format_e5_text(text: str, prefix: str, apply_e5_prefix: bool) -> str:
    cleaned = text.strip()
    if not apply_e5_prefix:
        return cleaned
    lower = cleaned.lower()
    if lower.startswith("query:") or lower.startswith("passage:"):
        return cleaned
    return f"{prefix}: {cleaned}"


class MultilingualEmbedder(Embeddings):
    """
    LangChain-compatible multilingual embedder powered by SentenceTransformers.

    Can be passed directly to LangChain vector stores (FAISS, Chroma, Qdrant,
    PGVector, etc.) or used standalone for RAG document/query vectorization.
    """

    def __init__(
        self,
        model_name: str = DEFAULT_EMBEDDING_MODEL,
        device: str | None = None,
        normalize_embeddings: bool = True,
        batch_size: int = DEFAULT_BATCH_SIZE,
        local_files_only: bool | None = None,
    ) -> None:
        from sentence_transformers import SentenceTransformer

        self.model_name = model_name
        self.device = _resolve_device(device)
        self.normalize_embeddings = normalize_embeddings
        self.batch_size = batch_size
        self._apply_e5_prefix = _is_e5_model(model_name)

        local_snapshot = _resolve_local_snapshot(model_name)
        load_target = local_snapshot or model_name
        use_local_only = (
            local_files_only if local_files_only is not None else (local_snapshot is not None)
        )

        self.model = SentenceTransformer(
            load_target,
            device=self.device,
            local_files_only=use_local_only,
        )
        get_dim = getattr(
            self.model,
            "get_embedding_dimension",
            self.model.get_sentence_embedding_dimension,
        )
        self.dimension: int = int(get_dim())

    def embed_query(self, text: str) -> list[float]:
        """Vectorize a single search query (Arabic, English, or mixed)."""
        if not text or not text.strip():
            raise ValueError("Query text cannot be empty.")

        formatted = _format_e5_text(text, "query", self._apply_e5_prefix)
        vector = self.model.encode(
            formatted,
            normalize_embeddings=self.normalize_embeddings,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        return vector.astype(np.float32).tolist()

    def embed_documents(
        self,
        texts: list[str],
        batch_size: int | None = None,
    ) -> list[list[float]]:
        """Vectorize a batch of document texts / passages."""
        cleaned = [t for t in texts if t and t.strip()]
        if not cleaned:
            return []

        formatted = [
            _format_e5_text(t, "passage", self._apply_e5_prefix) for t in cleaned
        ]
        vectors = self.model.encode(
            formatted,
            batch_size=batch_size or self.batch_size,
            normalize_embeddings=self.normalize_embeddings,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        return vectors.astype(np.float32).tolist()

    def embed_chunks(
        self,
        chunks: Iterable[Document],
        batch_size: int | None = None,
    ) -> list[tuple[Document, list[float]]]:
        """Vectorize LangChain Document chunks produced by ``chunking.py``."""
        doc_list = [doc for doc in chunks if doc.page_content and doc.page_content.strip()]
        if not doc_list:
            return []

        vectors = self.embed_documents(
            [doc.page_content for doc in doc_list],
            batch_size=batch_size,
        )
        return list(zip(doc_list, vectors))

    def embed_book_file(
        self,
        file_path: str | Path,
        batch_size: int | None = None,
        **chunk_kwargs,
    ) -> list[tuple[Document, list[float]]]:
        """Load, chunk, and vectorize a book (.pdf, .txt, .md) end-to-end."""
        chunks = chunk_book_file(file_path, **chunk_kwargs)
        return self.embed_chunks(chunks, batch_size=batch_size)

    @staticmethod
    def cosine_similarity(
        query_vector: Sequence[float],
        document_vectors: Sequence[Sequence[float]],
    ) -> list[float]:
        """Compute cosine similarity between one query vector and N document vectors."""
        if not document_vectors:
            return []
        q = np.asarray(query_vector, dtype=np.float32)
        docs = np.asarray(document_vectors, dtype=np.float32)
        q_norm = np.linalg.norm(q) + 1e-12
        d_norms = np.linalg.norm(docs, axis=1) + 1e-12
        scores = (docs @ q) / (d_norms * q_norm)
        return scores.tolist()


@lru_cache(maxsize=2)
def get_embedder(
    model_name: str = DEFAULT_EMBEDDING_MODEL,
    device: str | None = None,
) -> MultilingualEmbedder:
    """Return a cached singleton MultilingualEmbedder instance."""
    return MultilingualEmbedder(model_name=model_name, device=device)


def embed_query(text: str, model_name: str = DEFAULT_EMBEDDING_MODEL) -> list[float]:
    return get_embedder(model_name=model_name).embed_query(text)


def embed_documents(
    texts: list[str],
    model_name: str = DEFAULT_EMBEDDING_MODEL,
    batch_size: int = DEFAULT_BATCH_SIZE,
) -> list[list[float]]:
    return get_embedder(model_name=model_name).embed_documents(texts, batch_size=batch_size)


def embed_chunks(
    chunks: Iterable[Document],
    model_name: str = DEFAULT_EMBEDDING_MODEL,
    batch_size: int = DEFAULT_BATCH_SIZE,
) -> list[tuple[Document, list[float]]]:
    return get_embedder(model_name=model_name).embed_chunks(chunks, batch_size=batch_size)


def embed_book_file(
    file_path: str | Path,
    model_name: str = DEFAULT_EMBEDDING_MODEL,
    batch_size: int = DEFAULT_BATCH_SIZE,
    **chunk_kwargs,
) -> list[tuple[Document, list[float]]]:
    return get_embedder(model_name=model_name).embed_book_file(
        file_path,
        batch_size=batch_size,
        **chunk_kwargs,
    )
