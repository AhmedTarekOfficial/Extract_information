"""
Stage 2: Document Structure Detection (Book -> Chapter -> Section -> Subsection).

Responsibilities:
- Build an accurate hierarchical map of every book without inventing chapter names
  or page numbers.
- Combine PDF outline bookmarks (where available and semantic) with in-text heading
  detection for sections and subsections.
- Strictly enforce chapter isolation: content from different chapters is NEVER
  mixed inside the same SectionBlock.
- Preserve exact 1-based page numbers for every text segment so downstream chunks
  carry verified `page_start` and `page_end` source citations.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass

import pypdf

from .config import BookSpec
from .models import ExtractedPage, ExtractedTable, SectionBlock

logger = logging.getLogger(__name__)
logging.getLogger("pypdf").setLevel(logging.ERROR)

# Units / words that indicate a decimal line is prose/measurement, NOT a heading
_MEASUREMENT_AFTER_NUM_RE = re.compile(
    r"^\d+\.\d+\s+(?:Tesla|kV|MVA|kVA|VA|Hz|kW|MW|W|A|mA|V|mV|mm|cm|m|kg|p\.u\.|pu|%|dB|Ohms?|Ω|°C|K|s|ms|μs|Webers?|Wb|Henrys?|H|Farads?|F|times|to|and|or|is|are|was|were|be|in|of|for|the|per|by)\b",
    re.IGNORECASE,
)

# Running headers/footers to strip cleanly (never strips real headings or equations)
_RUNNING_NOISE_PATTERNS = [
    re.compile(r"^Massachusetts Institute of Technology$", re.IGNORECASE),
    re.compile(r"^Department of Electrical Engineering and Computer Science$", re.IGNORECASE),
    re.compile(r"^6\.(?:061|685)\s+.*$"),
    re.compile(r"^\s*©?\s*c?\s*\d{4}\s+James L\. Kirtley.*$", re.IGNORECASE),
    re.compile(r"^This content is available online at <http.*>$", re.IGNORECASE),
    re.compile(r"^Access for free at https://openstax\.org\.?$", re.IGNORECASE),
    re.compile(r"^CHAPTER\s+\d+\.\s+[A-Z\s\-–—]+$"),
    re.compile(r"^\d+\s+CHAPTER\s+\d+\.\s+[A-Z\s\-–—]+$"),
    re.compile(r"^\s*\d{1,4}\s*$"),  # standalone page number line
]

# Boilerplate headings to skip (end-of-chapter contributor credits / references / answer keys)
_SKIP_SECTION_TITLES = {
    "contributors",
    "chapter outline",
    "contents",
    "table of contents",
    "about this book",
    "contributor list",
    "cc by license",
    "index",
    "references",
    "bibliography",
}


@dataclass
class _OutlineNode:
    title: str
    page: int
    depth: int


def _clean_title(title: str) -> str:
    cleaned = re.sub(r"\s+", " ", (title or "").replace("\xa0", " ")).strip()
    cleaned = cleaned.strip("\"'")
    # Remove trailing footnote asterisk from MIT notes
    cleaned = re.sub(r"[∗*]+$", "", cleaned).strip()
    return cleaned


def _extract_pdf_outline(book: BookSpec) -> list[_OutlineNode]:
    """Read flat pre-order list of (title, 1-based page, depth) from PDF bookmarks."""
    reader = pypdf.PdfReader(str(book.pdf_path))
    try:
        outline = reader.outline
    except Exception:
        return []
    if not outline:
        return []

    nodes: list[_OutlineNode] = []

    def walk(items, depth: int = 0) -> None:
        for item in items:
            if isinstance(item, list):
                walk(item, depth + 1)
            else:
                try:
                    page_num = reader.get_destination_page_number(item) + 1
                except Exception:
                    continue
                title = _clean_title(getattr(item, "title", ""))
                if title and page_num >= 1:
                    nodes.append(_OutlineNode(title=title, page=page_num, depth=depth))

    walk(outline, 0)
    return nodes


def _extract_chapter_number(chapter_title: str) -> str | None:
    m = re.match(
        r"^(?:Class Notes\s+)?(?:Chapter\s+|Class Notes\s+|Appendix\s+)?(\d+|[A-D])(?:\b|[.:])",
        chapter_title,
        re.IGNORECASE,
    )
    return m.group(1) if m else None


def _is_valid_heading_text(title: str) -> bool:
    """Validate that a candidate heading is not a sentence fragment or measurement."""
    if not title or len(title) < 3 or len(title) > 115:
        return False
    if title.endswith((",", ";", "=", "+", "-", "(", ":")):
        return False
    if title.endswith(".") and len(title) > 60:
        return False
    if _MEASUREMENT_AFTER_NUM_RE.match(title):
        return False
    # Reject lines with too many lowercase words typical of body prose
    words = title.split()
    if len(words) > 16:
        return False
    # Must contain alphabetic characters
    if sum(1 for c in title if c.isalpha()) < 3:
        return False
    # Reject equation-like lines
    if "=" in title or "≤" in title or "≥" in title:
        return False
    return True


def _strip_running_headers(text: str, chapter_title: str, book_title: str) -> str:
    """Remove repeating page headers/footers while keeping headings & content intact."""
    lines = text.splitlines()
    out: list[str] = []
    chap_norm = re.sub(r"^\d+\.?\s*", "", chapter_title).strip().lower()
    book_norm = book_title.lower()

    for idx, line in enumerate(lines):
        stripped = line.strip()
        if not stripped:
            out.append("")
            continue
        # Only strip running header noise near top/bottom of page (or universal page numbers)
        near_edge = idx < 4 or idx >= len(lines) - 3
        if any(pat.match(stripped) for pat in _RUNNING_NOISE_PATTERNS):
            continue
        if near_edge:
            low = stripped.lower()
            if low == chap_norm or low == book_norm:
                continue
            if re.match(r"^\d+\s+" + re.escape(chap_norm[:20]), low) if len(chap_norm) >= 8 else False:
                continue
        out.append(line)

    cleaned = "\n".join(out)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _detect_chapters_for_book(
    book: BookSpec,
    pages_by_num: dict[int, ExtractedPage],
) -> list[tuple[str, int, int, list[_OutlineNode]]]:
    """
    Identify ordered non-overlapping chapters:
    returns list of (chapter_title, page_start, page_end, child_outline_nodes).
    """
    included_nums = sorted(pages_by_num.keys())
    if not included_nums:
        return []
    min_p, max_p = included_nums[0], included_nums[-1]

    outline = _extract_pdf_outline(book)
    mode = book.structure_mode

    # --- Mode 1: MIT 6.061 (file bookmarks 1.pdf..12.pdf -> read real chapter title on start page) ---
    if mode == "mit_6061":
        top = [n for n in outline if n.depth == 0 and min_p <= n.page <= max_p]
        top.sort(key=lambda n: n.page)
        chapters: list[tuple[str, int, int, list[_OutlineNode]]] = []
        for idx, node in enumerate(top):
            p_start = node.page
            p_end = (top[idx + 1].page - 1) if idx + 1 < len(top) else max_p
            page_txt = pages_by_num[p_start].raw_text if p_start in pages_by_num else ""
            title = _extract_mit_chapter_title(page_txt, fallback=node.title)
            chapters.append((title, p_start, p_end, []))
        return chapters

    # --- Mode 2: MIT 6.685 (no outline -> detect "Class Notes N:" headers) ---
    if mode == "mit_6685":
        starts: list[tuple[int, str]] = []
        for p_num in included_nums:
            txt = pages_by_num[p_num].raw_text
            if "Massachusetts Institute of Technology" in txt and (
                "Class Notes" in txt or "Single Phase Induction Motors" in txt
            ):
                title = _extract_mit_chapter_title(txt, fallback=f"Class Notes (p.{p_num})")
                starts.append((p_num, title))
        chapters = []
        for idx, (p_start, title) in enumerate(starts):
            p_end = (starts[idx + 1][0] - 1) if idx + 1 < len(starts) else max_p
            chapters.append((title, p_start, p_end, []))
        return chapters

    # --- Mode 3: Johnson (no outline -> detect "Chapter N\nTitle") ---
    if mode == "johnson":
        starts = []
        for p_num in included_nums:
            txt = pages_by_num[p_num].raw_text
            m = re.search(r"(?m)^Chapter\s+(\d+)\s*\n+([A-Z][^\n]{2,80})$", txt)
            if m:
                starts.append((p_num, f"Chapter {m.group(1)}: {m.group(2).strip()}"))
        chapters = []
        for idx, (p_start, title) in enumerate(starts):
            p_end = (starts[idx + 1][0] - 1) if idx + 1 < len(starts) else max_p
            chapters.append((title, p_start, p_end, []))
        return chapters

    # --- Mode 4: Outline-driven (Kulkarni, Kuphaldt, OpenStax, or generic PDFs with bookmarks) ---
    top = [
        n for n in outline
        if n.depth == 0
        and min_p <= n.page <= max_p
        and n.title.lower() not in _SKIP_SECTION_TITLES
    ]
    # Remove duplicate page bookmarks keeping first, sort by page
    seen_pages: set[int] = set()
    filtered_top: list[_OutlineNode] = []
    for n in sorted(top, key=lambda x: x.page):
        if n.page not in seen_pages:
            seen_pages.add(n.page)
            filtered_top.append(n)

    if filtered_top:
        chapters = []
        for idx, node in enumerate(filtered_top):
            p_start = node.page
            p_end = (filtered_top[idx + 1].page - 1) if idx + 1 < len(filtered_top) else max_p
            children = [
                c for c in outline
                if c.depth >= 1
                and p_start <= c.page <= p_end
                and c.title.lower() not in _SKIP_SECTION_TITLES
            ]
            chapters.append((node.title, p_start, p_end, children))
        return chapters

    # Fallback: single book-level chapter if no structure exists at all
    return [(book.book_title, min_p, max_p, [])]


def _extract_mit_chapter_title(page_text: str, fallback: str) -> str:
    """Extract clean chapter title from MIT 6.061 / 6.685 first-page header block."""
    lines = [l.strip() for l in page_text.splitlines() if l.strip()][:14]
    for idx, line in enumerate(lines):
        # Match "Class Notes Chapter 2" or "Chapter 2: Title" or "Class Notes 3: Title"
        if re.match(r"^(?:Class Notes\s+)?(?:Chapter\s+\d+|Class Notes\s+\d+|Single Phase Induction Motors)", line, re.IGNORECASE):
            # If line has no descriptive title after number (e.g. "Class Notes Chapter 2"), append next line
            if re.match(r"^(?:Class Notes\s+)?(?:Chapter|Class Notes)\s+\d+\s*:?$", line, re.IGNORECASE) and idx + 1 < len(lines):
                nxt = lines[idx + 1]
                if not re.match(r"^(?:c\s*\d{4}|©|J\.?L\.?\s*Kirtley|James L\. Kirtley|\d+$)", nxt, re.IGNORECASE):
                    return _clean_title(f"{line}: {nxt}")
            return _clean_title(line)
        if line.lower() == "class notes" and idx + 1 < len(lines):
            nxt = lines[idx + 1]
            if re.match(r"^Chapter\s+\d+", nxt, re.IGNORECASE):
                if ":" in nxt:
                    return _clean_title(nxt)
                if idx + 2 < len(lines):
                    return _clean_title(f"{nxt}: {lines[idx + 2]}")
                return _clean_title(nxt)
    return _clean_title(fallback)


def _normalize_mit_split_headings(text: str) -> str:
    """
    In MIT LaTeX PDFs, pdftotext emits section number and title on separate lines:
        1
        <blank>
        Introduction
    Rejoin them onto a single line (`1 Introduction`) so section detection captures them.
    """
    lines = text.splitlines()
    out: list[str] = []
    i = 0
    while i < len(lines):
        cur = lines[i].strip()
        if re.match(r"^\d{1,2}(?:\.\d{1,2}){0,2}$", cur):
            # Look ahead past at most 2 blank lines for a short Title-Case heading
            j = i + 1
            while j < len(lines) and not lines[j].strip() and j <= i + 2:
                j += 1
            if j < len(lines):
                cand = lines[j].strip()
                if (
                    re.match(r"^[A-Z][A-Za-z0-9,\-–—/()' ]{2,75}$", cand)
                    and not cand.endswith(".")
                    and not cand.startswith(("Figure ", "Table ", "Equation "))
                    and _is_valid_heading_text(cand)
                ):
                    out.append(f"{cur} {cand}")
                    i = j + 1
                    continue
        out.append(lines[i])
        i += 1
    return "\n".join(out)


def _split_chapter_into_sections(
    book: BookSpec,
    chapter_title: str,
    page_start: int,
    page_end: int,
    child_outline: list[_OutlineNode],
    pages_by_num: dict[int, ExtractedPage],
) -> list[SectionBlock]:
    """
    Split a single chapter (strictly within [page_start, page_end]) into
    SectionBlocks preserving (Chapter -> Section -> Subsection -> exact pages).
    """
    ch_num = _extract_chapter_number(chapter_title)

    # Build lookup of outline section titles per page (helps Kuphaldt & OpenStax)
    outline_by_page: dict[int, list[_OutlineNode]] = {}
    for c in child_outline:
        outline_by_page.setdefault(c.page, []).append(c)

    # Regexes for numbered section/subsection headings
    # MIT notes restart section numbering at 1, 2, 3 (and 2.1, 2.2) inside every chapter
    if book.structure_mode in {"mit_6061", "mit_6685"}:
        sec_re = re.compile(r"^(\d{1,2})\s+([A-Z][A-Za-z0-9,\-–—/()' ]{2,90})$")
        subsec_re = re.compile(r"^(\d{1,2}\.\d+(?:\.\d+)?)\s+([A-Z][A-Za-z0-9,\-–—/()' ]{2,90})$")
    elif ch_num and ch_num.isdigit():
        sec_re = re.compile(rf"^({re.escape(ch_num)}\.\d+)\s+([A-Z][^\n]{{2,110}})$")
        subsec_re = re.compile(rf"^({re.escape(ch_num)}\.\d+\.\d+)\s+([A-Z][^\n]{{2,110}})$")
    elif ch_num and ch_num.isalpha():
        sec_re = re.compile(rf"^({re.escape(ch_num)}\.\d+)\s+([A-Z][^\n]{{2,110}})$")
        subsec_re = re.compile(rf"^({re.escape(ch_num)}\.\d+\.\d+)\s+([A-Z][^\n]{{2,110}})$")
    else:
        sec_re = re.compile(r"^(\d{1,2})\s+([A-Z][A-Za-z0-9,\-–—/()' ]{2,90})$")
        subsec_re = re.compile(r"^(\d{1,2}\.\d+(?:\.\d+)?)\s+([A-Z][A-Za-z0-9,\-–—/()' ]{2,90})$")

    blocks: list[SectionBlock] = []
    current_section: str | None = None
    current_subsection: str | None = None
    current_segments: list[tuple[int, str]] = []
    current_tables: list[ExtractedTable] = []

    def flush_block() -> None:
        nonlocal current_segments, current_tables
        non_empty = [(p, t.strip()) for p, t in current_segments if t.strip()]
        if not non_empty and not current_tables:
            current_segments = []
            current_tables = []
            return
        # Skip boilerplate sections like "Contributors"
        sec_check = (current_section or "").strip().lower()
        if sec_check in _SKIP_SECTION_TITLES:
            current_segments = []
            current_tables = []
            return
        p_s = min(p for p, _ in non_empty) if non_empty else page_start
        p_e = max(p for p, _ in non_empty) if non_empty else page_end
        blocks.append(
            SectionBlock(
                book_title=book.book_title,
                author=book.author,
                language=book.language,
                license_status=book.license_status,
                source_file=book.filename,
                primary_subject=book.primary_subject,
                chapter=chapter_title,
                section=current_section,
                subsection=current_subsection,
                page_start=p_s,
                page_end=p_e,
                page_segments=non_empty,
                tables=list(current_tables),
            )
        )
        current_segments = []
        current_tables = []

    for p_num in range(page_start, page_end + 1):
        ep = pages_by_num.get(p_num)
        if ep is None or not ep.raw_text.strip():
            continue

        raw_for_sec = (
            _normalize_mit_split_headings(ep.raw_text)
            if book.structure_mode in {"mit_6061", "mit_6685"}
            else ep.raw_text
        )
        cleaned_page = _strip_running_headers(raw_for_sec, chapter_title, book.book_title)
        if not cleaned_page:
            continue

        # Check if outline signals a new section starting on this page
        page_outline_nodes = outline_by_page.get(p_num, [])
        outline_titles_norm = {
            re.sub(r"^\d+(?:\.\d+)*\s*", "", n.title).strip().lower(): n
            for n in page_outline_nodes
        }

        lines = cleaned_page.splitlines()
        page_buf: list[str] = []

        def commit_page_buf() -> None:
            text_piece = "\n".join(page_buf).strip()
            if text_piece:
                current_segments.append((p_num, text_piece))
            page_buf.clear()

        for line in lines:
            stripped = line.strip()
            if not stripped:
                page_buf.append("")
                continue

            # Skip in-chapter mini-TOC dot-leader lines (e.g., Kuphaldt chapter contents)
            if ". . . ." in stripped or "......" in stripped:
                continue

            # Detect standalone end-of-chapter References / Bibliography section heading
            if stripped.lower() in {"references", "bibliography"}:
                commit_page_buf()
                flush_block()
                current_section = stripped
                current_subsection = None
                continue

            matched_heading = False

            # 1) Check exact match with PDF outline child node on this page
            stripped_no_num = re.sub(r"^\d+(?:\.\d+)*\s*", "", stripped).strip().lower()
            if stripped_no_num in outline_titles_norm and len(stripped) <= 115:
                node = outline_titles_norm[stripped_no_num]
                commit_page_buf()
                flush_block()
                if node.depth <= 1:
                    current_section = node.title
                    current_subsection = None
                else:
                    current_subsection = node.title
                page_buf.append(stripped)
                matched_heading = True

            # 2) Check numbered Subsection regex (X.Y.Z Title)
            if not matched_heading:
                m_sub = subsec_re.match(stripped)
                if m_sub and _is_valid_heading_text(m_sub.group(2)):
                    commit_page_buf()
                    flush_block()
                    current_subsection = f"{m_sub.group(1)} {m_sub.group(2).strip()}"
                    page_buf.append(stripped)
                    matched_heading = True

            # 3) Check numbered Section regex (X.Y Title)
            if not matched_heading:
                m_sec = sec_re.match(stripped)
                if m_sec and _is_valid_heading_text(m_sec.group(2)):
                    # For MIT single-integer headings ("1 Introduction"), avoid numbered list items
                    num_part = m_sec.group(1)
                    title_part = m_sec.group(2).strip()
                    if "." in num_part or (len(title_part) <= 65 and not title_part.endswith(".")):
                        commit_page_buf()
                        flush_block()
                        current_section = f"{num_part} {title_part}"
                        current_subsection = None
                        page_buf.append(stripped)
                        matched_heading = True

            if not matched_heading:
                page_buf.append(line)

        # If an outline child node started on this page wasn't matched verbatim in text,
        # attach its title cleanly without dropping text
        if page_outline_nodes and not current_section and len(page_outline_nodes) == 1:
            current_section = page_outline_nodes[0].title

        commit_page_buf()
        if ep.tables:
            current_tables.extend(ep.tables)

    flush_block()

    # If chapter produced no blocks at all (e.g., short intro chapter), keep whole chapter
    if not blocks:
        segs = [
            (p, _strip_running_headers(pages_by_num[p].raw_text, chapter_title, book.book_title))
            for p in range(page_start, page_end + 1)
            if p in pages_by_num and pages_by_num[p].raw_text.strip()
        ]
        segs = [(p, t) for p, t in segs if t]
        if segs:
            blocks.append(
                SectionBlock(
                    book_title=book.book_title,
                    author=book.author,
                    language=book.language,
                    license_status=book.license_status,
                    source_file=book.filename,
                    primary_subject=book.primary_subject,
                    chapter=chapter_title,
                    section=None,
                    subsection=None,
                    page_start=segs[0][0],
                    page_end=segs[-1][0],
                    page_segments=segs,
                    tables=[t for p in range(page_start, page_end + 1) if p in pages_by_num for t in pages_by_num[p].tables],
                )
            )

    return blocks


def detect_document_structure(
    book: BookSpec,
    extracted_pages: list[ExtractedPage],
) -> list[SectionBlock]:
    """
    Detect Book -> Chapter -> Section -> Subsection hierarchy for `book`
    while guaranteeing zero cross-chapter content mixing.
    """
    pages_by_num = {ep.page_number: ep for ep in extracted_pages}
    chapters = _detect_chapters_for_book(book, pages_by_num)

    all_blocks: list[SectionBlock] = []
    for chapter_title, p_start, p_end, child_outline in chapters:
        sec_blocks = _split_chapter_into_sections(
            book=book,
            chapter_title=chapter_title,
            page_start=p_start,
            page_end=p_end,
            child_outline=child_outline,
            pages_by_num=pages_by_num,
        )
        all_blocks.extend(sec_blocks)

    return all_blocks
