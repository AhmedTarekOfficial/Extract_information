"""
Stage 1: PDF Processing, Text Extraction, OCR Fallback & Technical Table Detection.

Responsibilities:
- Extract all pages in original page order, preserving 1-based page numbers.
- Use Poppler `pdftotext` as primary extractor (superior word spacing & speed on
  technical LaTeX/PostScript PDFs) with `pypdf` fallback when needed.
- Extract layout-aligned text (`pdftotext -layout`) to detect multi-column technical
  tables (ratings, voltages, losses, materials, vector groups) and format them as
  structured Markdown tables preserving column headers, rows, and units.
- Detect scanned / low-text / garbled pages and invoke Tesseract OCR if installed;
  otherwise transparently log extraction issues & missing pages without guessing.
"""

from __future__ import annotations

import logging
import re
import shutil
import subprocess
import tempfile
import unicodedata
from pathlib import Path

import pypdf

from .config import BookSpec
from .models import ExtractedPage, ExtractedTable

logger = logging.getLogger(__name__)
logging.getLogger("pypdf").setLevel(logging.ERROR)

# Common typographic ligatures safe to normalize (never touches math symbols)
_LIGATURE_MAP = str.maketrans(
    {
        "\ufb00": "ff",
        "\ufb01": "fi",
        "\ufb02": "fl",
        "\ufb03": "ffi",
        "\ufb04": "ffl",
        "\u00a0": " ",
        "\u200b": "",
    }
)

_TABLE_CAPTION_RE = re.compile(
    r"^\s*(Table\s+\d+(?:[.\-]\d+)*[A-Za-z]?[\s:.\-–—]*.*)$",
    re.IGNORECASE,
)

# Engineering units / numeric tokens common in technical tables
_NUMERIC_OR_UNIT_RE = re.compile(
    r"(\d+(?:\.\d+)?|\b(?:kV|MVA|kVA|VA|Hz|kW|MW|W|A|mA|V|mV|Ω|Ohm|pu|p\.u\.|%|°C|mm|cm|m|T|Wb|H|mH|μF|nF|pF|dB|kg)\b)",
    re.IGNORECASE,
)


def _has_binary(name: str) -> bool:
    return shutil.which(name) is not None


def _run_pdftotext(pdf_path: Path, layout: bool = False) -> list[str] | None:
    """Extract all pages split on form-feed using Poppler `pdftotext`."""
    if not _has_binary("pdftotext"):
        return None
    cmd = ["pdftotext"]
    if layout:
        cmd.append("-layout")
    cmd.extend([str(pdf_path), "-"])
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        )
    except Exception as exc:
        logger.warning("pdftotext failed for %s (layout=%s): %s", pdf_path.name, layout, exc)
        return None

    # pdftotext terminates each page with '\x0c', leaving a trailing empty string
    pages = proc.stdout.split("\x0c")
    if pages and pages[-1] == "":
        pages.pop()
    return pages


def _extract_with_pypdf(pdf_path: Path) -> list[str]:
    reader = pypdf.PdfReader(str(pdf_path))
    pages: list[str] = []
    for page in reader.pages:
        try:
            pages.append(page.extract_text() or "")
        except Exception:
            pages.append("")
    return pages


def _ocr_single_page(pdf_path: Path, page_number: int) -> tuple[str | None, str | None]:
    """Run OCR on a single 1-based page using pdftoppm + tesseract if available."""
    if not (_has_binary("tesseract") and _has_binary("pdftoppm")):
        return None, "OCR skipped: tesseract/pdftoppm not installed in environment"

    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            prefix = Path(tmpdir) / "page"
            subprocess.run(
                [
                    "pdftoppm",
                    "-png",
                    "-r",
                    "250",
                    "-f",
                    str(page_number),
                    "-l",
                    str(page_number),
                    str(pdf_path),
                    str(prefix),
                ],
                check=True,
                capture_output=True,
            )
            images = sorted(Path(tmpdir).glob("page-*.png"))
            if not images:
                return None, "OCR failed: pdftoppm produced no image"
            proc = subprocess.run(
                ["tesseract", str(images[0]), "stdout", "--psm", "6"],
                check=True,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            return proc.stdout, None
    except Exception as exc:
        return None, f"OCR failed: {exc}"


def normalize_page_text(text: str) -> str:
    """Lossless cleanup of ligatures, control chars, and excessive blank lines."""
    if not text:
        return ""
    text = unicodedata.normalize("NFC", text).translate(_LIGATURE_MAP)
    # Remove stray control chars except newline and tab
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    # Collapse trailing whitespace per line
    lines = [line.rstrip() for line in text.splitlines()]
    cleaned = "\n".join(lines)
    # Limit consecutive blank lines to 2
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _split_layout_row(line: str) -> list[str]:
    """Split a layout-preserved line into columns using 2+ space delimiters."""
    return [cell.strip() for cell in re.split(r"\s{2,}", line.strip()) if cell.strip()]


def _format_markdown_table(caption: str, headers: list[str], rows: list[list[str]]) -> str:
    col_count = max(len(headers), max((len(r) for r in rows), default=0))
    if col_count < 2:
        return ""

    norm_headers = [h.replace("|", "/") for h in headers] + [""] * (col_count - len(headers))
    lines: list[str] = []
    if caption:
        lines.append(f"**{caption.strip()}**")
    lines.append("| " + " | ".join(norm_headers) + " |")
    lines.append("| " + " | ".join(["---"] * col_count) + " |")
    for row in rows:
        padded = [c.replace("|", "/") for c in row] + [""] * (col_count - len(row))
        lines.append("| " + " | ".join(padded[:col_count]) + " |")
    return "\n".join(lines)


def detect_tables_from_layout(layout_text: str, page_number: int) -> list[ExtractedTable]:
    """
    Detect technical tables on a page using `Table X.Y` anchors and multi-column
    whitespace alignment in layout-extracted text.
    Preserves column headers, rows, values, and units without fabricating data.
    """
    if not layout_text or "table" not in layout_text.lower():
        return []

    lines = layout_text.splitlines()
    tables: list[ExtractedTable] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        m = _TABLE_CAPTION_RE.match(line)
        if not m:
            i += 1
            continue

        caption = re.sub(r"\s+", " ", m.group(1)).strip()
        # Avoid TOC lines with dot leaders ("Table 1.1 ...... 42")
        if "...." in caption or ". . ." in caption:
            i += 1
            continue

        # Gather multi-line caption continuation if indented / short without 2+ col gaps
        j = i + 1
        while j < len(lines) and j < i + 3:
            nxt = lines[j].strip()
            if not nxt:
                j += 1
                break
            if len(_split_layout_row(lines[j])) == 1 and len(nxt) < 90 and not nxt.startswith("Note"):
                caption = f"{caption} {nxt}"
                j += 1
            else:
                break

        # Collect candidate tabular rows after caption
        candidate_rows: list[list[str]] = []
        blank_streak = 0
        while j < len(lines) and len(candidate_rows) < 60:
            raw = lines[j]
            stripped = raw.strip()
            if not stripped:
                blank_streak += 1
                if blank_streak >= 2 and len(candidate_rows) >= 3:
                    break
                j += 1
                continue
            blank_streak = 0

            # Stop if next Table/Figure/Section begins
            if _TABLE_CAPTION_RE.match(raw) or re.match(r"^(?:Figure|Fig\.)\s+\d+", stripped):
                break

            cols = _split_layout_row(raw)
            if len(cols) >= 2:
                candidate_rows.append(cols)
                j += 1
            else:
                # If we already gathered a table and encounter normal prose paragraph, stop
                if len(candidate_rows) >= 3 and len(stripped) > 65:
                    break
                j += 1

        if len(candidate_rows) >= 3:
            # Verify column consistency & technical content (not a 2-col prose page)
            col_counts = [len(r) for r in candidate_rows]
            dominant_cols = max(set(col_counts), key=col_counts.count)
            consistent_rows = [r for r in candidate_rows if abs(len(r) - dominant_cols) <= 1]
            joined_body = " ".join(" ".join(r) for r in consistent_rows[1:])
            has_technical_values = len(_NUMERIC_OR_UNIT_RE.findall(joined_body)) >= 2

            if dominant_cols >= 2 and len(consistent_rows) >= 3 and has_technical_values:
                headers = consistent_rows[0]
                body_rows = consistent_rows[1:]
                md = _format_markdown_table(caption, headers, body_rows)
                if md:
                    tables.append(
                        ExtractedTable(
                            page_number=page_number,
                            caption=caption,
                            headers=headers,
                            rows=body_rows,
                            markdown=md,
                        )
                    )
        i = max(i + 1, j)

    return tables


def extract_book_pages(book: BookSpec) -> tuple[list[ExtractedPage], int, list[int], list[str]]:
    """
    Extract all included pages of a PDF book in exact original page order.

    Returns:
        (extracted_pages, total_pdf_pages, missing_pages, extraction_issues)
    """
    pdf_path = book.pdf_path
    if not pdf_path.is_file():
        raise FileNotFoundError(f"PDF not found: {pdf_path}")

    # Determine authoritative page count via pypdf
    reader = pypdf.PdfReader(str(pdf_path))
    total_pages = len(reader.pages)

    raw_pages = _run_pdftotext(pdf_path, layout=False)
    layout_pages = _run_pdftotext(pdf_path, layout=True)
    extraction_issues: list[str] = []

    if raw_pages is None or len(raw_pages) != total_pages:
        logger.warning(
            "Falling back to pypdf for %s (pdftotext pages=%s vs pypdf=%d)",
            book.filename,
            len(raw_pages) if raw_pages is not None else "None",
            total_pages,
        )
        extraction_issues.append(
            f"pdftotext page count mismatch or unavailable; fell back to pypdf ({total_pages} pages)."
        )
        raw_pages = _extract_with_pypdf(pdf_path)

    if layout_pages is None or len(layout_pages) != total_pages:
        layout_pages = raw_pages

    extracted: list[ExtractedPage] = []
    missing_pages: list[int] = []

    for page_idx in range(total_pages):
        page_num = page_idx + 1
        if not book.is_page_included(page_num):
            continue

        raw_txt = normalize_page_text(raw_pages[page_idx])
        layout_txt = normalize_page_text(layout_pages[page_idx])
        alnum_count = sum(1 for ch in raw_txt if ch.isalnum())
        replacement_count = raw_txt.count("\ufffd")
        page_issues: list[str] = []
        is_scanned = False
        ocr_used = False

        # Detect scanned / image-only / empty pages
        if alnum_count < 25:
            is_scanned = True
            ocr_txt, ocr_err = _ocr_single_page(pdf_path, page_num)
            if ocr_txt and sum(1 for ch in ocr_txt if ch.isalnum()) >= 25:
                raw_txt = normalize_page_text(ocr_txt)
                layout_txt = raw_txt
                alnum_count = sum(1 for ch in raw_txt if ch.isalnum())
                ocr_used = True
                page_issues.append(f"Page {page_num}: low text layer; recovered via Tesseract OCR.")
            else:
                missing_pages.append(page_num)
                reason = ocr_err or "blank/figure-only or scanned page"
                msg = f"Page {page_num}: <25 alphanumeric chars ({alnum_count} chars); {reason}"
                page_issues.append(msg)
                extraction_issues.append(msg)

        # Detect garbled glyph encoding (high U+FFFD ratio) without guessing
        elif replacement_count > 10 and (replacement_count / max(len(raw_txt), 1)) > 0.03:
            msg = (
                f"Page {page_num}: detected {replacement_count} undecodable glyph characters "
                f"(U+FFFD); preserved extracted text verbatim without guessing."
            )
            page_issues.append(msg)
            extraction_issues.append(msg)

        tables = detect_tables_from_layout(layout_txt, page_num) if raw_txt else []

        extracted.append(
            ExtractedPage(
                page_number=page_num,
                raw_text=raw_txt,
                layout_text=layout_txt,
                char_count=len(raw_txt),
                is_scanned=is_scanned,
                ocr_used=ocr_used,
                tables=tables,
                issues=page_issues,
            )
        )

    return extracted, total_pages, missing_pages, extraction_issues
