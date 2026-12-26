"""
Shared typed data models for the Electrical Engineering Knowledge Base pipeline.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class ExtractedTable:
    """A technical table extracted from a PDF page with preserved headers and rows."""

    page_number: int
    caption: str
    headers: list[str]
    rows: list[list[str]]
    markdown: str


@dataclass
class ExtractedPage:
    """Single extracted PDF page preserving original 1-based page numbering."""

    page_number: int
    raw_text: str
    layout_text: str
    char_count: int
    is_scanned: bool = False
    ocr_used: bool = False
    tables: list[ExtractedTable] = field(default_factory=list)
    issues: list[str] = field(default_factory=list)


@dataclass
class SectionBlock:
    """
    A hierarchically scoped section or subsection belonging strictly to ONE chapter.
    Content from different chapters is never mixed inside a SectionBlock.
    """

    book_title: str
    author: str
    language: str
    license_status: str
    source_file: str
    primary_subject: str
    chapter: str
    section: str | None
    subsection: str | None
    page_start: int
    page_end: int
    # List of (page_number, cleaned_text_for_that_page) preserving exact page provenance
    page_segments: list[tuple[int, str]] = field(default_factory=list)
    tables: list[ExtractedTable] = field(default_factory=list)

    @property
    def full_text(self) -> str:
        return "\n\n".join(text for _, text in self.page_segments if text.strip())


@dataclass
class KnowledgeChunk:
    """Final engineering knowledge unit ready for embedding and ChromaDB storage."""

    chunk_id: str
    content: str
    metadata: dict[str, Any]
    token_count: int
    has_equation: bool = False
    has_table: bool = False
    equation_has_var_explanation: bool = False


@dataclass
class MetadataValidationSummary:
    """Per-book metadata and quality validation metrics."""

    passed: bool
    total_chunks: int
    duplicate_ids: int = 0
    duplicate_contents: int = 0
    empty_or_short_chunks: int = 0
    invalid_page_ranges: int = 0
    missing_required_fields: int = 0
    unique_topics: int = 0
    unique_subtopics: int = 0
    unique_content_types: int = 0
    equations_detected: int = 0
    equations_with_context: int = 0
    tables_detected: int = 0
    tables_with_headers: int = 0
    notes: list[str] = field(default_factory=list)


@dataclass
class BookReport:
    """Per-book ingestion & QA report matching Section 12 requirements."""

    book_title: str
    author: str
    source_file: str
    license_status: str
    total_pages: int
    processed_pages: int
    excluded_pages_count: int
    excluded_notes: list[str] = field(default_factory=list)
    extracted_sections: int = 0
    generated_chunks: int = 0
    embeddings_stored: int = 0
    skipped_existing_embeddings: int = 0
    tables_extracted: int = 0
    ocr_pages: list[int] = field(default_factory=list)
    missing_pages: list[int] = field(default_factory=list)
    extraction_issues: list[str] = field(default_factory=list)
    metadata_validation: MetadataValidationSummary | None = None
    ingestion_status: str = "PENDING"
    duration_seconds: float = 0.0
    topic_distribution: dict[str, int] = field(default_factory=dict)
    content_type_distribution: dict[str, int] = field(default_factory=dict)
