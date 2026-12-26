"""
Stage 11: Final Report Generation (Markdown + JSON).

Produces the per-book and collection-level report mandated by Section 12:
- Book Title
- Number of Pages (Total / Processed / Excluded)
- Number of Extracted Sections
- Number of Generated Chunks
- Number of Embeddings
- Extraction Issues
- Missing Pages
- Metadata Validation Results
- Ingestion Status
Plus ChromaDB collection statistics and live Arabic/English retrieval test results.
"""

from __future__ import annotations

import json
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import COLLECTION_NAME, REPORT_JSON_PATH, REPORT_MD_PATH
from .models import BookReport


def generate_reports(
    book_reports: list[BookReport],
    collection_stats: dict[str, Any],
    smoke_tests: list[dict[str, Any]],
    md_path: Path = REPORT_MD_PATH,
    json_path: Path = REPORT_JSON_PATH,
) -> tuple[Path, Path]:
    """Write both Markdown and JSON reports to disk."""
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    payload = {
        "generated_at": timestamp,
        "collection_name": COLLECTION_NAME,
        "collection_stats": collection_stats,
        "books": [asdict(r) for r in book_reports],
        "retrieval_smoke_tests": smoke_tests,
    }
    json_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    # Build Markdown report
    lines: list[str] = [
        f"# Electrical Engineering Knowledge Base Ingestion Report (`{COLLECTION_NAME}`)",
        "",
        f"- **Generated At:** {timestamp}",
        f"- **ChromaDB Collection:** `{COLLECTION_NAME}`",
        f"- **Persistence Directory:** `{collection_stats.get('persist_dir', '')}`",
        f"- **Embedding Model:** `{collection_stats.get('embedding_model', '')}`",
        f"- **Total Records in Collection:** **{collection_stats.get('total_records', 0):,}**",
        f"- **Chunks with Mathematical Equations:** {collection_stats.get('chunks_with_equations', 0):,}",
        f"- **Chunks with Structured Technical Tables:** {collection_stats.get('chunks_with_tables', 0):,}",
        "",
        "## Summary Table (Per Book)",
        "",
        "| Book Title | Total Pages | Processed Pages | Extracted Sections | Generated Chunks | Embeddings Stored | Missing Pages | Extraction Issues | Metadata Validation | Status |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |",
    ]

    for r in book_reports:
        val = r.metadata_validation
        val_str = "PASS" if (val and val.passed) else "FAIL"
        stored_total = r.embeddings_stored + r.skipped_existing_embeddings
        lines.append(
            f"| {r.book_title} | {r.total_pages} | {r.processed_pages} | "
            f"{r.extracted_sections} | {r.generated_chunks} | {stored_total} | "
            f"{len(r.missing_pages)} | {len(r.extraction_issues)} | {val_str} | {r.ingestion_status} |"
        )

    lines.extend(["", "## Detailed Per-Book Reports", ""])

    for idx, r in enumerate(book_reports, 1):
        val = r.metadata_validation
        lines.extend(
            [
                f"### {idx}. {r.book_title}",
                "",
                f"- **Author:** {r.author}",
                f"- **Source File:** `{r.source_file}`",
                f"- **License / Provenance:** {r.license_status}",
                f"- **Number of Pages:** {r.total_pages} total ({r.processed_pages} processed, {r.excluded_pages_count} excluded front/back/out-of-scope)",
                f"- **Number of Extracted Sections:** {r.extracted_sections}",
                f"- **Number of Generated Chunks:** {r.generated_chunks}",
                f"- **Number of Embeddings:** {r.embeddings_stored} newly embedded, {r.skipped_existing_embeddings} already persisted (deduplicated)",
                f"- **Structured Technical Tables Extracted:** {r.tables_extracted}",
                f"- **OCR-Recovered Pages:** {r.ocr_pages if r.ocr_pages else 'None'}",
                f"- **Missing / Low-Text Pages:** {r.missing_pages[:30] if r.missing_pages else 'None'}"
                + (f" (+{len(r.missing_pages) - 30} more)" if len(r.missing_pages) > 30 else ""),
                f"- **Ingestion Status:** `{r.ingestion_status}` ({r.duration_seconds:.1f}s)",
            ]
        )

        if r.excluded_notes:
            lines.append("- **Scope / Excluded Page Notes:**")
            for note in r.excluded_notes:
                lines.append(f"  - {note}")

        if val:
            lines.extend(
                [
                    "- **Metadata Validation Results:**",
                    f"  - Overall: **{'PASSED' if val.passed else 'FAILED'}**",
                    f"  - Duplicate IDs: {val.duplicate_ids} | Duplicate Contents: {val.duplicate_contents}",
                    f"  - Empty/Short Chunks: {val.empty_or_short_chunks} | Invalid Page Ranges: {val.invalid_page_ranges} | Missing Required Fields: {val.missing_required_fields}",
                    f"  - Dynamic Classification Diversity: {val.unique_topics} unique topics, {val.unique_subtopics} unique subtopics, {val.unique_content_types} content types",
                    f"  - Equations Detected: {val.equations_detected} ({val.equations_with_context} with explicit variable/unit context)",
                    f"  - Structured Tables: {val.tables_detected} ({val.tables_with_headers} with preserved column headers)",
                ]
            )
            for n in val.notes:
                lines.append(f"  - Note: {n}")

        if r.extraction_issues:
            lines.append(f"- **Extraction Issues ({len(r.extraction_issues)} total, showing up to 15):**")
            for issue in r.extraction_issues[:15]:
                lines.append(f"  - {issue}")
        else:
            lines.append("- **Extraction Issues:** None")

        if r.topic_distribution:
            top_topics = ", ".join(f"`{k}` ({v})" for k, v in list(r.topic_distribution.items())[:8])
            lines.append(f"- **Top Topics:** {top_topics}")
        if r.content_type_distribution:
            top_types = ", ".join(f"`{k}` ({v})" for k, v in r.content_type_distribution.items())
            lines.append(f"- **Content Types:** {top_types}")

        lines.append("")

    # Collection-wide Topic & Content Type Breakdown
    lines.extend(["## Collection-Wide Distribution", "", "### By Topic", ""])
    for topic, cnt in (collection_stats.get("by_topic") or {}).items():
        lines.append(f"- `{topic}`: {cnt}")

    lines.extend(["", "### By Content Type", ""])
    for ctype, cnt in (collection_stats.get("by_content_type") or {}).items():
        lines.append(f"- `{ctype}`: {cnt}")

    # Retrieval Smoke Tests
    if smoke_tests:
        lines.extend(["", "## Live Semantic Search & Metadata Filtering Verification", ""])
        for st in smoke_tests:
            lines.extend(
                [
                    f"### {st['test_name']}",
                    f"- **Query:** `{st['query']}`",
                    f"- **Metadata Filter:** `{st['filter']}`",
                    f"- **Top Similarity Score:** `{st['top_score']}` ({st['hits_returned']} hits)",
                    f"- **Top Source Citation:** {st['top_source']}",
                    f"- **Classification:** `{st['top_classification']}`",
                    f"- **Snippet:** {st['snippet']}",
                    "",
                ]
            )

    md_path.write_text("\n".join(lines), encoding="utf-8")
    return md_path, json_path
