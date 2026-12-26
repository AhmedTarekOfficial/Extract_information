"""
Orchestrator & CLI entrypoint for the Electrical Engineering Knowledge Base
Preparation workflow (`fundamentals` ChromaDB collection).

Usage:
    venv/bin/python -m src.agentic_system.knowledge.Retrival.pipeline
    venv/bin/python -m src.agentic_system.knowledge.Retrival.pipeline --dry-run
    venv/bin/python -m src.agentic_system.knowledge.Retrival.pipeline --books Kulkarni Kuphaldt
"""

from __future__ import annotations

import argparse
import logging
import sys
import time
from collections import Counter

from .chunker import chunk_section_blocks
from .config import (
    CHROMA_UPSERT_BATCH_SIZE,
    DEFAULT_CHUNK_OVERLAP,
    DEFAULT_CHUNK_SIZE,
    EMBEDDING_BATCH_SIZE,
    BookSpec,
    discover_books,
)
from .models import BookReport
from .pdf_extractor import extract_book_pages
from .qa_validator import run_retrieval_smoke_tests, validate_book_chunks
from .report_generator import generate_reports
from .structure_detector import detect_document_structure
from .vector_store import FundamentalsVectorStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)


def process_single_book(
    book: BookSpec,
    store: FundamentalsVectorStore | None,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
    skip_existing: bool = True,
    dry_run: bool = False,
    embed_batch_size: int = EMBEDDING_BATCH_SIZE,
) -> BookReport:
    """Run all preparation, QA, and optional vector ingestion stages for one book."""
    t0 = time.time()
    logger.info("=== Processing: %s (%s) ===", book.book_title, book.filename)

    # Stage 1: PDF text & table extraction
    extracted_pages, total_pages, missing_pages, extraction_issues = extract_book_pages(book)
    processed_pages = len(extracted_pages)
    excluded_pages_count = max(total_pages - processed_pages, 0)
    ocr_pages = [p.page_number for p in extracted_pages if p.ocr_used]
    tables_extracted = sum(len(p.tables) for p in extracted_pages)

    logger.info(
        "  [Extract] %d/%d pages processed (%d missing/low-text, %d tables detected)",
        processed_pages,
        total_pages,
        len(missing_pages),
        tables_extracted,
    )

    # Stage 2: Hierarchical Document Structure Detection (zero cross-chapter bleed)
    section_blocks = detect_document_structure(book, extracted_pages)
    logger.info("  [Structure] Detected %d hierarchical sections/subsections", len(section_blocks))

    # Stages 3-7: Equation/Table-aware Chunking + Dynamic Classification & Metadata
    chunks = chunk_section_blocks(
        section_blocks,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
    )
    logger.info("  [Chunk & Classify] Generated %d knowledge chunks", len(chunks))

    # Stage 10a: Per-book Quality & Metadata Validation
    validation = validate_book_chunks(chunks, total_pdf_pages=total_pages)
    logger.info(
        "  [QA Validation] passed=%s | unique_topics=%d | unique_subtopics=%d | eq=%d | tables=%d",
        validation.passed,
        validation.unique_topics,
        validation.unique_subtopics,
        validation.equations_detected,
        validation.tables_detected,
    )

    topic_dist = dict(Counter(c.metadata["topic"] for c in chunks).most_common())
    type_dist = dict(Counter(c.metadata["content_type"] for c in chunks).most_common())

    # Stages 8-9: Embedding Generation & ChromaDB Storage
    stored = 0
    skipped = 0
    if dry_run or store is None:
        status = "DRY_RUN_VALIDATED" if validation.passed else "DRY_RUN_QA_FAILED"
    else:
        stored, skipped = store.upsert_chunks(
            chunks,
            skip_existing=skip_existing,
            embed_batch_size=embed_batch_size,
            upsert_batch_size=CHROMA_UPSERT_BATCH_SIZE,
        )
        if not validation.passed:
            status = "INGESTED_WITH_QA_WARNINGS"
        elif extraction_issues:
            status = "INGESTED_WITH_EXTRACTION_NOTES"
        else:
            status = "SUCCESS"

    dt = time.time() - t0
    logger.info(
        "  [Done] %s | status=%s | newly_stored=%d | skipped=%d | %.1fs",
        book.book_title,
        status,
        stored,
        skipped,
        dt,
    )

    return BookReport(
        book_title=book.book_title,
        author=book.author,
        source_file=book.filename,
        license_status=book.license_status,
        total_pages=total_pages,
        processed_pages=processed_pages,
        excluded_pages_count=excluded_pages_count,
        excluded_notes=list(book.excluded_notes),
        extracted_sections=len(section_blocks),
        generated_chunks=len(chunks),
        embeddings_stored=stored,
        skipped_existing_embeddings=skipped,
        tables_extracted=tables_extracted,
        ocr_pages=ocr_pages,
        missing_pages=missing_pages,
        extraction_issues=extraction_issues,
        metadata_validation=validation,
        ingestion_status=status,
        duration_seconds=round(dt, 2),
        topic_distribution=topic_dist,
        content_type_distribution=type_dist,
    )


def run_ingestion_pipeline(
    selected_books: list[str] | None = None,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
    skip_existing: bool = True,
    dry_run: bool = False,
    embed_batch_size: int = EMBEDDING_BATCH_SIZE,
) -> tuple[list[BookReport], dict, list[dict]]:
    """Run the full end-to-end knowledge base preparation pipeline across all books."""
    books = discover_books(selected_books)
    if not books:
        logger.error("No PDF books found in books directory.")
        return [], {}, []

    logger.info("Discovered %d PDF books for collection 'fundamentals'.", len(books))
    store = None if dry_run else FundamentalsVectorStore()

    reports: list[BookReport] = []
    for book in books:
        try:
            rep = process_single_book(
                book=book,
                store=store,
                chunk_size=chunk_size,
                chunk_overlap=chunk_overlap,
                skip_existing=skip_existing,
                dry_run=dry_run,
                embed_batch_size=embed_batch_size,
            )
            reports.append(rep)
        except Exception as exc:
            logger.exception("Failed processing %s: %s", book.filename, exc)
            reports.append(
                BookReport(
                    book_title=book.book_title,
                    author=book.author,
                    source_file=book.filename,
                    license_status=book.license_status,
                    total_pages=0,
                    processed_pages=0,
                    excluded_pages_count=0,
                    extraction_issues=[f"Fatal pipeline error: {exc}"],
                    ingestion_status="FAILED",
                )
            )

    if store is not None and not dry_run:
        stats = store.get_collection_stats()
        logger.info("Running live English & Arabic Semantic Search + Metadata Filter smoke tests...")
        smoke_tests = run_retrieval_smoke_tests(store)
    else:
        stats = {
            "collection": "fundamentals",
            "total_records": sum(r.generated_chunks for r in reports),
            "dry_run": True,
        }
        smoke_tests = []

    md_path, json_path = generate_reports(reports, stats, smoke_tests)
    logger.info("Final reports written to:\n  - %s\n  - %s", md_path, json_path)
    return reports, stats, smoke_tests


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Electrical Engineering Knowledge Base Preparation Pipeline (ChromaDB `fundamentals`)"
    )
    parser.add_argument(
        "--books",
        nargs="*",
        default=None,
        help="Optional substring/filename filters to process a subset of books.",
    )
    parser.add_argument(
        "--chunk-size",
        type=int,
        default=DEFAULT_CHUNK_SIZE,
        help=f"Target chunk size in tokens (default: {DEFAULT_CHUNK_SIZE}).",
    )
    parser.add_argument(
        "--chunk-overlap",
        type=int,
        default=DEFAULT_CHUNK_OVERLAP,
        help=f"Chunk overlap in tokens (default: {DEFAULT_CHUNK_OVERLAP}).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-embed and overwrite existing chunk IDs instead of skipping them.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run extraction, structure detection, chunking, classification, and QA without embedding/storing.",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=EMBEDDING_BATCH_SIZE,
        help=f"Embedding batch size (default: {EMBEDDING_BATCH_SIZE}).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    reports, _, _ = run_ingestion_pipeline(
        selected_books=args.books,
        chunk_size=args.chunk_size,
        chunk_overlap=args.chunk_overlap,
        skip_existing=not args.force,
        dry_run=args.dry_run,
        embed_batch_size=args.batch_size,
    )
    failed = [r for r in reports if r.ingestion_status == "FAILED"]
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
