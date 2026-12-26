"""
Stage 6 & 7: Dynamic Engineering Classification & ChromaDB Metadata Generation.

Responsibilities:
- Dynamically classify every chunk based on its ACTUAL content (plus chapter/section
  context) into:
    - `subject`
    - `topic`
    - `subtopic`
    - `content_type` (one of: `theoretical_explanation`, `mathematical_equation`,
      `numerical_example`, `component_description`, `technical_specification`,
      `operational_principle`, `comparison`, `testing_procedure`)
- Never assign constant `topic`/`subtopic` values across all chunks.
- Never invent chapter names or page numbers; omit unavailable fields so ChromaDB
  metadata remains strictly primitive (`str | int | float | bool`).
"""

from __future__ import annotations

import re
from typing import Any

from .config import COLLECTION_NAME
from .models import SectionBlock

# ---------------------------------------------------------------------------
# Topic & Subtopic Taxonomy (weighted keyword rules scored per chunk)
# Each entry: (subject, topic, subtopic, [keywords/patterns])
# ---------------------------------------------------------------------------
_TOPIC_RULES: list[tuple[str, str, str, tuple[str, ...]]] = [
    # --- Transformer Fundamentals & EMF ---
    (
        "transformers",
        "transformer_fundamentals",
        "emf_equation",
        ("emf equation", "4.44", "induced emf", "induced voltage", "turns ratio", "voltage ratio", "transformation ratio", "e1/e2", "v1/v2", "n1/n2"),
    ),
    (
        "transformers",
        "transformer_fundamentals",
        "ideal_and_practical_transformer",
        ("ideal transformer", "practical transformer", "no-load current", "magnetizing current", "exciting current", "dot convention", "polarity", "phasing", "mutual inductance"),
    ),
    (
        "transformers",
        "transformer_fundamentals",
        "voltage_regulation",
        ("voltage regulation", "percent regulation", "load voltage drop", "leading power factor", "lagging power factor", "tap changer", "on-load tap", "oltc", "off-circuit tap"),
    ),
    (
        "transformers",
        "transformer_fundamentals",
        "per_unit_system",
        ("per-unit", "per unit", "base impedance", "base kva", "base mva", "pu impedance", "percent impedance"),
    ),
    # --- Transformer Construction & Components ---
    (
        "transformers",
        "transformer_construction",
        "transformer_core",
        ("transformer core", "magnetic core", "crgo", "silicon steel", "grain-oriented", "grain oriented", "lamination", "core-type", "shell-type", "core limb", "yoke", "mitred", "step-lap", "amorphous core", "stacking factor", "core bolt"),
    ),
    (
        "transformers",
        "transformer_construction",
        "transformer_windings",
        ("transformer winding", "hv winding", "lv winding", "helical winding", "disc winding", "layer winding", "interleaved winding", "concentric winding", "sandwich winding", "ctc", "continuously transposed", "copper conductor", "winding arrangement"),
    ),
    (
        "transformers",
        "transformer_components",
        "bushings_and_accessories",
        ("bushing", "conservator", "buchholz", "breather", "silica gel", "pressure relief", "explosion vent", "radiator", "tank wall", "clamping structure", "flitch plate", "tie plate", "magnetic shunt"),
    ),
    # --- Transformer Types ---
    (
        "transformers",
        "transformer_types",
        "autotransformer",
        ("autotransformer", "auto-transformer", "common winding", "series winding", "co-ratio", "saving in copper"),
    ),
    (
        "transformers",
        "transformer_types",
        "instrument_transformers",
        ("current transformer", "potential transformer", "voltage transformer", "instrument transformer", "ct burden", "ratio error", "phase angle error", "metering transformer"),
    ),
    (
        "transformers",
        "transformer_types",
        "special_transformers",
        ("rectifier transformer", "furnace transformer", "phase-shifting transformer", "converter transformer", "hvdc transformer", "traction transformer", "dry-type transformer", "cast resin", "scott-t", "scott connection", "earthing transformer", "zig-zag", "grounding transformer", "distribution transformer", "power transformer", "generator transformer"),
    ),
    # --- Three-Phase & Vector Groups ---
    (
        "transformers",
        "transformer_vector_groups",
        "three_phase_connections",
        ("vector group", "dyn11", "ynd1", "yy0", "dd0", "delta-wye", "wye-delta", "star-delta", "delta-star", "tertiary winding", "three-phase transformer", "zero-sequence", "parallel operation", "phase displacement", "clock notation"),
    ),
    # --- Equivalent Circuits & Impedance ---
    (
        "transformers",
        "transformer_equivalent_circuits",
        "equivalent_circuit_modeling",
        ("equivalent circuit", "referred to primary", "referred to secondary", "t-equivalent", "cantilever", "phasor diagram", "magnetizing reactance", "core loss resistance", "open-circuit test", "short-circuit test", "three-winding", "multi-winding"),
    ),
    (
        "transformers",
        "transformer_impedance_and_short_circuit",
        "leakage_impedance",
        ("leakage reactance", "leakage flux", "leakage impedance", "short-circuit impedance", "percentage impedance", "rogowski factor", "ampere-turn", "reactance calculation"),
    ),
    (
        "transformers",
        "transformer_impedance_and_short_circuit",
        "short_circuit_forces",
        ("short-circuit force", "radial force", "axial force", "buckling", "hoop stress", "electromagnetic force", "short-circuit strength", "short-circuit withstand", "asymmetry factor", "peak short-circuit"),
    ),
    # --- Losses, Efficiency & Magnetics ---
    (
        "transformers",
        "transformer_losses_and_efficiency",
        "core_losses",
        ("core loss", "no-load loss", "iron loss", "hysteresis loss", "steinmetz", "eddy current loss", "anomalous loss", "excess loss", "b-h curve", "magnetization curve", "core saturation", "inrush current", "magnetizing inrush", "overexcitation", "overfluxing", "magnetostriction", "transformer noise"),
    ),
    (
        "transformers",
        "transformer_losses_and_efficiency",
        "winding_and_stray_losses",
        ("copper loss", "load loss", "i2r loss", "stray loss", "winding eddy loss", "proximity effect", "skin effect", "tank loss", "flitch plate loss", "structural loss", "harmonic loss", "k-factor"),
    ),
    (
        "transformers",
        "transformer_losses_and_efficiency",
        "transformer_efficiency",
        ("efficiency", "maximum efficiency", "all-day efficiency", "commercial efficiency", "loss capitalization", "total owning cost"),
    ),
    # --- Insulation, Surges & Cooling ---
    (
        "transformers",
        "transformer_insulation_and_cooling",
        "insulation_design",
        ("insulation", "dielectric", "mineral oil", "pressboard", "kraft paper", "oil-barrier", "oil duct", "breakdown voltage", "creepage", "clearance", "partial discharge", "electric field stress", "electrostatic shield", "ester oil"),
    ),
    (
        "transformers",
        "transformer_insulation_and_cooling",
        "cooling_and_thermal",
        ("cooling", "onan", "onaf", "ofaf", "odaf", "ofwf", "hot-spot", "hotspot", "top-oil", "temperature rise", "thermal model", "heat transfer", "convection", "oil flow", "winding gradient", "thermal life", "loading guide"),
    ),
    (
        "transformers",
        "transformer_surges_and_transients",
        "surge_and_impulse_phenomena",
        ("surge", "lightning impulse", "switching impulse", "bil", "initial voltage distribution", "series capacitance", "ground capacitance", "alpha factor", "natural frequency", "resonance", "transferred surge", "very fast transient", "arresters"),
    ),
    # --- Monitoring, Diagnostics & Testing ---
    (
        "transformers",
        "transformer_diagnostics_and_testing",
        "diagnostics_and_condition_monitoring",
        ("dissolved gas analysis", "dga", "duval triangle", "rogers ratio", "fra", "frequency response analysis", "sweep frequency", "tan delta", "dissipation factor", "power factor test", "insulation resistance", "moisture", "furan", "degree of polymerization", "diagnostic", "routine test", "type test", "applied voltage test", "induced voltage test"),
    ),
    # --- Electromagnetic Principles ---
    (
        "electromagnetism",
        "electromagnetic_principles",
        "faradays_law_and_induction",
        ("faraday", "lenz", "electromagnetic induction", "magnetic flux", "flux linkage", "self-inductance", "self inductance", "mutual inductance", "inductance", "maxwell", "poynting", "vector potential", "finite element", "fem"),
    ),
    (
        "electromagnetism",
        "electromagnetic_principles",
        "magnetic_circuits",
        ("magnetic circuit", "reluctance", "mmf", "magnetomotive force", "ampere's law", "amperes law", "biot-savart", "permeability", "flux density", "magnetic field intensity", "air gap", "ferromagnetic", "coenergy", "magnetic energy"),
    ),
    (
        "electromagnetism",
        "electromagnetic_principles",
        "electrostatics_and_capacitance",
        ("coulomb", "gauss's law", "electric field", "electric potential", "capacitance", "capacitor", "dielectric constant", "permittivity", "electric flux"),
    ),
    # --- AC Circuits & Power Systems ---
    (
        "electric_circuits",
        "ac_circuit_fundamentals",
        "reactance_impedance_and_phasors",
        ("reactance", "impedance", "admittance", "susceptance", "phasor", "complex number", "sinusoidal", "rms", "root mean square", "kirchhoff", "thevenin", "norton", "rlc", "series resonance", "parallel resonance", "transfer function", "fourier", "harmonic"),
    ),
    (
        "power_systems",
        "power_systems_fundamentals",
        "polyphase_and_power_flow",
        ("polyphase", "three-phase", "balanced three-phase", "symmetrical components", "positive sequence", "negative sequence", "load flow", "power factor", "reactive power", "apparent power", "real power", "transmission line", "fault calculation"),
    ),
    # --- Electric Machines ---
    (
        "electric_machines",
        "electric_machines_fundamentals",
        "rotating_machines",
        ("synchronous machine", "induction motor", "induction machine", "dc machine", "commutator", "permanent magnet", "brushless dc", "stator", "rotor", "torque", "slip", "armature", "winding inductance", "salient pole"),
    ),
]

# ---------------------------------------------------------------------------
# Content Type Classification Patterns
# ---------------------------------------------------------------------------
_TEST_PROC_RE = re.compile(
    r"\b(?:test procedure|routine test|type test|special test|open[- ]circuit test|short[- ]circuit test|impulse test|applied voltage test|induced overvoltage|dissolved gas analysis|dga|fra test|measurement setup|iec\s*60076|ieee\s*c57)\b",
    re.IGNORECASE,
)
_COMPARISON_RE = re.compile(
    r"\b(?:compared to|comparison|whereas|in contrast|advantage|disadvantage|advantages and disadvantages|on the other hand|versus|\bvs\.?\b|superior to|compared with)\b",
    re.IGNORECASE,
)
_EXAMPLE_RE = re.compile(
    r"\b(?:example\s+\d|worked example|problem\s+\d|solution\s*:|calculate the|determine the|find the|suppose a \d|consider a \d+\s*(?:kva|mva|kv|v|hz|a|ohm))\b",
    re.IGNORECASE,
)
_SPEC_RE = re.compile(
    r"\b(?:rated|rating|specification|standard|iec\s*\d+|ieee\s*[a-z]?\d+|is\s*\d+|typical values?|class\s+[a-z0-9]|maximum permissible|limit[s]? of|temperature rise limit)\b",
    re.IGNORECASE,
)
_COMPONENT_RE = re.compile(
    r"\b(?:consists of|constructed of|made of|laminated|core limb|yoke|winding conductor|bushing|conservator|buchholz relay|radiator|tap changer|pressboard|tank wall|clamping|cooling fan)\b",
    re.IGNORECASE,
)
_PRINCIPLE_RE = re.compile(
    r"\b(?:working principle|operating principle|operates by|how a transformer works|principle of operation|produces a magnetic flux|links the secondary|induces an emf|opposes the change|mutual induction)\b",
    re.IGNORECASE,
)


def classify_topic_and_subtopic(
    content: str,
    block: SectionBlock,
) -> tuple[str, str, str]:
    """
    Dynamically determine (subject, topic, subtopic) from actual chunk content
    and structural headings (chapter/section/subsection).
    """
    body_low = content.lower()
    heading_low = " ".join(
        p for p in (block.chapter, block.section or "", block.subsection or "") if p
    ).lower()

    best_score = 0.0
    best_match: tuple[str, str, str] | None = None

    for subject, topic, subtopic, keywords in _TOPIC_RULES:
        score = 0.0
        for kw in keywords:
            # Count hits in actual chunk content (primary signal)
            body_hits = body_low.count(kw)
            if body_hits:
                weight = 2.0 if " " in kw else 1.2
                score += min(body_hits, 4) * weight
            # Bonus if heading aligns
            if kw in heading_low:
                score += 2.5 if " " in kw else 1.5

        if score > best_score:
            best_score = score
            best_match = (subject, topic, subtopic)

    if best_match and best_score >= 1.5:
        return best_match

    # Fallback: derive clean snake_case topic/subtopic from actual chapter/section titles
    chap_slug = _slugify(block.chapter, fallback="electrical_engineering_fundamentals")
    sec_slug = _slugify(block.section or block.subsection or block.chapter, fallback="general_concepts")
    return block.primary_subject, chap_slug, sec_slug


def classify_content_type(
    content: str,
    has_equation: bool,
    has_table: bool,
) -> str:
    """
    Classify chunk into one of the standard engineering content types:
    - technical_specification
    - numerical_example
    - testing_procedure
    - mathematical_equation
    - comparison
    - component_description
    - operational_principle
    - theoretical_explanation
    """
    if has_table:
        if _COMPARISON_RE.search(content):
            return "comparison"
        return "technical_specification"

    scores: dict[str, float] = {
        "numerical_example": 0.0,
        "testing_procedure": 0.0,
        "mathematical_equation": 0.0,
        "technical_specification": 0.0,
        "comparison": 0.0,
        "component_description": 0.0,
        "operational_principle": 0.0,
        "theoretical_explanation": 1.0,  # baseline fallback
    }

    ex_hits = len(_EXAMPLE_RE.findall(content))
    if ex_hits:
        scores["numerical_example"] += ex_hits * 2.5
        if re.search(r"=\s*\d+(?:\.\d+)?\s*(?:V|A|kV|kVA|MVA|W|kW|Hz|Ω|%|Wb|T|H)\b", content):
            scores["numerical_example"] += 2.0

    test_hits = len(_TEST_PROC_RE.findall(content))
    if test_hits:
        scores["testing_procedure"] += test_hits * 2.4

    if has_equation:
        eq_count = len(re.findall(r"[A-Za-zΦφωΩημλΔπ][A-Za-z0-9_′']*\s*=\s*[^=\n]{3,}", content))
        scores["mathematical_equation"] += 2.2 + min(eq_count, 5) * 0.8

    spec_hits = len(_SPEC_RE.findall(content))
    if spec_hits >= 2:
        scores["technical_specification"] += spec_hits * 1.3

    comp_hits = len(_COMPARISON_RE.findall(content))
    if comp_hits >= 2:
        scores["comparison"] += comp_hits * 1.6

    part_hits = len(_COMPONENT_RE.findall(content))
    if part_hits >= 2:
        scores["component_description"] += part_hits * 1.4

    prin_hits = len(_PRINCIPLE_RE.findall(content))
    if prin_hits:
        scores["operational_principle"] += prin_hits * 2.0

    return max(scores.items(), key=lambda kv: kv[1])[0]


def _slugify(text: str, fallback: str) -> str:
    cleaned = re.sub(r"^(?:chapter|class notes|appendix)\s+[a-z0-9]+[.:]?\s*", "", text, flags=re.IGNORECASE)
    cleaned = re.sub(r"^\d+(?:\.\d+)*\s*", "", cleaned)
    slug = re.sub(r"[^a-z0-9]+", "_", cleaned.lower()).strip("_")
    return slug[:60] if slug else fallback


def build_chunk_metadata(
    block: SectionBlock,
    content: str,
    page_start: int,
    page_end: int,
    token_count: int,
    has_equation: bool,
    has_table: bool,
) -> dict[str, Any]:
    """
    Build a ChromaDB-compliant metadata dictionary matching Section 7 schema.
    Unavailable fields are omitted (never stored as None).
    """
    subject, topic, subtopic = classify_topic_and_subtopic(content, block)
    content_type = classify_content_type(content, has_equation=has_equation, has_table=has_table)

    meta: dict[str, Any] = {
        "collection": COLLECTION_NAME,
        "subject": subject,
        "topic": topic,
        "subtopic": subtopic,
        "content_type": content_type,
        "book_title": block.book_title,
        "author": block.author,
        "chapter": block.chapter,
        "page_start": int(page_start),
        "page_end": int(page_end),
        "language": block.language,
        "source_file": block.source_file,
        "has_equation": bool(has_equation),
        "has_table": bool(has_table),
        "token_count": int(token_count),
    }

    if block.section:
        meta["section"] = block.section
    if block.subsection:
        meta["subsection"] = block.subsection

    # Guarantee strictly primitive ChromaDB metadata values
    return {k: v for k, v in meta.items() if v is not None and v != ""}
