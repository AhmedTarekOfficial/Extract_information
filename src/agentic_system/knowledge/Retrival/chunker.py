"""
Stage 3, 4 & 5: Semantic, Equation-Aware & Table-Aware Content Chunking.

Responsibilities:
- Count tokens offline using the local cached `intfloat/multilingual-e5-base`
  SentencePiece tokenizer (exact alignment with the embedding model's 512-token window).
- Never mix content from different chapters (chunks are built strictly inside a
  single SectionBlock).
- Keep mathematical equations coupled with their surrounding explanation, variable
  definitions (`where ...`), units, and assumptions.
- Keep worked numerical examples cohesive and avoid breaking sentences mid-thought.
- Format technical tables as structured Markdown; split oversized tables ONLY by
  repeating the table caption and column header rows in each part.
- Generate deterministic SHA-256 unique IDs for idempotent ChromaDB deduplication.
"""

from __future__ import annotations

import hashlib
import logging
import re
from functools import lru_cache
from typing import Callable

from src.agentic_system.knowledge.embedding import (
    DEFAULT_EMBEDDING_MODEL,
    _resolve_local_snapshot,
)

from .classifier import build_chunk_metadata
from .config import (
    DEFAULT_CHUNK_OVERLAP,
    DEFAULT_CHUNK_SIZE,
    MAX_CHUNK_SIZE,
    MIN_CHUNK_TOKENS,
)
from .models import ExtractedTable, KnowledgeChunk, SectionBlock

logger = logging.getLogger(__name__)

# Equation indicators (algebraic assignments, numbered equations, EM/transformer math)
_EQUATION_LINE_RE = re.compile(
    r"(?:"
    r"\(\d+(?:\.\d+)+\)\s*$"                             # numbered eq like (1.4) or (2.12)
    r"|[A-Za-zΦφωΩημλΔπ][A-Za-z0-9_′']*\s*=\s*[^=\n]{3,}" # variable = expression
    r"|4\.44\s*[×*x·]?\s*f"                               # EMF equation pattern
    r"|d[ΦφλiBv]/dt"                                      # Faraday / Lenz derivative
    r"|∮|∫|∑|√|±|≤|≥|≈|∝"                                 # Unicode math operators
    r")"
)

_VAR_EXPLANATION_START_RE = re.compile(
    r"^\s*(?:where|in which|here|with|representing|denoting)\b",
    re.IGNORECASE,
)

_VAR_DEF_INLINE_RE = re.compile(
    r"(?:\bwhere\b.{0,120}(?:is|are|denotes?|represents?|=|:)|\b(?:Volts?|Amperes?|Webers?|Tesla|Hz|Ohms?|Watts?|Henrys?|Farads?|kVA|MVA|kV|p\.u\.|Wb|m²|mm²)\b)",
    re.IGNORECASE | re.DOTALL,
)

_EXAMPLE_START_RE = re.compile(
    r"^\s*(?:Example|Worked Example|Problem|Sample Calculation)\s+\d*",
    re.IGNORECASE,
)

_SOLUTION_START_RE = re.compile(
    r"^\s*(?:Solution|Answer|Given|Step\s+\d+)\s*[:.]?",
    re.IGNORECASE,
)

_CITE_NOISE_RE = re.compile(
    r"(?:IEEE\s+Trans|CIGRE|Proc\.\s+IEE|Vol\.\s+\d|pp\.\s+\d+[-–]\d+|\b\d{4},\s*pp\.|Paper\s+No\.)",
    re.IGNORECASE,
)
_AUTHOR_CITE_RE = re.compile(r"(?m)^\s*\d{1,3}\.\s+[A-Z][a-z]+,\s+[A-Z]\.")
_NUMBER_LIST_ONLY_RE = re.compile(r"^\s*\d{1,3}\.?(?:\s+\d{1,3}\.?){5,}\s*$")

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9(\[])")


@lru_cache(maxsize=1)
def get_token_counter() -> Callable[[str], int]:
    """
    Return an offline token counter using the local cached E5 SentencePiece tokenizer.
    Falls back to a deterministic word-piece estimator if tokenizer cannot load.
    """
    try:
        from transformers import AutoTokenizer

        snapshot = _resolve_local_snapshot(DEFAULT_EMBEDDING_MODEL)
        if snapshot:
            tokenizer = AutoTokenizer.from_pretrained(snapshot, local_files_only=True)
            # We only use this tokenizer to measure lengths before splitting into <=500-token chunks
            tokenizer.model_max_length = 1_000_000

            def _count(text: str) -> int:
                if not text:
                    return 0
                return len(tokenizer.encode(text, add_special_tokens=False))

            return _count
    except Exception as exc:
        logger.warning("Could not load local E5 tokenizer (%s); using heuristic token counter.", exc)

    def _fallback(text: str) -> int:
        if not text:
            return 0
        return int(len(text.split()) * 1.35)

    return _fallback


def detect_equation_signals(text: str) -> tuple[bool, bool]:
    """Return (has_equation, has_variable_explanation_or_units)."""
    has_eq = bool(_EQUATION_LINE_RE.search(text))
    if not has_eq:
        return False, False
    has_vars = bool(_VAR_DEF_INLINE_RE.search(text))
    return True, has_vars


def make_chunk_id(
    source_file: str,
    chapter: str,
    section: str | None,
    page_start: int,
    page_end: int,
    content: str,
) -> str:
    """Deterministic SHA-256 chunk ID for idempotent storage & deduplication."""
    norm_content = re.sub(r"\s+", " ", content.strip().lower())
    raw_key = f"{source_file}|{chapter}|{section or ''}|{page_start}|{page_end}|{norm_content}"
    digest = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:24]
    prefix = re.sub(r"[^a-z0-9]+", "_", source_file.lower().replace(".pdf", ""))[:24].strip("_")
    return f"fund_{prefix}_{page_start}_{digest}"


def _split_into_paragraphs(text: str) -> list[str]:
    """Split text into paragraphs while keeping short equation lines attached."""
    raw_paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    return raw_paras


def _merge_cohesive_units(
    units: list[tuple[int, int, str]],
    count_tokens: Callable[[str], int],
    max_tokens: int,
) -> list[tuple[int, int, str]]:
    """
    Glue indivisible engineering pairs before chunk assembly:
    - Equation paragraph + immediately following 'where ...' variable definition
    - Example statement + immediately following 'Solution:' paragraph
    - Standalone short heading/label + its immediately following body paragraph
    """
    if not units:
        return []

    merged: list[tuple[int, int, str]] = []
    i = 0
    while i < len(units):
        p_s, p_e, txt = units[i]

        while i + 1 < len(units):
            n_s, n_e, n_txt = units[i + 1]
            combined = f"{txt}\n\n{n_txt}"
            comb_tokens = count_tokens(combined)

            is_short_lead = count_tokens(txt) < 40 and (
                txt.endswith(":") or len(txt.splitlines()) == 1
            )
            eq_followed_by_vars = bool(_EQUATION_LINE_RE.search(txt)) and bool(
                _VAR_EXPLANATION_START_RE.match(n_txt)
            )
            lead_followed_by_eq = (
                txt.rstrip().endswith(":") and bool(_EQUATION_LINE_RE.search(n_txt))
            )
            example_followed_by_sol = bool(_EXAMPLE_START_RE.match(txt)) and bool(
                _SOLUTION_START_RE.match(n_txt)
            )

            if (is_short_lead or eq_followed_by_vars or lead_followed_by_eq or example_followed_by_sol) and comb_tokens <= max_tokens:
                txt = combined
                p_e = max(p_e, n_e)
                i += 1
            else:
                break

        merged.append((p_s, p_e, txt))
        i += 1

    return merged


def _split_oversized_unit(
    p_start: int,
    p_end: int,
    text: str,
    count_tokens: Callable[[str], int],
    target_tokens: int,
    overlap_tokens: int,
) -> list[tuple[int, int, str]]:
    """
    Split a single paragraph larger than MAX_CHUNK_SIZE along sentence boundaries
    (never mid-sentence or mid-equation where avoidable) with token overlap.
    """
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(text) if s.strip()]
    if len(sentences) <= 1:
        # Fallback: split by lines, then words
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        if len(lines) > 1:
            sentences = lines
        else:
            words = text.split()
            chunks_out: list[tuple[int, int, str]] = []
            step = max(target_tokens - overlap_tokens, 50)
            approx_words = int(target_tokens * 0.72)
            approx_step = max(int(step * 0.72), 40)
            for idx in range(0, len(words), approx_step):
                piece = " ".join(words[idx : idx + approx_words]).strip()
                if piece:
                    chunks_out.append((p_start, p_end, piece))
                if idx + approx_words >= len(words):
                    break
            return chunks_out

    parts: list[tuple[int, int, str]] = []
    buf: list[str] = []
    buf_toks = 0

    for sent in sentences:
        s_toks = count_tokens(sent)
        if buf and buf_toks + s_toks > target_tokens:
            parts.append((p_start, p_end, " ".join(buf)))
            # Keep trailing overlap sentences
            ov_buf: list[str] = []
            ov_toks = 0
            for prev_s in reversed(buf):
                pt = count_tokens(prev_s)
                if ov_toks + pt > overlap_tokens and ov_buf:
                    break
                ov_buf.insert(0, prev_s)
                ov_toks += pt
            buf = ov_buf
            buf_toks = ov_toks

        buf.append(sent)
        buf_toks += s_toks

    if buf:
        parts.append((p_start, p_end, " ".join(buf)))
    return parts


def _build_heading_anchor(block: SectionBlock) -> str:
    """Short faithful heading prefix preserving original chapter/section context."""
    parts = [block.chapter]
    if block.section:
        parts.append(block.section)
    if block.subsection:
        parts.append(block.subsection)
    return " > ".join(parts)


def _chunk_table(
    table: ExtractedTable,
    block: SectionBlock,
    count_tokens: Callable[[str], int],
    max_tokens: int,
) -> list[tuple[int, int, str]]:
    """
    Convert a technical table into one or more Markdown chunks.
    If the table exceeds `max_tokens`, split by rows while REPEATING caption + header rows.
    """
    anchor = _build_heading_anchor(block)
    full_md = f"[{anchor}]\n\n{table.markdown}"
    if count_tokens(full_md) <= max_tokens:
        return [(table.page_number, table.page_number, full_md)]

    col_count = max(len(table.headers), max((len(r) for r in table.rows), default=0))
    norm_headers = [h.replace("|", "/") for h in table.headers] + [""] * (col_count - len(table.headers))
    header_prefix = (
        f"[{anchor}]\n\n"
        + (f"**{table.caption} (continued)**\n" if table.caption else "")
        + "| " + " | ".join(norm_headers) + " |\n"
        + "| " + " | ".join(["---"] * col_count) + " |"
    )
    first_prefix = (
        f"[{anchor}]\n\n"
        + (f"**{table.caption}**\n" if table.caption else "")
        + "| " + " | ".join(norm_headers) + " |\n"
        + "| " + " | ".join(["---"] * col_count) + " |"
    )

    pieces: list[tuple[int, int, str]] = []
    current_lines: list[str] = [first_prefix]
    current_tokens = count_tokens(first_prefix)

    for row in table.rows:
        padded = [c.replace("|", "/") for c in row] + [""] * (col_count - len(row))
        row_line = "| " + " | ".join(padded[:col_count]) + " |"
        row_toks = count_tokens(row_line)

        if len(current_lines) > 1 and current_tokens + row_toks > max_tokens:
            pieces.append((table.page_number, table.page_number, "\n".join(current_lines)))
            current_lines = [header_prefix, row_line]
            current_tokens = count_tokens(header_prefix) + row_toks
        else:
            current_lines.append(row_line)
            current_tokens += row_toks

    if len(current_lines) > 1:
        pieces.append((table.page_number, table.page_number, "\n".join(current_lines)))

    return pieces


def chunk_section_block(
    block: SectionBlock,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
    max_chunk_size: int = MAX_CHUNK_SIZE,
    min_chunk_tokens: int = MIN_CHUNK_TOKENS,
) -> list[KnowledgeChunk]:
    """
    Split a single SectionBlock (strictly within one chapter/section) into
    meaningful, equation-preserving, table-preserving KnowledgeChunks.
    """
    count_tokens = get_token_counter()
    anchor = _build_heading_anchor(block)
    anchor_line = f"[{anchor}]"
    anchor_tokens = count_tokens(anchor_line) + 2
    effective_target = max(chunk_size - anchor_tokens, 200)
    effective_max = max(max_chunk_size - anchor_tokens, 240)

    # 1. Break each page segment into (page_start, page_end, paragraph_text)
    raw_units: list[tuple[int, int, str]] = []
    for p_num, p_text in block.page_segments:
        for para in _split_into_paragraphs(p_text):
            raw_units.append((p_num, p_num, para))

    # 2. Merge equation+variable definitions, short lead-ins, and example+solution
    cohesive_units = _merge_cohesive_units(raw_units, count_tokens, max_tokens=effective_max)

    # 3. Expand any single unit exceeding effective_max along sentence boundaries
    normalized_units: list[tuple[int, int, str]] = []
    for p_s, p_e, txt in cohesive_units:
        if count_tokens(txt) > effective_max:
            normalized_units.extend(
                _split_oversized_unit(
                    p_s, p_e, txt, count_tokens, effective_target, chunk_overlap
                )
            )
        else:
            normalized_units.append((p_s, p_e, txt))

    # 4. Pack units into overlapping chunks preserving exact page_start..page_end
    assembled: list[tuple[int, int, str]] = []
    buf: list[tuple[int, int, str]] = []
    buf_tokens = 0

    for unit in normalized_units:
        u_toks = count_tokens(unit[2])
        if buf and buf_tokens + u_toks > effective_target:
            # Allow slight flexibility up to effective_max to finish a small trailing unit
            if buf_tokens + u_toks <= effective_max and u_toks <= 90:
                buf.append(unit)
                buf_tokens += u_toks
                continue

            p_s = min(x[0] for x in buf)
            p_e = max(x[1] for x in buf)
            body = "\n\n".join(x[2] for x in buf)
            assembled.append((p_s, p_e, body))

            # Build overlap tail from previous units
            ov_buf: list[tuple[int, int, str]] = []
            ov_toks = 0
            for prev_u in reversed(buf):
                pt = count_tokens(prev_u[2])
                if ov_toks + pt > chunk_overlap and ov_buf:
                    break
                if pt <= chunk_overlap + 40:
                    ov_buf.insert(0, prev_u)
                    ov_toks += pt
                else:
                    break
            buf = ov_buf
            buf_tokens = ov_toks

        buf.append(unit)
        buf_tokens += u_toks

    if buf:
        p_s = min(x[0] for x in buf)
        p_e = max(x[1] for x in buf)
        body = "\n\n".join(x[2] for x in buf)
        # If the final trailing chunk is tiny and we have a previous chunk, merge if safe
        if assembled and count_tokens(body) < min_chunk_tokens:
            prev_s, prev_e, prev_body = assembled[-1]
            merged_body = f"{prev_body}\n\n{body}"
            if count_tokens(merged_body) <= effective_max + 30:
                assembled[-1] = (min(prev_s, p_s), max(prev_e, p_e), merged_body)
            else:
                assembled.append((p_s, p_e, body))
        else:
            assembled.append((p_s, p_e, body))

    # 5. Materialize KnowledgeChunk objects with contextual heading anchor & metadata
    chunks: list[KnowledgeChunk] = []
    seen_ids: set[str] = set()

    for p_s, p_e, body in assembled:
        content = f"{anchor_line}\n\n{body}".strip()
        toks = count_tokens(content)
        has_eq, eq_vars = detect_equation_signals(body)
        # Drop tiny meaningless fragments unless they contain an equation
        if toks < min_chunk_tokens and not has_eq:
            continue
        # Ensure meaningful alphanumeric content
        if sum(1 for c in body if c.isalnum()) < 40 and not has_eq:
            continue
        # Filter out pure bibliographic reference lists or orphaned number sequences
        if (
            len(_CITE_NOISE_RE.findall(body)) >= 4
            or len(_AUTHOR_CITE_RE.findall(body)) >= 3
            or _NUMBER_LIST_ONLY_RE.match(body.strip())
        ):
            continue

        cid = make_chunk_id(block.source_file, block.chapter, block.section, p_s, p_e, content)
        if cid in seen_ids:
            continue
        seen_ids.add(cid)

        meta = build_chunk_metadata(
            block=block,
            content=content,
            page_start=p_s,
            page_end=p_e,
            token_count=toks,
            has_equation=has_eq,
            has_table=False,
        )
        chunks.append(
            KnowledgeChunk(
                chunk_id=cid,
                content=content,
                metadata=meta,
                token_count=toks,
                has_equation=has_eq,
                has_table=False,
                equation_has_var_explanation=eq_vars,
            )
        )

    # 6. Emit dedicated structured Markdown table chunks (preserving headers & units)
    for table in block.tables:
        for t_s, t_e, t_md in _chunk_table(table, block, count_tokens, max_tokens=max_chunk_size):
            toks = count_tokens(t_md)
            if toks < 20:
                continue
            cid = make_chunk_id(block.source_file, block.chapter, block.section, t_s, t_e, t_md)
            if cid in seen_ids:
                continue
            seen_ids.add(cid)
            meta = build_chunk_metadata(
                block=block,
                content=t_md,
                page_start=t_s,
                page_end=t_e,
                token_count=toks,
                has_equation=False,
                has_table=True,
            )
            chunks.append(
                KnowledgeChunk(
                    chunk_id=cid,
                    content=t_md,
                    metadata=meta,
                    token_count=toks,
                    has_equation=False,
                    has_table=True,
                    equation_has_var_explanation=False,
                )
            )

    return chunks


def chunk_section_blocks(
    blocks: list[SectionBlock],
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> list[KnowledgeChunk]:
    """Chunk all SectionBlocks of a book with global per-book ID deduplication."""
    all_chunks: list[KnowledgeChunk] = []
    global_ids: set[str] = set()

    for block in blocks:
        for ch in chunk_section_block(
            block,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        ):
            if ch.chunk_id not in global_ids:
                global_ids.add(ch.chunk_id)
                all_chunks.append(ch)

    return all_chunks
