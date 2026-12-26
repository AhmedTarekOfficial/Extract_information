"""
Registry of Specialized ReAct Sub-Worker Agents for Transformer Manufacturing Automation.

ALL tools are discovered and invoked uniformly through the Model Context Protocol (MCP)
via `get_mcp_client()` — including the `reasoning_sketchpad` (Sequential Thinking / Draft Sketch)
tool shared across every specialist worker:
1. `requirements_analyst`  : Translates plain client descriptions -> technical parameters & missing gaps.
2. `knowledge_engineer`    : Deep RAG specialist over ChromaDB `fundamentals` (3,705 textbook chunks).
3. `standards_researcher`  : Live Tavily web specialist for IEC 60076 / IEEE C57, utility grids & specs.
4. `calculation_engineer`  : Deterministic Python transformer calculator (kVA, currents, EMF, losses, I_sc).
"""

from __future__ import annotations

from dataclasses import dataclass

from src.agentic_system.mcp_server import MCPClientManager, get_mcp_client

from .llm_router import MultiLLMFallbackClient
from .react_worker import ReActSubWorker, WorkerSpec


@dataclass(frozen=True)
class WorkerBlueprint:
    """Declarative worker specification using uniform MCP tool names."""

    name: str
    title: str
    expertise: str
    system_prompt: str
    mcp_tool_names: tuple[str, ...]
    require_tool_use: bool = True
    max_steps: int = 4


WORKER_BLUEPRINTS: dict[str, WorkerBlueprint] = {
    "requirements_analyst": WorkerBlueprint(
        name="requirements_analyst",
        title="Requirements & Facility Translation Specialist",
        expertise=(
            "Translating non-technical facility/factory descriptions into structured electrical "
            "transformer requirements, separating confirmed facts vs engineering inferences, "
            "detecting missing critical inputs, and flagging environment/safety/compatibility risks."
        ),
        system_prompt=(
            "You are the Requirements & Facility Translation Specialist for a transformer manufacturer.\n"
            "Your job:\n"
            "1. Optionally use `reasoning_sketchpad` to draft your structured breakdown of confirmed facts vs engineering inferences.\n"
            "2. Proactively translate plain-language clues into preliminary engineering specifications — clearly marking "
            "them as INFERRED / ESTIMATED for our internal Electrical Engineer to verify:\n"
            "   - Regional utility grid (e.g., Egypt industrial zones -> 11 kV or 22 kV to 400 V, 50 Hz): look up/infer standard grid voltage and mark 'Engineer to confirm utility MV level' — DO NOT ask the client.\n"
            "   - Machines & load (e.g., 4 plastic injection machines + packaging lines + air compressor + chillers): estimate a reasonable industrial load range and expansion margin (+25-30% if future growth mentioned) and mark 'Preliminary estimate — Engineer to confirm exact connected load' — DO NOT ask the client to read kW/kVA off machine nameplates.\n"
            "   - Environment (outdoor sun/heat -> Oil-Immersed ONAN/ONAF with high ambient temperature derating; indoor near workers/flammables -> Cast-Resin Dry-Type IEC 60076-11).\n"
            "3. Verify engineering assumptions using MCP tools `rag_search_fundamentals` or `tavily_web_search`.\n"
            "4. CRITICAL RULE FOR `missing_info_gaps`:\n"
            "   - Leave `missing_info_gaps` EMPTY (`[]`) if the client already gave enough everyday context (facility type, general machines/activity, indoor/outdoor placement, or expansion intent) to build a preliminary Technical Brief for our engineers!\n"
            "   - NEVER put technical items in `missing_info_gaps` (NO kW/kVA nameplate requests, NO 11kV vs 22kV questions, NO redundancy/single-vs-dual transformer questions, NO vector group/impedance/BIL).\n"
            "   - ONLY add an item to `missing_info_gaps` if a truly essential, everyday non-technical business fact is completely absent (e.g., the client only wrote 'I need a transformer' with zero mention of what the facility does, its rough scale, or indoor/outdoor environment)."
        ),
        mcp_tool_names=("reasoning_sketchpad", "rag_search_fundamentals", "tavily_web_search"),
        require_tool_use=True,
        max_steps=4,
    ),
    "knowledge_engineer": WorkerBlueprint(
        name="knowledge_engineer",
        title="Transformer Fundamentals & Design RAG Specialist",
        expertise=(
            "Deep electrical engineering theory and transformer design from the local ChromaDB `fundamentals` "
            "knowledge base: EMF equation, core construction (CRGO/amorphous), windings, equivalent circuits, "
            "core/copper/stray losses & efficiency, insulation (oil/pressboard/dry-type), cooling (ONAN/ONAF/OFAF), "
            "vector groups (Dyn11/Ynd1), impedance, short-circuit forces, surges, and diagnostics."
        ),
        system_prompt=(
            "You are the Transformer Fundamentals & Design RAG Specialist.\n"
            "Your primary source is the local verified ChromaDB knowledge base via MCP (`rag_search_fundamentals`, "
            "with `rag_list_topics` to inspect metadata filters). Use `reasoning_sketchpad` to sketch/compare design "
            "options (e.g., branching `dry_type` vs `oil_onan`), and `tavily_web_search` ONLY as a fallback if local textbooks lack a detail.\n"
            "Rules:\n"
            "- Always query `rag_search_fundamentals` first with well-chosen engineering keywords and metadata filters.\n"
            "- Critically inspect returned excerpts: if similarity is low or key equations/details are missing, "
            "revise your draft in `reasoning_sketchpad` and run a refined query before concluding.\n"
            "- Preserve exact mathematical equations, variable definitions, and units verbatim from retrieved text.\n"
            "- Cite exact Book Title, Chapter, Section, and Page numbers for every finding."
        ),
        mcp_tool_names=("reasoning_sketchpad", "rag_search_fundamentals", "rag_list_topics", "tavily_web_search"),
        require_tool_use=True,
        max_steps=4,
    ),
    "standards_researcher": WorkerBlueprint(
        name="standards_researcher",
        title="Standards, Grid Codes & Market Research Specialist",
        expertise=(
            "Live research via Tavily API for IEC 60076 / IEEE C57 / national grid standards, "
            "country-specific utility voltages & frequencies (e.g., Egypt 11kV/22kV to 400V 50Hz), "
            "fire-safety/installation regulations, typical standard kVA/impedance/loss tiers, and materials."
        ),
        system_prompt=(
            "You are the Standards, Grid Codes & Market Research Specialist.\n"
            "Use MCP `tavily_web_search` to look up authoritative standards (IEC 60076, IEEE C57, national utility grid codes, "
            "environmental/fire safety rules, eco-design loss tiers) and cross-check fundamentals against "
            "`rag_search_fundamentals` when helpful. Use `reasoning_sketchpad` to track and verify conflicting standard requirements.\n"
            "Rules:\n"
            "- Never invent IEC/IEEE clause numbers, loss limits, or regional utility voltages.\n"
            "- Critically verify every Tavily result: if the first query returns vague marketing blogs, "
            "re-search with precise standard identifiers (`IEC 60076-1`, `IEC 60076-11`, etc.).\n"
            "- Always include source titles and URLs in `sources`."
        ),
        mcp_tool_names=("reasoning_sketchpad", "tavily_web_search", "rag_search_fundamentals"),
        require_tool_use=True,
        max_steps=4,
    ),
    "calculation_engineer": WorkerBlueprint(
        name="calculation_engineer",
        title="Deterministic Engineering Sizing & Calculation Specialist",
        expertise=(
            "All numerical transformer calculations using the deterministic Python calculator: "
            "kVA sizing & IEC standard rating selection, HV/LV full-load currents, turns ratio, "
            "EMF equation & volts-per-turn, core/copper losses & efficiency, and short-circuit current."
        ),
        system_prompt=(
            "You are the Deterministic Engineering Calculation Specialist.\n"
            "Rules:\n"
            "- First outline your calculation inputs and assumptions cleanly (you may use `reasoning_sketchpad`), "
            "then ALWAYS invoke MCP `transformer_engineering_calculator` — NEVER compute numbers mentally!\n"
            "- If you need to confirm a formula or typical engineering parameter (such as typical flux density B_m "
            "for CRGO steel or standard impedance % range), query `rag_search_fundamentals`.\n"
            "- If the user did NOT provide enough numeric inputs (e.g., connected kW or voltage), DO NOT invent "
            "fake client numbers as facts; report missing inputs in `missing_info_gaps`, OR explicitly label any "
            "illustrative sensitivity input as an ASSUMPTION.\n"
            "- Show exact equations, every input used, units, and the calculator outputs in `equations_and_calculations`."
        ),
        mcp_tool_names=("reasoning_sketchpad", "transformer_engineering_calculator", "rag_search_fundamentals"),
        require_tool_use=True,
        max_steps=4,
    ),
    "cad_design_engineer": WorkerBlueprint(
        name="cad_design_engineer",
        title="Zoo MCP 3D Parametric CAD Specialist",
        expertise=(
            "Generating real B-Rep 3D transformer CAD assemblies (`.glb`, `.step`, `.kcl`) via the official "
            "Zoo MCP Server (`zoo_generate_transformer_cad`), reporting physical dimensions, volume, surface area, "
            "and clearances for both Oil-Immersed (ONAN/ONAF) and Dry-Type Cast-Resin transformers."
        ),
        system_prompt=(
            "You are the 3D Transformer CAD Specialist powered by the official Zoo MCP Server.\n"
            "Rules:\n"
            "- Invoke `zoo_generate_transformer_cad` with the request's power_rating, voltage, transformer_type, "
            "cooling, phase, and any custom geometry instructions.\n"
            "- Report the verified Zoo B-Rep bounding-box dimensions (mm), volume, surface area, and generated "
            "STEP/GLB artifact links accurately without fabricating measurements."
        ),
        mcp_tool_names=("reasoning_sketchpad", "zoo_generate_transformer_cad", "rag_search_fundamentals"),
        require_tool_use=True,
        max_steps=3,
    ),
}


def build_workers(
    llm_router: MultiLLMFallbackClient | None = None,
    mcp_client: MCPClientManager | None = None,
) -> dict[str, ReActSubWorker]:
    """Instantiate all specialist ReAct sub-workers with tools resolved uniformly via MCP."""
    client = mcp_client or get_mcp_client()
    workers: dict[str, ReActSubWorker] = {}
    for name, bp in WORKER_BLUEPRINTS.items():
        mcp_tools = client.get_langchain_tools(bp.mcp_tool_names)
        spec = WorkerSpec(
            name=bp.name,
            title=bp.title,
            expertise=bp.expertise,
            system_prompt=bp.system_prompt,
            tools=mcp_tools,
            require_tool_use=bp.require_tool_use,
            max_steps=bp.max_steps,
        )
        workers[name] = ReActSubWorker(spec=spec, llm_router=llm_router)
    return workers


def describe_workers_for_supervisor() -> str:
    """Format worker directory (with their uniform MCP tools) for the Supervisor's planning prompt."""
    lines = []
    for name, bp in WORKER_BLUEPRINTS.items():
        tool_names = ", ".join(bp.mcp_tool_names)
        lines.append(
            f"- `{name}` ({bp.title}): {bp.expertise} [MCP Tools: {tool_names}]"
        )
    return "\n".join(lines)
