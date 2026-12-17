# Local embeddings for VoltSpec

From the project root in a Python 3.13 virtual environment run

    python -m pip install -r requirements.txt
    python -m src.agentic_system.knowledge.embedding
    python -m unittest discover -s tests -p test_embeddings.py -v
    python -m uvicorn src.main:app --port 8002

The second command downloads a pinned English all-MiniLM-L6-v2 model and tokenizer from Hugging Face. Run it once per machine before the tests. Requests use cached files only. Model weights are not bundled.

Open http://127.0.0.1:8002/docs and execute POST /embeddings using examples/embeddings.json. Set include_vectors to true for 384 numbers per chunk. Without a query, the output follows input order. With a query, the service sorts by cosine similarity. Scores measure text similarity and cannot verify engineering values or units.

Pass the chunks array from the metadata upload feature if available, or supply your own objects with text and optional metadata. The endpoint also works without the upload features. For LangChain chunks, call embed_documents(documents) from src.agentic_system.knowledge.embedding.

Limits per request are 64 chunks, 4096 characters per chunk or query and 32768 characters across chunks. Long inputs use nonoverlapping 256-token windows and one normalized pooled vector. This can dilute details. Split long documents before sending. There is no persistent vector store. Search only covers the submitted batch.
