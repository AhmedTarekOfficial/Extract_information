"""
Official Model Context Protocol (MCP v2) Server for VoltSpec Transformer Engineering.

Exposes ONE unified protocol surface for ALL agents (local or external):
  1. `reasoning_sketchpad`                — Sequential Thinking / Draft Sketch reasoning tool
  2. `get_reasoning_sketch`               — Retrieve recorded reasoning draft & branches
  3. `rag_search_fundamentals`            — ChromaDB `fundamentals` Semantic Search + Metadata Filter
  4. `rag_list_topics`                    — Discover available topics/content types in `fundamentals`
  5. `tavily_web_search`                  — Live Tavily Web Search (IEC 60076 / IEEE C57 / utility grids)
  6. `transformer_engineering_calculator` — Deterministic Python Transformer Calculator

Run standalone via stdio transport:
    venv/bin/python -m src.agentic_system.mcp_server.server
"""

from __future__ import annotations

import json
import math
import os
import threading
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv
from mcp.server.mcpserver import MCPServer

from src.agentic_system.knowledge.Retrival import FundamentalsVectorStore

from .scratchpad import SCRATCHPAD_STORE
from .zoo_cad import generate_transformer_cad_via_zoo_mcp

load_dotenv(Path(__file__).resolve().parents[3] / ".env")
TAVILY_SEARCH_URL = "https://api.tavily.com/search"


def get_tavily_api_key() -> str | None:
    val = os.getenv("TAVILY_API_KEY", "").strip()
    return val or None

_STANDARD_IEC_KVA_RATINGS = [
    25, 50, 63, 100, 160, 200, 250, 315, 400, 500, 630, 800,
    1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000,
    10000, 12500, 16000, 20000, 25000, 31500, 40000, 50000, 63000,
    80000, 100000,
]

_VECTOR_STORE: FundamentalsVectorStore | None = None
_STORE_LOCK = threading.Lock()


def _get_vector_store() -> FundamentalsVectorStore:
    global _VECTOR_STORE
    if _VECTOR_STORE is None:
        with _STORE_LOCK:
            if _VECTOR_STORE is None:
                store = FundamentalsVectorStore()
                _ = store.embedder
                _VECTOR_STORE = store
    return _VECTOR_STORE


# ---------------------------------------------------------------------------
# Official MCP v2 Server Definition
# ---------------------------------------------------------------------------
mcp_server = MCPServer(
    name="voltspec-engineering-mcp",
    instructions=(
        "Unified MCP tool server for the VoltSpec Transformer Manufacturing Multi-Agent System. "
        "Provides structured Sequential Thinking / Draft Sketch reasoning (`reasoning_sketchpad`), "
        "ChromaDB `fundamentals` RAG search, Tavily live web research, and deterministic transformer calculations."
    ),
)


# ---------------------------------------------------------------------------
# Tool 1 & 2: Reasoning Scratchpad (Sequential Thinking / Draft Sketch)
# ---------------------------------------------------------------------------
@mcp_server.tool()
def reasoning_sketchpad(
    thought: str,
    thought_number: int = 1,
    total_thoughts: int = 3,
    next_thought_needed: bool = True,
    stage: str = "draft_sketch",
    session_id: str = "default",
    is_revision: bool = False,
    revises_thought: int | None = None,
    branch_id: str | None = None,
    branch_from_thought: int | None = None,
) -> str:
    """
    Structured Sequential Thinking & Draft Sketch tool that helps the LLM reason step-by-step
    before acting or finalizing engineering recommendations.

    Use this tool to:
    - Break down complex transformer requirements into a structured draft sketch.
    - Form and test engineering hypotheses (e.g., comparing dry-type vs oil-immersed via `branch_id`).
    - Explicitly revise an earlier assumption (`is_revision=True`, `revises_thought=N`) after observing RAG/Tavily/Calculator results.

    Args:
        thought: Current reasoning step, hypothesis, or structured engineering draft.
        thought_number: 1-based index of this reasoning step.
        total_thoughts: Current estimated total steps (can be adjusted dynamically).
        next_thought_needed: True if further thinking/verification is needed; False when draft is ready.
        stage: One of 'problem_framing', 'draft_sketch', 'verification', 'revision', 'synthesis'.
        session_id: Identifier grouping thoughts for the current task/session.
        is_revision: Set True when correcting or refining an earlier thought.
        revises_thought: The thought_number being revised (if is_revision is True).
        branch_id: Optional label when exploring an alternative design path (e.g. 'dry_type', 'oil_onan').
        branch_from_thought: Thought number from which this branch diverges.
    """
    result = SCRATCHPAD_STORE.record_thought(
        thought=thought,
        thought_number=thought_number,
        total_thoughts=total_thoughts,
        next_thought_needed=next_thought_needed,
        stage=stage,
        session_id=session_id,
        is_revision=is_revision,
        revises_thought=revises_thought,
        branch_id=branch_id,
        branch_from_thought=branch_from_thought,
    )
    return json.dumps(result, ensure_ascii=False)


@mcp_server.tool()
def get_reasoning_sketch(session_id: str = "default") -> str:
    """
    Retrieve all recorded reasoning thoughts, revisions, and design branches from
    the `reasoning_sketchpad` for a given `session_id`.
    """
    return json.dumps(SCRATCHPAD_STORE.get_sketch(session_id=session_id), ensure_ascii=False)


# ---------------------------------------------------------------------------
# Tool 3 & 4: Local Engineering RAG (`fundamentals` ChromaDB Collection)
# ---------------------------------------------------------------------------
@mcp_server.tool()
def rag_search_fundamentals(
    query: str,
    top_k: int = 3,
    topic: str | None = None,
    content_type: str | None = None,
) -> str:
    """
    Search the verified local Electrical Engineering & Transformer Knowledge Base
    (ChromaDB `fundamentals`, 3,705 chunks from 6 electrical engineering textbooks).
    Supports English and Arabic queries plus optional metadata filters.

    Args:
        query: Engineering search query (English or Arabic).
        top_k: Number of top matching chunks to return (1 to 5).
        topic: Optional topic filter (e.g. 'transformer_fundamentals', 'transformer_construction',
               'transformer_losses_and_efficiency', 'transformer_equivalent_circuits',
               'transformer_insulation_and_cooling', 'transformer_impedance_and_short_circuit',
               'transformer_vector_groups', 'transformer_types', 'transformer_diagnostics_and_testing',
               'electromagnetic_principles').
        content_type: Optional content type filter ('theoretical_explanation', 'mathematical_equation',
               'numerical_example', 'component_description', 'technical_specification',
               'operational_principle', 'comparison', 'testing_procedure').
    """
    k = max(1, min(int(top_k), 5))
    conditions: list[dict[str, Any]] = []
    if topic and topic.strip():
        conditions.append({"topic": topic.strip()})
    if content_type and content_type.strip():
        conditions.append({"content_type": content_type.strip()})

    where: dict[str, Any] | None = None
    if len(conditions) == 1:
        where = conditions[0]
    elif len(conditions) > 1:
        where = {"$and": conditions}

    store = _get_vector_store()
    hits = store.search(query=query, top_k=k, where=where)

    if not hits:
        return json.dumps(
            {
                "status": "no_results",
                "query": query,
                "filter_used": where,
                "hint": "Broaden the query or omit/adjust topic or content_type filter.",
            },
            ensure_ascii=False,
        )

    formatted = []
    for idx, h in enumerate(hits, 1):
        m = h["metadata"]
        formatted.append(
            {
                "rank": idx,
                "similarity_score": h["score"],
                "book_title": m.get("book_title"),
                "author": m.get("author"),
                "chapter": m.get("chapter"),
                "section": m.get("section"),
                "pages": f"p.{m.get('page_start')}-{m.get('page_end')}",
                "topic": m.get("topic"),
                "subtopic": m.get("subtopic"),
                "content_type": m.get("content_type"),
                "excerpt": h["content"][:550],
            }
        )
    return json.dumps(
        {"status": "ok", "results_count": len(formatted), "results": formatted},
        ensure_ascii=False,
    )


@mcp_server.tool()
def rag_list_topics() -> str:
    """
    List available topics, content types, and total chunk count in ChromaDB `fundamentals`
    to help agents pick accurate metadata filters.
    """
    stats = _get_vector_store().get_collection_stats()
    return json.dumps(
        {
            "collection": stats.get("collection"),
            "total_records": stats.get("total_records"),
            "top_topics": dict(list((stats.get("by_topic") or {}).items())[:20]),
            "content_types": stats.get("by_content_type") or {},
        },
        ensure_ascii=False,
    )


# ---------------------------------------------------------------------------
# Tool 5: Tavily Live Web Search
# ---------------------------------------------------------------------------
@mcp_server.tool()
def tavily_web_search(
    query: str,
    max_results: int = 3,
    search_depth: str = "basic",
) -> str:
    """
    Search the live web using Tavily API for IEC 60076 / IEEE C57 standards,
    national utility grid voltages (e.g., Egypt EEHC 11kV/22kV/400V 50Hz),
    fire-safety regulations, and up-to-date transformer component specs.

    Args:
        query: Specific technical search query.
        max_results: Number of web results (1 to 4).
        search_depth: 'basic' or 'advanced'.
    """
    api_key = get_tavily_api_key()
    if not api_key:
        return json.dumps(
            {"status": "error", "message": "TAVILY_API_KEY is not configured in .env."},
            ensure_ascii=False,
        )

    depth = "advanced" if search_depth == "advanced" else "basic"
    payload = {
        "api_key": api_key,
        "query": query,
        "max_results": max(1, min(int(max_results), 4)),
        "search_depth": depth,
        "include_answer": True,
    }
    try:
        resp = httpx.post(TAVILY_SEARCH_URL, json=payload, timeout=20.0)
        resp.raise_for_status()
        data = resp.json()
        results = [
            {
                "title": r.get("title"),
                "url": r.get("url"),
                "score": round(float(r.get("score", 0.0)), 4),
                "content": (r.get("content") or "")[:450],
            }
            for r in (data.get("results") or [])
        ]
        return json.dumps(
            {
                "status": "ok",
                "query": query,
                "tavily_answer": data.get("answer"),
                "results": results,
            },
            ensure_ascii=False,
        )
    except Exception as exc:
        return json.dumps(
            {"status": "error", "query": query, "message": str(exc)},
            ensure_ascii=False,
        )


# ---------------------------------------------------------------------------
# Tool 6: Deterministic Transformer Engineering Calculator
# ---------------------------------------------------------------------------
@mcp_server.tool()
def transformer_engineering_calculator(
    calculation_type: str,
    params_json: str,
) -> str:
    """
    Deterministic Python engineering calculator for electrical transformers.
    Always use this tool for numeric calculations instead of mental math.

    Supported `calculation_type` values and required `params_json` JSON keys:
    1. "kva_sizing": {"connected_load_kw": float, "demand_factor": 0.8, "power_factor": 0.85, "growth_margin": 0.25, "target_loading_factor": 0.8}
    2. "rated_currents": {"kva": float, "primary_kv": float, "secondary_v": float, "phases": 3}
    3. "emf_equation": {"frequency_hz": 50, "flux_density_t": 1.65, "core_area_m2": float, "turns": int}
    4. "efficiency_and_losses": {"kva": float, "power_factor": 0.85, "load_fraction": 1.0, "core_loss_kw": float, "full_load_copper_loss_kw": float}
    5. "short_circuit_current": {"kva": float, "voltage_v": float, "impedance_percent": float, "phases": 3}
    """
    try:
        p: dict[str, Any] = json.loads(params_json) if isinstance(params_json, str) else dict(params_json)
    except Exception as exc:
        return json.dumps({"status": "error", "message": f"Invalid params_json: {exc}"})

    try:
        ctype = calculation_type.strip().lower()

        if ctype == "kva_sizing":
            load_kw = float(p["connected_load_kw"])
            df = float(p.get("demand_factor", 0.80))
            pf = float(p.get("power_factor", 0.85))
            growth = float(p.get("growth_margin", 0.25))
            target_loading = float(p.get("target_loading_factor", 0.80))
            if pf <= 0 or pf > 1 or target_loading <= 0 or target_loading > 1:
                raise ValueError("power_factor and target_loading_factor must be in (0, 1].")

            demand_kw = load_kw * df
            demand_kva = demand_kw / pf
            future_kva = demand_kva * (1.0 + growth)
            design_kva = future_kva / target_loading
            recommended = next(
                (r for r in _STANDARD_IEC_KVA_RATINGS if r >= design_kva),
                math.ceil(design_kva / 1000) * 1000,
            )
            return json.dumps(
                {
                    "status": "ok",
                    "calculation_type": ctype,
                    "inputs": {
                        "connected_load_kw": load_kw,
                        "demand_factor": df,
                        "power_factor": pf,
                        "growth_margin": growth,
                        "target_loading_factor": target_loading,
                    },
                    "equations": [
                        "P_demand (kW) = P_connected * DF",
                        "S_demand (kVA) = P_demand / PF",
                        "S_future (kVA) = S_demand * (1 + growth_margin)",
                        "S_required (kVA) = S_future / target_loading_factor",
                    ],
                    "results": {
                        "demand_kw": round(demand_kw, 2),
                        "demand_kva": round(demand_kva, 2),
                        "future_kva": round(future_kva, 2),
                        "minimum_design_kva": round(design_kva, 2),
                        "recommended_standard_iec_kva": recommended,
                        "initial_loading_percent": round((demand_kva / recommended) * 100.0, 1),
                        "future_loading_percent": round((future_kva / recommended) * 100.0, 1),
                    },
                },
                ensure_ascii=False,
            )

        if ctype == "rated_currents":
            kva = float(p["kva"])
            v1_kv = float(p["primary_kv"])
            v2_v = float(p["secondary_v"])
            phases = int(p.get("phases", 3))
            v1_v = v1_kv * 1000.0
            factor = math.sqrt(3.0) if phases == 3 else 1.0
            return json.dumps(
                {
                    "status": "ok",
                    "calculation_type": ctype,
                    "equations": [
                        f"I_rated = S / ({'sqrt(3)' if phases == 3 else '1'} * V_line)",
                        "Turns Ratio a = V1 / V2",
                    ],
                    "results": {
                        "primary_current_a": round((kva * 1000.0) / (factor * v1_v), 2),
                        "secondary_current_a": round((kva * 1000.0) / (factor * v2_v), 2),
                        "line_voltage_ratio": round(v1_v / v2_v, 4),
                    },
                },
                ensure_ascii=False,
            )

        if ctype == "emf_equation":
            f = float(p.get("frequency_hz", 50.0))
            bm = float(p["flux_density_t"])
            ac = float(p["core_area_m2"])
            turns = int(p["turns"])
            phi_m = bm * ac
            volts_per_turn = 4.44 * f * phi_m
            return json.dumps(
                {
                    "status": "ok",
                    "calculation_type": ctype,
                    "equations": [
                        "Phi_m (Wb) = B_m (T) * A_c (m^2)",
                        "E_t (V/turn) = 4.44 * f * Phi_m",
                        "E (V) = 4.44 * f * N * Phi_m",
                    ],
                    "results": {
                        "max_flux_wb": round(phi_m, 6),
                        "volts_per_turn_v": round(volts_per_turn, 4),
                        "induced_emf_v": round(volts_per_turn * turns, 2),
                    },
                },
                ensure_ascii=False,
            )

        if ctype == "efficiency_and_losses":
            kva = float(p["kva"])
            pf = float(p.get("power_factor", 0.85))
            x = float(p.get("load_fraction", 1.0))
            p_core = float(p["core_loss_kw"])
            p_cu_fl = float(p["full_load_copper_loss_kw"])
            p_out = x * kva * pf
            p_cu = (x ** 2) * p_cu_fl
            p_loss = p_core + p_cu
            eff = (p_out / (p_out + p_loss)) * 100.0 if (p_out + p_loss) > 0 else 0.0
            x_max_eff = math.sqrt(p_core / p_cu_fl) if p_cu_fl > 0 else 0.0
            return json.dumps(
                {
                    "status": "ok",
                    "calculation_type": ctype,
                    "equations": [
                        "P_out = x * S * PF",
                        "P_loss = P_core + x^2 * P_cu_FL",
                        "eta (%) = [P_out / (P_out + P_loss)] * 100",
                        "x_opt = sqrt(P_core / P_cu_FL)",
                    ],
                    "results": {
                        "output_kw": round(p_out, 3),
                        "core_loss_kw": round(p_core, 3),
                        "copper_loss_at_load_kw": round(p_cu, 3),
                        "total_loss_kw": round(p_loss, 3),
                        "efficiency_percent": round(eff, 3),
                        "max_efficiency_load_fraction": round(x_max_eff, 3),
                    },
                },
                ensure_ascii=False,
            )

        if ctype == "short_circuit_current":
            kva = float(p["kva"])
            v = float(p["voltage_v"])
            z_pct = float(p["impedance_percent"])
            phases = int(p.get("phases", 3))
            if z_pct <= 0:
                raise ValueError("impedance_percent must be > 0.")
            factor = math.sqrt(3.0) if phases == 3 else 1.0
            i_rated = (kva * 1000.0) / (factor * v)
            i_sc = i_rated / (z_pct / 100.0)
            return json.dumps(
                {
                    "status": "ok",
                    "calculation_type": ctype,
                    "equations": [
                        f"I_rated = S / ({'sqrt(3)' if phases == 3 else '1'} * V)",
                        "I_sc_sym = I_rated / (Z% / 100)",
                    ],
                    "results": {
                        "rated_current_a": round(i_rated, 2),
                        "symmetrical_short_circuit_current_a": round(i_sc, 2),
                        "symmetrical_short_circuit_current_ka": round(i_sc / 1000.0, 3),
                    },
                },
                ensure_ascii=False,
            )

        return json.dumps(
            {
                "status": "error",
                "message": (
                    f"Unknown calculation_type '{calculation_type}'. "
                    "Use: kva_sizing, rated_currents, emf_equation, efficiency_and_losses, short_circuit_current."
                ),
            }
        )
    except Exception as exc:
        return json.dumps({"status": "error", "calculation_type": calculation_type, "message": str(exc)})


# ---------------------------------------------------------------------------
# Tool 7: Zoo MCP 3D Parametric Transformer CAD Generator
# ---------------------------------------------------------------------------
@mcp_server.tool()
def zoo_generate_transformer_cad(
    project_id: str = "preview",
    power_rating: str = "1000 kVA",
    voltage: str = "11/0.4 kV",
    transformer_type: str = "Distribution Transformer",
    cooling: str = "ONAN",
    phase: str = "3 Phase",
    custom_prompt: str = "",
) -> str:
    """
    Generate a real B-Rep 3D Transformer CAD model (`.glb`, `.step`, `.kcl`) via the
    official Zoo MCP Server (`zoo-mcp` -> `evaluate_kcl`) from Technical Brief parameters.

    Returns physical bounding-box dimensions (mm), volume (m^3), surface area (m^2),
    and file paths/URLs for the interactive 3D viewer and STEP export.
    """
    try:
        meta = generate_transformer_cad_via_zoo_mcp(
            project_id=project_id,
            power_rating=power_rating,
            voltage=voltage,
            transformer_type=transformer_type,
            cooling=cooling,
            phase=phase,
            custom_prompt=custom_prompt,
        )
        return json.dumps(
            {
                "status": "ok",
                "engine": meta["engine"],
                "design_params": meta["design_params"],
                "physical_properties": meta["physical_properties"],
                "files": meta["files"],
                "note": meta.get("note", ""),
            },
            ensure_ascii=False,
        )
    except Exception as exc:
        return json.dumps({"status": "error", "message": str(exc)}, ensure_ascii=False)


# ---------------------------------------------------------------------------
# MCP Resource: Live Knowledge Base Stats
# ---------------------------------------------------------------------------
@mcp_server.resource("voltspec://knowledge/stats")
def knowledge_base_stats_resource() -> str:
    """Live metadata & record counts for ChromaDB `fundamentals`."""
    return json.dumps(_get_vector_store().get_collection_stats(), ensure_ascii=False)


def main() -> None:
    """Run the VoltSpec Engineering MCP Server over standard stdio transport."""
    mcp_server.run(transport="stdio")


if __name__ == "__main__":
    main()
