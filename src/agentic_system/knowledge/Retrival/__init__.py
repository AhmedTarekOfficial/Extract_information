"""
Modular Electrical Engineering Knowledge Base Preparation & Retrieval Package.

Collection: `fundamentals` (ChromaDB persistent vector store)
Modules:
- `config.py`             : Paths, chunking settings, and curated book catalog.
- `models.py`             : Shared dataclasses across all pipeline stages.
- `pdf_extractor.py`      : Ordered PDF text extraction, OCR fallback, & table detection.
- `structure_detector.py` : Hierarchical Book/Chapter/Section/Subsection segmentation.
- `chunker.py`            : Semantic, equation-aware & table-aware recursive chunking.
- `classifier.py`         : Dynamic topic/subtopic/content_type & Chroma metadata builder.
- `vector_store.py`       : Multilingual embeddings + persistent ChromaDB `fundamentals`.
- `qa_validator.py`       : Automated QA validation & bilingual retrieval smoke tests.
- `report_generator.py`   : Per-book Markdown & JSON ingestion reports.
- `pipeline.py`           : End-to-end orchestrator & CLI entrypoint.
"""

from .config import BOOKS_CATALOG, CHROMA_DB_DIR, COLLECTION_NAME, discover_books
from .vector_store import FundamentalsVectorStore, search_fundamentals


def run_ingestion_pipeline(*args, **kwargs):
    from .pipeline import run_ingestion_pipeline as _run

    return _run(*args, **kwargs)


__all__ = [
    "BOOKS_CATALOG",
    "CHROMA_DB_DIR",
    "COLLECTION_NAME",
    "FundamentalsVectorStore",
    "discover_books",
    "run_ingestion_pipeline",
    "search_fundamentals",
]
