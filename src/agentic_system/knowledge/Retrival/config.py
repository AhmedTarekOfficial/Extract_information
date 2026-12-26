"""
Configuration and book catalog registry for the Electrical Engineering
Knowledge Base Preparation pipeline (`fundamentals` collection).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
RETRIVAL_DIR: Path = Path(__file__).resolve().parent
KNOWLEDGE_DIR: Path = RETRIVAL_DIR.parent
BOOKS_DIR: Path = KNOWLEDGE_DIR / "books"
CHROMA_DB_DIR: Path = RETRIVAL_DIR / "chroma_db"
REPORT_MD_PATH: Path = RETRIVAL_DIR / "ingestion_report.md"
REPORT_JSON_PATH: Path = RETRIVAL_DIR / "ingestion_report.json"

# ---------------------------------------------------------------------------
# Vector DB & Chunking Defaults
# ---------------------------------------------------------------------------
COLLECTION_NAME: str = "fundamentals"
DEFAULT_CHUNK_SIZE: int = 480          # Target tokens (fits safely inside E5 512-token window)
MAX_CHUNK_SIZE: int = 510              # Soft ceiling to keep equations/definitions intact
DEFAULT_CHUNK_OVERLAP: int = 100       # Overlap tokens between adjacent chunks in same section
MIN_CHUNK_TOKENS: int = 45             # Discard tiny meaningless fragments unless eq/table
EMBEDDING_BATCH_SIZE: int = 32         # Batch size for CPU/GPU sentence-transformer encoding
CHROMA_UPSERT_BATCH_SIZE: int = 128    # Upsert batch size for incremental persistence


@dataclass(frozen=True)
class PageRange:
    """1-based inclusive page range."""

    start: int
    end: int
    reason: str = ""


@dataclass(frozen=True)
class BookSpec:
    """Authoritative metadata and ingestion scope for a source PDF book."""

    filename: str
    book_title: str
    author: str
    language: str = "English"
    license_status: str = "Unknown"
    primary_subject: str = "transformers"
    include_ranges: tuple[PageRange, ...] = field(default_factory=tuple)
    excluded_notes: tuple[str, ...] = field(default_factory=tuple)
    structure_mode: str = "auto"  # "outline", "mit_6061", "mit_6685", "johnson", "auto"

    @property
    def pdf_path(self) -> Path:
        return BOOKS_DIR / self.filename

    def is_page_included(self, page_number: int) -> bool:
        if not self.include_ranges:
            return True
        return any(r.start <= page_number <= r.end for r in self.include_ranges)


# ---------------------------------------------------------------------------
# Curated Book Catalog (accurate titles, authors, licenses, and domain scope)
# ---------------------------------------------------------------------------
BOOKS_CATALOG: dict[str, BookSpec] = {
    "transformer-engineering-design-technology-and-diagnostics-2nd-edition-by-s-v-kulkarni-and-s-a-khaparde.pdf": BookSpec(
        filename="transformer-engineering-design-technology-and-diagnostics-2nd-edition-by-s-v-kulkarni-and-s-a-khaparde.pdf",
        book_title="Transformer Engineering: Design, Technology, and Diagnostics (2nd Edition)",
        author="S. V. Kulkarni and S. A. Khaparde",
        language="English",
        license_status="Copyrighted Reference (CRC Press / Taylor & Francis) — user-supplied local reference, NOT Open Source",
        primary_subject="transformers",
        include_ranges=(PageRange(22, 741, "Chapters 1-15 and Appendices A-D"),),
        excluded_notes=(
            "Pages 1-21 skipped: Front Cover, Copyright, Table of Contents, Prefaces, Acknowledgments.",
            "Page 742 skipped: Back Cover.",
        ),
        structure_mode="outline",
    ),
    "Lessons_in_Electric_Circuits_Vol_II_AC_Kuphaldt.pdf": BookSpec(
        filename="Lessons_in_Electric_Circuits_Vol_II_AC_Kuphaldt.pdf",
        book_title="Lessons In Electric Circuits, Volume II – AC",
        author="Tony R. Kuphaldt",
        language="English",
        license_status="Open Educational Resource (Design Science License / CC BY)",
        primary_subject="electric_circuits",
        include_ranges=(PageRange(10, 549, "Chapters 1-14: AC Theory, Reactance, Transformers, Polyphase, Power Factor, Metering, Motors, Transmission Lines"),),
        excluded_notes=(
            "Pages 1-9 skipped: Cover and Table of Contents.",
            "Pages 550-574 skipped: About This Book, Contributor List, License text, and Index.",
        ),
        structure_mode="outline",
    ),
    "MIT_6_061_Introduction_to_Electric_Power_Systems_Kirtley.pdf": BookSpec(
        filename="MIT_6_061_Introduction_to_Electric_Power_Systems_Kirtley.pdf",
        book_title="MIT 6.061 Introduction to Electric Power Systems",
        author="James L. Kirtley Jr.",
        language="English",
        license_status="MIT OpenCourseWare (CC BY-NC-SA)",
        primary_subject="power_systems",
        include_ranges=(PageRange(2, 250, "Chapters 1-6 and 8-12 (Chapter 7 absent in source OCW PDF)"),),
        excluded_notes=(
            "Page 1 skipped: Cover page.",
            "Note: Source MIT OCW compilation jumps directly from Chapter 6 to Chapter 8.",
        ),
        structure_mode="mit_6061",
    ),
    "MIT_6_685_Electric_Machines_Kirtley.pdf": BookSpec(
        filename="MIT_6_685_Electric_Machines_Kirtley.pdf",
        book_title="MIT 6.685 Electric Machines",
        author="James L. Kirtley Jr.",
        language="English",
        license_status="MIT OpenCourseWare (CC BY-NC-SA)",
        primary_subject="electric_machines",
        include_ranges=(PageRange(1, 219, "Class Notes 1-11 and Single Phase Induction Motors"),),
        excluded_notes=(),
        structure_mode="mit_6685",
    ),
    "University_Physics_Volume_2_OpenStax.pdf": BookSpec(
        filename="University_Physics_Volume_2_OpenStax.pdf",
        book_title="University Physics Volume 2",
        author="Samuel J. Ling, Jeff Sanny, and William Moebs (OpenStax)",
        language="English",
        license_status="OpenStax Open Educational Resource (CC BY 4.0)",
        primary_subject="electromagnetism",
        include_ranges=(PageRange(181, 710, "Chapters 5-16: Electricity, Magnetism, Electromagnetic Induction, Inductance, AC Circuits, EM Waves"),),
        excluded_notes=(
            "Pages 1-16 skipped: Cover, Contents, and Preface.",
            "Pages 17-180 skipped: Chapters 1-4 (Thermodynamics — out of electrical/transformer scope).",
            "Pages 711-781 skipped: Appendices, Answer Key, and Index.",
        ),
        structure_mode="outline",
    ),
    "Fundamentals_of_Electrical_Engineering_I_Johnson.pdf": BookSpec(
        filename="Fundamentals_of_Electrical_Engineering_I_Johnson.pdf",
        book_title="Fundamentals of Electrical Engineering I",
        author="Don H. Johnson",
        language="English",
        license_status="Creative Commons Attribution License (CC BY 1.0, OpenStax-CNX)",
        primary_subject="electric_circuits",
        include_ranges=(PageRange(9, 176, "Chapters 1-4: Introduction, Signals/Systems, Analog Circuit Processing, Impedance, Equivalent Circuits, Frequency Domain"),),
        excluded_notes=(
            "Pages 1-8 skipped: Title pages, License notice, and Table of Contents.",
            "Pages 177-334 skipped: Chapters 5-6 (Digital Signal Processing & Information Communication — out of transformer/power scope) and Index.",
        ),
        structure_mode="johnson",
    ),
}


def discover_books(selected_filenames: list[str] | None = None) -> list[BookSpec]:
    """Return ordered BookSpec entries for all PDFs present in BOOKS_DIR."""
    if not BOOKS_DIR.is_dir():
        return []

    found_pdfs = sorted(p.name for p in BOOKS_DIR.iterdir() if p.is_file() and p.suffix.lower() == ".pdf")
    if selected_filenames:
        wanted = {name.lower() for name in selected_filenames}
        found_pdfs = [
            name for name in found_pdfs
            if name.lower() in wanted or any(w in name.lower() for w in wanted)
        ]

    specs: list[BookSpec] = []
    # Keep Kulkarni first (core transformer reference), then remaining sorted
    priority = [
        "transformer-engineering-design-technology-and-diagnostics-2nd-edition-by-s-v-kulkarni-and-s-a-khaparde.pdf",
        "Lessons_in_Electric_Circuits_Vol_II_AC_Kuphaldt.pdf",
        "MIT_6_061_Introduction_to_Electric_Power_Systems_Kirtley.pdf",
        "MIT_6_685_Electric_Machines_Kirtley.pdf",
        "University_Physics_Volume_2_OpenStax.pdf",
        "Fundamentals_of_Electrical_Engineering_I_Johnson.pdf",
    ]
    ordered = [f for f in priority if f in found_pdfs] + [f for f in found_pdfs if f not in priority]

    for fname in ordered:
        if fname in BOOKS_CATALOG:
            specs.append(BOOKS_CATALOG[fname])
        else:
            title = Path(fname).stem.replace("_", " ").replace("-", " ").strip()
            specs.append(
                BookSpec(
                    filename=fname,
                    book_title=title,
                    author="Unknown",
                    license_status="Unverified — verify license before redistribution",
                    primary_subject="electrical_engineering",
                    structure_mode="auto",
                )
            )
    return specs
