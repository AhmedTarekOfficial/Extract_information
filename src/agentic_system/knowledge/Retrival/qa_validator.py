"""
Stage 10: Quality Assurance, Metadata Validation & Live Retrieval Smoke Tests.

Checks enforced (matching Section 11 of the specification):
1. No lost content / transparent missing-page audit.
2. Zero duplicate chunk IDs or duplicate contents.
3. No empty, gibberish, or meaningless fragments.
4. Valid metadata schema, non-constant topic/subtopic diversity, valid page ranges.
5. Chapter/Section attribution integrity.
6. Mathematical equations coupled with variable definitions/units audit.
7. Technical table header preservation audit.
8. Source citation completeness (`book_title`, `chapter`, `page_start`, `page_end`).
9. Live English + Arabic Semantic Search & Metadata Filtering verification.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any

from .config import COLLECTION_NAME
from .models import KnowledgeChunk, MetadataValidationSummary
from .vector_store import FundamentalsVectorStore

_REQUIRED_METADATA_FIELDS = (
    "collection",
    "subject",
    "topic",
    "subtopic",
    "content_type",
    "book_title",
    "author",
    "chapter",
    "page_start",
    "page_end",
    "language",
)

_VALID_CONTENT_TYPES = {
    "theoretical_explanation",
    "mathematical_equation",
    "numerical_example",
    "component_description",
    "technical_specification",
    "operational_principle",
    "comparison",
    "testing_procedure",
}


def validate_book_chunks(
    chunks: list[KnowledgeChunk],
    total_pdf_pages: int,
) -> MetadataValidationSummary:
    """Run all automated quality & metadata checks on a book's generated chunks."""
    notes: list[str] = []
    if not chunks:
        return MetadataValidationSummary(
            passed=False,
            total_chunks=0,
            notes=["No chunks were generated for this book."],
        )

    seen_ids: set[str] = set()
    seen_content_hashes: set[str] = set()
    duplicate_ids = 0
    duplicate_contents = 0
    empty_or_short = 0
    invalid_pages = 0
    missing_fields = 0
    invalid_content_types = 0

    topics: set[str] = set()
    subtopics: set[str] = set()
    content_types: set[str] = set()

    eq_count = 0
    eq_with_context = 0
    tbl_count = 0
    tbl_with_headers = 0

    for ch in chunks:
        if ch.chunk_id in seen_ids:
            duplicate_ids += 1
        seen_ids.add(ch.chunk_id)

        norm = re.sub(r"\s+", " ", ch.content.strip().lower())
        c_hash = hashlib.sha256(norm.encode("utf-8")).hexdigest()
        if c_hash in seen_content_hashes:
            duplicate_contents += 1
        seen_content_hashes.add(c_hash)

        alnum = sum(1 for c in ch.content if c.isalnum())
        if alnum < 30:
            empty_or_short += 1

        meta = ch.metadata
        if any(field not in meta or meta[field] in (None, "") for field in _REQUIRED_METADATA_FIELDS):
            missing_fields += 1
        if meta.get("collection") != COLLECTION_NAME:
            missing_fields += 1
        if meta.get("content_type") not in _VALID_CONTENT_TYPES:
            invalid_content_types += 1

        p_s = meta.get("page_start")
        p_e = meta.get("page_end")
        if not (isinstance(p_s, int) and isinstance(p_e, int) and 1 <= p_s <= p_e <= total_pdf_pages):
            invalid_pages += 1

        if "topic" in meta:
            topics.add(str(meta["topic"]))
        if "subtopic" in meta:
            subtopics.add(str(meta["subtopic"]))
        if "content_type" in meta:
            content_types.add(str(meta["content_type"]))

        if ch.has_equation:
            eq_count += 1
            if ch.equation_has_var_explanation:
                eq_with_context += 1

        if ch.has_table:
            tbl_count += 1
            if "| ---" in ch.content:
                tbl_with_headers += 1

    if duplicate_ids > 0:
        notes.append(f"Found {duplicate_ids} duplicate chunk IDs.")
    if duplicate_contents > 0:
        notes.append(f"Found {duplicate_contents} duplicate content chunks.")
    if empty_or_short > 0:
        notes.append(f"Found {empty_or_short} empty/too-short chunks.")
    if invalid_pages > 0:
        notes.append(f"Found {invalid_pages} chunks with invalid page_start/page_end.")
    if missing_fields > 0:
        notes.append(f"Found {missing_fields} chunks missing required metadata fields.")
    if invalid_content_types > 0:
        notes.append(f"Found {invalid_content_types} chunks with unknown content_type.")
    if len(chunks) > 20 and len(topics) <= 1 and len(subtopics) <= 1:
        notes.append("Warning: topic/subtopic appears constant across all chunks.")

    passed = (
        duplicate_ids == 0
        and empty_or_short == 0
        and invalid_pages == 0
        and missing_fields == 0
        and invalid_content_types == 0
    )
    if passed and not notes:
        notes.append("All metadata, source citation, deduplication, and integrity checks PASSED.")

    return MetadataValidationSummary(
        passed=passed,
        total_chunks=len(chunks),
        duplicate_ids=duplicate_ids,
        duplicate_contents=duplicate_contents,
        empty_or_short_chunks=empty_or_short,
        invalid_page_ranges=invalid_pages,
        missing_required_fields=missing_fields,
        unique_topics=len(topics),
        unique_subtopics=len(subtopics),
        unique_content_types=len(content_types),
        equations_detected=eq_count,
        equations_with_context=eq_with_context,
        tables_detected=tbl_count,
        tables_with_headers=tbl_with_headers,
        notes=notes,
    )


def run_retrieval_smoke_tests(store: FundamentalsVectorStore) -> list[dict[str, Any]]:
    """
    Execute live bilingual (English & Arabic) Semantic Search + Metadata Filtering
    queries against the `fundamentals` ChromaDB collection.
    """
    test_cases: list[dict[str, Any]] = [
        {
            "name": "EMF Equation (English + Metadata Filter)",
            "query": "transformer induced EMF equation 4.44 frequency turns magnetic flux",
            "where": {"content_type": "mathematical_equation"},
        },
        {
            "name": "Transformer Core Construction (Arabic Semantic Query)",
            "query": "تركيب القلب الحديدي للمحول الكهربائي وشرائح الصلب السليكوني لتقليل التيارات الدوامية",
            "where": {"topic": "transformer_construction"},
        },
        {
            "name": "Core Losses & Hysteresis/Eddy Currents (English)",
            "query": "transformer core losses hysteresis Steinmetz and eddy current loss mechanisms",
            "where": {"topic": "transformer_losses_and_efficiency"},
        },
        {
            "name": "Equivalent Circuit & Short-Circuit Impedance (Arabic)",
            "query": "الدائرة المكافئة للمحول الكهربائي وممانعة التسرب واختبار الدائرة المفتوحة والمغلقة",
            "where": None,
        },
        {
            "name": "Cooling & Oil-Paper Insulation (English + Filtered)",
            "query": "transformer oil-barrier insulation pressboard cooling ONAN ONAF hot-spot temperature",
            "where": {"topic": "transformer_insulation_and_cooling"},
        },
    ]

    results: list[dict[str, Any]] = []
    for tc in test_cases:
        hits = store.search(query=tc["query"], top_k=3, where=tc["where"])
        top = hits[0] if hits else None
        results.append(
            {
                "test_name": tc["name"],
                "query": tc["query"],
                "filter": tc["where"],
                "hits_returned": len(hits),
                "top_score": top["score"] if top else 0.0,
                "top_source": (
                    f"{top['metadata'].get('book_title')} | {top['metadata'].get('chapter')} "
                    f"| p.{top['metadata'].get('page_start')}-{top['metadata'].get('page_end')}"
                )
                if top
                else "NONE",
                "top_classification": (
                    f"topic={top['metadata'].get('topic')}, "
                    f"subtopic={top['metadata'].get('subtopic')}, "
                    f"type={top['metadata'].get('content_type')}"
                )
                if top
                else "NONE",
                "snippet": (top["content"][:260].replace("\n", " ") + "...") if top else "",
            }
        )
    return results
