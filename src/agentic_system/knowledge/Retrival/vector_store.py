"""
Stage 8 & 9: Embedding Generation & ChromaDB Persistent Vector Store (`fundamentals`).

Responsibilities:
- Generate 768-dim L2-normalized multilingual embeddings from actual chunk content
  using the project's `MultilingualEmbedder` (`intfloat/multilingual-e5-base`).
- Store records in persistent ChromaDB collection `fundamentals` (cosine space).
- Guarantee zero duplicate records on re-runs via deterministic chunk IDs,
  pre-existing ID filtering, and idempotent `upsert`.
- Expose Semantic Search + Metadata Filtering for the Transformer Design Agent
  (supporting both English and Arabic queries seamlessly).
"""

from __future__ import annotations

import logging
from collections import Counter
from pathlib import Path
from typing import Any

import chromadb

from src.agentic_system.knowledge.embedding import (
    DEFAULT_EMBEDDING_MODEL,
    MultilingualEmbedder,
    get_embedder,
)

from .config import (
    CHROMA_DB_DIR,
    CHROMA_UPSERT_BATCH_SIZE,
    COLLECTION_NAME,
    EMBEDDING_BATCH_SIZE,
)
from .models import KnowledgeChunk

logger = logging.getLogger(__name__)


class FundamentalsVectorStore:
    """Persistent ChromaDB interface for the `fundamentals` engineering knowledge base."""

    def __init__(
        self,
        persist_dir: str | Path = CHROMA_DB_DIR,
        collection_name: str = COLLECTION_NAME,
        embedding_model: str = DEFAULT_EMBEDDING_MODEL,
        embedder: MultilingualEmbedder | None = None,
    ) -> None:
        self.persist_dir = Path(persist_dir)
        self.persist_dir.mkdir(parents=True, exist_ok=True)
        self.collection_name = collection_name
        self.embedding_model = embedding_model
        self._embedder = embedder

        self.client = chromadb.PersistentClient(path=str(self.persist_dir))
        self.collection = self.client.get_or_create_collection(
            name=self.collection_name,
            metadata={
                "hnsw:space": "cosine",
                "description": "Electrical Engineering & Transformer Fundamentals Knowledge Base",
                "embedding_model": self.embedding_model,
            },
        )

    @property
    def embedder(self) -> MultilingualEmbedder:
        if self._embedder is None:
            self._embedder = get_embedder(model_name=self.embedding_model)
        return self._embedder

    def count(self) -> int:
        return int(self.collection.count())

    def get_existing_ids(self, candidate_ids: list[str]) -> set[str]:
        """Return subset of `candidate_ids` already persisted in the collection."""
        if not candidate_ids:
            return set()
        existing: set[str] = set()
        step = 500
        for i in range(0, len(candidate_ids), step):
            batch = candidate_ids[i : i + step]
            res = self.collection.get(ids=batch, include=[])
            existing.update(res.get("ids") or [])
        return existing

    def upsert_chunks(
        self,
        chunks: list[KnowledgeChunk],
        skip_existing: bool = True,
        embed_batch_size: int = EMBEDDING_BATCH_SIZE,
        upsert_batch_size: int = CHROMA_UPSERT_BATCH_SIZE,
    ) -> tuple[int, int]:
        """
        Embed actual chunk content and upsert into ChromaDB `fundamentals`.

        Returns:
            (newly_embedded_and_stored_count, skipped_already_existing_count)
        """
        if not chunks:
            return 0, 0

        # Deduplicate incoming list by chunk_id
        deduped: list[KnowledgeChunk] = []
        seen: set[str] = set()
        for ch in chunks:
            if ch.chunk_id not in seen:
                seen.add(ch.chunk_id)
                deduped.append(ch)

        skipped = 0
        to_process = deduped
        if skip_existing:
            existing_ids = self.get_existing_ids([c.chunk_id for c in deduped])
            if existing_ids:
                to_process = [c for c in deduped if c.chunk_id not in existing_ids]
                skipped = len(deduped) - len(to_process)

        if not to_process:
            return 0, skipped

        stored = 0
        total = len(to_process)
        for start in range(0, total, upsert_batch_size):
            batch = to_process[start : start + upsert_batch_size]
            texts = [c.content for c in batch]
            ids = [c.chunk_id for c in batch]
            metadatas = [c.metadata for c in batch]

            # Generate embeddings from ACTUAL chunk content using E5 passage prefix
            vectors = self.embedder.embed_documents(texts, batch_size=embed_batch_size)
            self.collection.upsert(
                ids=ids,
                documents=texts,
                embeddings=vectors,
                metadatas=metadatas,
            )
            stored += len(batch)
            logger.info(
                "  Upserted %d/%d chunks into '%s' (total in DB: %d)",
                stored,
                total,
                self.collection_name,
                self.count(),
            )

        return stored, skipped

    def search(
        self,
        query: str,
        top_k: int = 5,
        where: dict[str, Any] | None = None,
        where_document: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        """
        Perform Semantic Search with optional ChromaDB Metadata Filtering.
        Accepts English, Arabic, or mixed queries via `multilingual-e5-base`.
        """
        query_vec = self.embedder.embed_query(query)
        kwargs: dict[str, Any] = {
            "query_embeddings": [query_vec],
            "n_results": top_k,
            "include": ["documents", "metadatas", "distances"],
        }
        if where:
            kwargs["where"] = where
        if where_document:
            kwargs["where_document"] = where_document

        res = self.collection.query(**kwargs)
        ids = (res.get("ids") or [[]])[0]
        docs = (res.get("documents") or [[]])[0]
        metas = (res.get("metadatas") or [[]])[0]
        dists = (res.get("distances") or [[]])[0]

        hits: list[dict[str, Any]] = []
        for cid, doc, meta, dist in zip(ids, docs, metas, dists):
            hits.append(
                {
                    "id": cid,
                    "score": round(1.0 - float(dist), 4),
                    "distance": round(float(dist), 4),
                    "metadata": meta,
                    "content": doc,
                }
            )
        return hits

    def get_collection_stats(self) -> dict[str, Any]:
        """Compute aggregate statistics across all stored records."""
        total = self.count()
        if total == 0:
            return {"total_records": 0, "by_book": {}, "by_topic": {}, "by_content_type": {}}

        by_book: Counter[str] = Counter()
        by_topic: Counter[str] = Counter()
        by_type: Counter[str] = Counter()
        has_eq = 0
        has_tbl = 0

        # Read metadata in pages to keep memory low
        offset = 0
        page_size = 1000
        while offset < total:
            batch = self.collection.get(limit=page_size, offset=offset, include=["metadatas"])
            metas = batch.get("metadatas") or []
            if not metas:
                break
            for m in metas:
                by_book[str(m.get("book_title", "Unknown"))] += 1
                by_topic[str(m.get("topic", "unknown"))] += 1
                by_type[str(m.get("content_type", "unknown"))] += 1
                if m.get("has_equation"):
                    has_eq += 1
                if m.get("has_table"):
                    has_tbl += 1
            offset += len(metas)

        return {
            "collection": self.collection_name,
            "persist_dir": str(self.persist_dir),
            "embedding_model": self.embedding_model,
            "total_records": total,
            "chunks_with_equations": has_eq,
            "chunks_with_tables": has_tbl,
            "by_book": dict(by_book.most_common()),
            "by_topic": dict(by_topic.most_common()),
            "by_content_type": dict(by_type.most_common()),
        }


def search_fundamentals(
    query: str,
    top_k: int = 5,
    where: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Convenience helper for querying the persisted `fundamentals` collection."""
    store = FundamentalsVectorStore()
    return store.search(query=query, top_k=top_k, where=where)
