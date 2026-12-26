"""
Routes: authenticated workspace data — /workspace

All endpoints require a valid Bearer token (`get_current_user`) and enforce
ownership / role-based authorization:
  - `admin` and `manager` can view/manage all workspace projects.
  - `employee` can view/manage their own projects.
"""
from datetime import datetime, timezone
import json
import re
import sqlite3

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from src.agentic_system.mcp_server.zoo_cad import (
    generate_transformer_cad_via_zoo_mcp,
    load_saved_cad_metadata,
    resolve_cad_file,
)
from src.agentic_system.multi_agent import run_multi_agent
from src.agentic_system.multi_agent.llm_router import get_llm_router
from src.auth_deps import get_current_user
from src.database import get_connection

VALID_STATUSES = {"In Progress", "Under Review", "On Track", "On Hold", "Completed"}
VALID_REQ_STATUSES = {"Met", "Missing", "Issue"}
ELEVATED_ROLES = {"admin", "manager", "engineer"}


def _status_to_group(status_value: str) -> str:
    if status_value == "On Track":
        return "Completed"
    if status_value in {"In Progress", "Under Review", "On Hold", "Completed"}:
        return status_value
    return "In Progress"


def _relative_time(iso_str: str | None) -> str:
    if not iso_str:
        return "Just now"
    try:
        dt = datetime.strptime(iso_str[:19], "%Y-%m-%d %H:%M:%S").replace(
            tzinfo=timezone.utc
        )
    except ValueError:
        return iso_str
    delta = max(0, int((datetime.now(timezone.utc) - dt).total_seconds()))
    if delta < 60:
        return "Just now"
    if delta < 3600:
        return f"{delta // 60}m ago"
    if delta < 86400:
        return f"{delta // 3600}h ago"
    return f"{delta // 86400}d ago"


def _can_access_project(user: dict, owner_user_id: int) -> bool:
    return user["role"] in ELEVATED_ROLES or owner_user_id == user["id"]


def _serialize_project(
    row: sqlite3.Row,
    documents: list[dict] | None = None,
    requirements: list[dict] | None = None,
) -> dict:
    try:
        tags = json.loads(row["tags_json"] or "[]")
    except json.JSONDecodeError:
        tags = []

    return {
        "id": row["id"],
        "projectNumber": row["project_number"],
        "name": row["name"],
        "technicalScope": row["technical_scope"],
        "client": row["client"],
        "standard": row["standard"],
        "transformerType": row["transformer_type"],
        "voltage": row["voltage"],
        "phase": row["phase"],
        "cooling": row["cooling"],
        "specifications": {
            "type": row["transformer_type"],
            "voltage": row["voltage"],
            "phase": row["phase"],
            "cooling": row["cooling"],
        },
        "powerRating": row["power_rating"],
        "stage": row["current_stage"],
        "progress": row["progress"],
        "validationPercentage": row["validation_percentage"],
        "bomDesignCost": {"currency": "EGP", "amount": float(row["estimated_cost_egp"])},
        "estimatedCost": {"currency": "EGP", "amount": float(row["estimated_cost_egp"])},
        "copperImpact": row["copper_impact"],
        "bomItems": row["bom_items"],
        "bomAutoMatch": row["bom_auto_match"],
        "supplierReviewCount": row["supplier_review_count"],
        "designValidated": bool(row["design_validated"]),
        "status": row["status"],
        "statusGroup": row["status_group"],
        "tags": tags,
        "description": row["description"],
        "ownerUserId": row["owner_user_id"],
        "createdAt": row["created_at"],
        "createdAgo": _relative_time(row["created_at"]),
        "updatedAt": row["updated_at"],
        "documents": documents if documents is not None else [],
        "requirements": requirements if requirements is not None else [],
    }


def _load_project_children(
    conn: sqlite3.Connection, project_id: str
) -> tuple[list[dict], list[dict]]:
    doc_rows = conn.execute(
        """
        SELECT id, name, file_type, file_size, status, detail, progress, created_at
          FROM project_documents
         WHERE project_id = ?
         ORDER BY id DESC
        """,
        (project_id,),
    ).fetchall()
    documents = [
        {
            "id": str(d["id"]),
            "name": d["name"],
            "type": d["file_type"],
            "size": d["file_size"],
            "status": d["status"],
            "detail": d["detail"] or f"Uploaded {_relative_time(d['created_at'])}",
            "progress": d["progress"],
            "createdAt": d["created_at"],
        }
        for d in doc_rows
    ]

    req_rows = conn.execute(
        """
        SELECT id, req_code, requirement, customer_value, design_value,
               source_page, status, comments_json, updated_at
          FROM project_requirements
         WHERE project_id = ?
         ORDER BY id ASC
        """,
        (project_id,),
    ).fetchall()
    requirements = []
    for r in req_rows:
        try:
            comments = json.loads(r["comments_json"] or "[]")
        except json.JSONDecodeError:
            comments = []
        requirements.append(
            {
                "dbId": r["id"],
                "id": r["req_code"],
                "requirement": r["requirement"],
                "customerValue": r["customer_value"],
                "designValue": r["design_value"],
                "sourcePage": r["source_page"],
                "status": r["status"],
                "comments": comments,
                "updatedAt": r["updated_at"],
            }
        )
    return documents, requirements


def _recalculate_validation(conn: sqlite3.Connection, project_id: str) -> int:
    rows = conn.execute(
        "SELECT status FROM project_requirements WHERE project_id = ?",
        (project_id,),
    ).fetchall()
    if not rows:
        pct = 0
    else:
        met = sum(1 for r in rows if r["status"] == "Met")
        pct = round((met / len(rows)) * 100)
    conn.execute(
        """
        UPDATE projects
           SET validation_percentage = ?,
               design_validated = ?,
               updated_at = datetime('now')
         WHERE id = ?
        """,
        (pct, 1 if pct >= 90 else 0, project_id),
    )
    return pct


def _next_project_id(conn: sqlite3.Connection) -> str:
    year = datetime.now(timezone.utc).year
    prefix = f"TR-{year}-"
    rows = conn.execute(
        "SELECT id FROM projects WHERE id LIKE ?", (f"{prefix}%",)
    ).fetchall()
    max_num = 0
    for row in rows:
        tail = row["id"].removeprefix(prefix)
        if tail.isdigit():
            max_num = max(max_num, int(tail))
    return f"{prefix}{max_num + 1:03d}"


# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------
class ProjectCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    client: str = Field(min_length=2, max_length=140)
    technical_scope: str = Field(min_length=2, max_length=200)
    transformer_type: str = Field(default="Power Transformer", max_length=100)
    standard: str = Field(default="IEC 60076", max_length=60)
    voltage: str = Field(default="66/11 kV", max_length=60)
    phase: str = Field(default="3 Phase", max_length=40)
    cooling: str = Field(default="ONAN/ONAF", max_length=60)
    power_rating: str = Field(default="15 MVA", max_length=60)
    estimated_cost_egp: float = Field(default=0, ge=0)
    current_stage: str = Field(default="Engineering", max_length=60)
    status: str = Field(default="In Progress")
    description: str = Field(default="", max_length=6000)


class ProjectUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    client: str | None = Field(default=None, min_length=2, max_length=140)
    technical_scope: str | None = Field(default=None, min_length=2, max_length=200)
    transformer_type: str | None = Field(default=None, max_length=100)
    standard: str | None = Field(default=None, max_length=60)
    voltage: str | None = Field(default=None, max_length=60)
    phase: str | None = Field(default=None, max_length=40)
    cooling: str | None = Field(default=None, max_length=60)
    power_rating: str | None = Field(default=None, max_length=60)
    current_stage: str | None = Field(default=None, max_length=60)
    progress: int | None = Field(default=None, ge=0, le=100)
    status: str | None = None
    tags: list[str] | None = None
    estimated_cost_egp: float | None = Field(default=None, ge=0)
    description: str | None = Field(default=None, max_length=6000)


class RequirementCreateIn(BaseModel):
    requirement: str = Field(min_length=2, max_length=200)
    customer_value: str = Field(min_length=1, max_length=200)
    design_value: str = Field(default="Not defined in design", max_length=200)
    source_page: int = Field(default=1, ge=1)
    status: str = Field(default="Missing")


class RequirementUpdateIn(BaseModel):
    status: str | None = None
    design_value: str | None = Field(default=None, max_length=200)
    comment: str | None = Field(default=None, min_length=1, max_length=1000)


class AiAskIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    project_id: str | None = None


class CadGenerateIn(BaseModel):
    custom_prompt: str = Field(default="", max_length=1500)
    custom_kcl: str = Field(default="", max_length=20000)


class EngineerBriefChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=6000)
    session_id: str | None = Field(default=None, max_length=120)


class ClientRequestChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=6000)
    session_id: str | None = Field(default=None, max_length=120)


class ProjectTechnicalBriefSync(BaseModel):
    should_sync: bool = Field(
        default=True,
        description="True when enough facility/project info exists to populate or enrich the Engineer's Technical Brief.",
    )
    project_title: str | None = Field(
        default=None,
        description="Clean concise engineering project title (e.g. 'Juice & Water Bottling Plant Transformer — Sadat City').",
    )
    technical_scope: str | None = Field(
        default=None,
        description="Concise 1-line engineering scope summarizing rating, voltage, type, and location.",
    )
    power_rating: str | None = Field(
        default=None,
        description="Preliminary or confirmed transformer rating (e.g. '1600 kVA (Est.)' or '1250 kVA'). Never leave as 'Pending Sizing' if estimable.",
    )
    voltage: str | None = Field(
        default=None,
        description="Primary/secondary voltage ratio (e.g. '22/0.4 kV (or 11/0.4 kV)'). Never leave as 'Pending Assessment' if region/grid is known.",
    )
    phase: str | None = Field(default=None, description="e.g. '3 Phase, 50 Hz'")
    transformer_type: str | None = Field(
        default=None,
        description="e.g. 'Oil-Immersed Distribution Transformer' or 'Cast-Resin Dry-Type Transformer'",
    )
    cooling: str | None = Field(
        default=None,
        description="e.g. 'ONAN/ONAF (High-Ambient)' or 'AN/AF'",
    )
    standard: str | None = Field(
        default=None,
        description="e.g. 'IEC 60076-1 / IEC 60076-2' or 'IEC 60076-11'",
    )
    technical_brief_markdown: str | None = Field(
        default=None,
        description="Complete, BI-reviewed, Engineer-ready Markdown Technical Brief with sections.",
    )


def _sync_client_multi_agent_to_project(
    project: dict,
    client_message: str,
    agent_res: dict,
) -> ProjectTechnicalBriefSync:
    """
    BI Supervisor Quality Gate & Technical Brief Consolidator:
    Reviews all ReAct Sub-Worker reports + Supervisor technical_brief and produces
    a complete, Engineer-ready Technical Brief + structured SQLite spec columns
    (eliminating 'Pending Sizing / Pending Assessment' placeholders whenever
    engineering inference & sub-worker research can determine preliminary values).
    """
    tb = agent_res.get("technical_brief") or {}
    worker_reports = agent_res.get("worker_reports") or []

    # Compact worker findings so prompt stays tight and fast
    compact_reports = []
    for wr in worker_reports[:4]:
        compact_reports.append(
            {
                "worker": wr.get("worker_name"),
                "summary": str(wr.get("summary", ""))[:700],
                "facts": (wr.get("key_facts") or [])[:6],
                "calculations": (wr.get("equations_and_calculations") or [])[:5],
                "gaps": (wr.get("missing_info_gaps") or [])[:4],
                "sources": (wr.get("sources") or [])[:4],
            }
        )

    system_prompt = (
        "You are the Senior BI Review & Technical Brief Quality Gate for Elsewedy Electric.\n"
        "Your job is to inspect the client's facility description AND the ReAct Sub-Worker research "
        "reports (RAG textbooks + Tavily grid/standards search + deterministic calculator), verify "
        "completeness, and output a COMPLETE, structured Engineer-Ready Technical Brief.\n\n"
        "STRICT COMPLETENESS RULES:\n"
        "1. NEVER leave `power_rating`, `voltage`, `transformer_type`, or `cooling` as 'Pending Sizing' / "
        "'Pending Assessment' / 'Pending Analysis' if the client described a real facility/factory!\n"
        "   - Estimate a realistic standard IEC kVA rating (e.g., 500, 630, 800, 1000, 1250, 1600, 2000, 2500 kVA) "
        "     based on the described production lines/machines + expansion margin, and label it `(Est.)` when estimated.\n"
        "   - Use the verified regional utility voltage (e.g., Egypt industrial zones like Sadat City / 10th of Ramadan / 6th of October: "
        "     `22/0.4 kV (verify 11 vs 22 kV)` at `3 Phase, 50 Hz`).\n"
        "   - Select concrete `transformer_type` (Oil-Immersed for outdoor/industrial yards vs Cast-Resin Dry-Type for indoor fire-sensitive sites) "
        "     and `cooling` (e.g., `ONAN/ONAF (50°C Ambient)` for hot outdoor Egyptian sites, or `AN/AF` for dry-type).\n"
        "2. Do NOT invent commercial prices or fake manufacturer part numbers.\n"
        "3. Write `technical_brief_markdown` as a clean, thorough, well-organized Markdown document for the Electrical Engineer "
        "   using EXACTLY these `###` headings (NO ASCII `====` banners):\n"
        "   - `### 1. Client Requirement Overview` (facility type, location, equipment/lines, duty cycle, expansion plans, original client intent)\n"
        "   - `### 2. Recommended Preliminary Specifications` (Rated Power + basis, Voltage Ratio, Frequency & Phases, Architecture, Cooling & Ambient Derating, Vector Group e.g. Dyn11, Governing IEC Standards)\n"
        "   - `### 3. Sub-Worker Research, Sizing Basis & Calculations` (load breakdown assumptions, expansion margin, estimated HV/LV rated currents, typical %Z, RAG/Tavily references)\n"
        "   - `### 4. Site Risks, Thermal & Compatibility Flags` (summer ambient derating, outdoor sun/dust IP protection, motor starting inrush, expansion headroom)\n"
        "   - `### 5. Engineer Verification Checklist (Before Approval)` (specific items for the licensed electrical engineer to confirm prior to clicking Approve Brief)\n"
        "4. Return ONLY valid JSON matching this EXACT key structure (ALL keys required, never omit top-level spec keys):\n"
        "{\n"
        '  "should_sync": true,\n'
        '  "project_title": "Concise English engineering title (e.g. Juice & Bottling Plant Transformer — Sadat City)",\n'
        '  "technical_scope": "1-line scope e.g. 1250 kVA, 22/0.4 kV Oil-Immersed ONAN/ONAF Transformer — Sadat City",\n'
        '  "power_rating": "1250 kVA (Est.)",\n'
        '  "voltage": "22/0.4 kV",\n'
        '  "phase": "3 Phase, 50 Hz",\n'
        '  "transformer_type": "Oil-Immersed Distribution Transformer",\n'
        '  "cooling": "ONAN/ONAF (50°C Ambient)",\n'
        '  "standard": "IEC 60076 / EEHC",\n'
        '  "technical_brief_markdown": "### 1. Client Requirement Overview\\n..."\n'
        "}"
    )

    user_payload = (
        f"Project ID: {project.get('projectNumber')}\n"
        f"Client: {project.get('client')}\n"
        f"Current Title: {project.get('name')}\n"
        f"Current Stored Description:\n{project.get('description') or project.get('technicalScope')}\n\n"
        f"Latest Client Message:\n{client_message}\n\n"
        f"Supervisor Technical Brief JSON:\n{json.dumps(tb, ensure_ascii=False, indent=2)[:2400]}\n\n"
        f"Verified ReAct Sub-Worker Reports:\n{json.dumps(compact_reports, ensure_ascii=False, indent=2)[:2800]}"
    )

    try:
        router = get_llm_router()
        result, _ = router.invoke_json(
            [SystemMessage(content=system_prompt), HumanMessage(content=user_payload)],
            ProjectTechnicalBriefSync,
        )
        return _backfill_sync_fields_from_markdown(result)
    except Exception:
        return ProjectTechnicalBriefSync(should_sync=False)


def _backfill_sync_fields_from_markdown(sync: ProjectTechnicalBriefSync) -> ProjectTechnicalBriefSync:
    """Deterministic fallback: extract top-level spec fields from technical_brief_markdown if any were omitted."""
    md = (sync.technical_brief_markdown or "").strip()
    if not md:
        return sync

    def _clean_val(raw: str, max_len: int = 56) -> str:
        val = re.sub(r"\*+", "", raw).strip()
        val = re.split(r"\s+[-–—]\s+|\s*\(Note:|\s+to\s+ensure|\s+for\s+", val, maxsplit=1)[0].strip(" .;,")
        return val[:max_len].strip()

    if not sync.power_rating or "pending" in sync.power_rating.lower():
        m = re.search(r"Rated\s+Power[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        if m:
            sync.power_rating = _clean_val(m.group(1), 40)
        else:
            m2 = re.search(r"(\d[\d,]*(?:\.\d+)?\s*(?:kVA|MVA))", md, re.IGNORECASE)
            if m2:
                sync.power_rating = f"{m2.group(1)} (Est.)"

    if not sync.voltage or "pending" in sync.voltage.lower():
        m = re.search(r"Voltage\s*(?:Ratio)?[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        if m:
            sync.voltage = _clean_val(m.group(1), 45)
        else:
            m2 = re.search(r"(\d+(?:\.\d+)?\s*/\s*\d+(?:\.\d+)?\s*kV)", md, re.IGNORECASE)
            if m2:
                sync.voltage = m2.group(1)

    if not sync.transformer_type or "pending" in sync.transformer_type.lower():
        m = re.search(r"(?:Transformer\s+(?:Type|Architecture)|Architecture)[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        if m:
            sync.transformer_type = _clean_val(m.group(1), 70)
        elif re.search(r"dry[- ]type|cast[- ]resin", md, re.IGNORECASE):
            sync.transformer_type = "Cast-Resin Dry-Type Transformer"
        elif re.search(r"oil[- ]immersed", md, re.IGNORECASE):
            sync.transformer_type = "Oil-Immersed Transformer"

    if not sync.cooling or "pending" in sync.cooling.lower():
        m = re.search(r"Cooling(?:\s+Class)?[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        if m:
            sync.cooling = _clean_val(m.group(1), 45)

    if not sync.phase:
        m = re.search(r"(?:Frequency\s*&\s*Phases|Phases?)[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        if m:
            sync.phase = _clean_val(m.group(1), 35)

    if not sync.standard:
        m = re.search(r"(?:Governing\s+)?Standards?[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        if m:
            sync.standard = _clean_val(m.group(1), 45)

    if not sync.project_title:
        m_fac = re.search(r"Facility\s+Type[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        m_loc = re.search(r"Location[:\s\*]+([^\n]+)", md, re.IGNORECASE)
        if m_fac:
            fac = _clean_val(m_fac.group(1), 70)
            loc = _clean_val(m_loc.group(1), 40) if m_loc else ""
            sync.project_title = f"{fac} — {loc}" if loc else fac

    return sync


class BriefAutoUpdateResult(BaseModel):
    should_update: bool = Field(
        default=False,
        description="True if the engineer asked to edit, revise, recalculate, rewrite, or add details to the Technical Brief or transformer specs.",
    )
    change_summary: str = Field(
        default="",
        description="Short one-line summary of the updates applied to the Technical Brief.",
    )
    power_rating: str | None = Field(default=None)
    voltage: str | None = Field(default=None)
    phase: str | None = Field(default=None)
    transformer_type: str | None = Field(default=None)
    cooling: str | None = Field(default=None)
    standard: str | None = Field(default=None)
    updated_brief_markdown: str | None = Field(
        default=None,
        description="Complete, cleanly organized Markdown Technical Brief incorporating all revisions.",
    )


def _auto_update_brief_from_chat(
    project: dict,
    bom: dict,
    engineer_message: str,
    agent_reply: str,
) -> BriefAutoUpdateResult:
    """
    Evaluate whether the engineer's chat turn requested or resulted in a Technical Brief
    modification, and if so synthesize the clean, updated Markdown Technical Brief and
    structured spec fields automatically (engineers never edit the brief manually).
    """
    current_brief = (project.get("description") or "").strip() or (
        project.get("technicalScope") or ""
    )
    system_prompt = (
        "You are an Electrical Transformer Technical Brief Synchronizer for Elsewedy Electric.\n"
        "The Engineer CANNOT edit the Technical Brief manually — ALL changes happen automatically "
        "through the AI Agent conversation.\n\n"
        "Analyze the Engineer's message and the AI Agent's reply:\n"
        "- Set `should_update = true` whenever the Engineer requested ANY modification, change, "
        "addition, removal, parameter adjustment, recalculation to incorporate, or rewriting/generation "
        "of the Technical Brief (in Arabic or English).\n"
        "- Set `should_update = false` ONLY if the Engineer asked a purely general/informational question "
        "without asking to alter, update, or generate the brief.\n\n"
        "When `should_update = true`:\n"
        "1. Return any changed structured fields (`power_rating`, `voltage`, `phase`, `transformer_type`, "
        "`cooling`, `standard`) as clean concise engineering strings (or null if unchanged).\n"
        "2. Return `updated_brief_markdown`: a well-organized, visually clear Markdown Technical Brief "
        "using clean `###` section headings and bullet points (NO ASCII `====` divider lines, NO raw code fences).\n"
        "   Include these clear sections:\n"
        "   - `### Client Requirement Overview`\n"
        "   - `### Key Engineering Specifications`\n"
        "   - `### Active Part, Cooling & Protection Basis`\n"
        "   - `### Engineering Review & Revisions`\n"
        "   Preserve all existing valid details while applying the requested modification accurately.\n"
        "3. Return ONLY valid JSON matching the schema."
    )
    user_payload = (
        f"Project: {project.get('projectNumber')} — {project.get('name')}\n"
        f"Client: {project.get('client')}\n"
        f"Current Specs:\n"
        f"- power_rating: {project.get('powerRating')}\n"
        f"- voltage: {project.get('voltage')}\n"
        f"- phase: {project.get('phase')}\n"
        f"- transformer_type: {project.get('transformerType')}\n"
        f"- cooling: {project.get('cooling')}\n"
        f"- standard: {project.get('standard')}\n"
        f"BOM Summary: core={bom.get('summary', {}).get('core_mass_kg')} kg, "
        f"copper={bom.get('summary', {}).get('copper_mass_kg')} kg, "
        f"insulation={bom.get('summary', {}).get('insulation_type')}\n\n"
        f"Current Technical Brief:\n{current_brief}\n\n"
        f"Engineer Message:\n{engineer_message}\n\n"
        f"AI Agent Reply:\n{agent_reply}"
    )
    try:
        router = get_llm_router()
        result, _ = router.invoke_json(
            [SystemMessage(content=system_prompt), HumanMessage(content=user_payload)],
            BriefAutoUpdateResult,
        )
        return result
    except Exception:
        return BriefAutoUpdateResult(should_update=False)


def _parse_rating_kva(power_rating: str, technical_scope: str) -> float:
    """Extract numeric kVA rating from strings like '15 MVA', '1,250 kVA', etc."""
    combined = f"{power_rating or ''} {technical_scope or ''}".replace(",", "")
    m_mva = re.search(r"(\d+(?:\.\d+)?)\s*mva", combined, re.IGNORECASE)
    if m_mva:
        return float(m_mva.group(1)) * 1000.0
    m_kva = re.search(r"(\d+(?:\.\d+)?)\s*kva", combined, re.IGNORECASE)
    if m_kva:
        return float(m_kva.group(1))
    m_kw = re.search(r"(\d+(?:\.\d+)?)\s*kw", combined, re.IGNORECASE)
    if m_kw:
        return round(float(m_kw.group(1)) / 0.85, 1)
    return 1000.0


def _build_engineering_bom(project: dict) -> dict:
    """
    Deterministically derive expected transformer Bill of Materials (BOM)
    from a request's live database specs (rating, voltage, type, cooling, standard).
    """
    rating_kva = _parse_rating_kva(project.get("powerRating", ""), project.get("technicalScope", ""))
    is_dry = "dry" in f"{project.get('transformerType', '')} {project.get('cooling', '')}".lower()
    is_single_phase = "1" in str(project.get("phase", "")) and "3" not in str(project.get("phase", ""))
    voltage = project.get("voltage") or "11/0.4 kV"
    standard = project.get("standard") or "IEC 60076"
    cooling = project.get("cooling") or ("AN/AF" if is_dry else "ONAN")
    rating_is_pending = "pending" in str(project.get("powerRating", "")).lower()

    scale = (max(rating_kva, 50.0) / 1000.0) ** 0.75
    core_mass_kg = round(1150 * scale)
    hv_copper_kg = round(310 * scale)
    lv_copper_kg = round(290 * scale)
    insulation_kg = round((160 if is_dry else 145) * scale)
    cooling_medium_qty = round((480 if is_dry else 820) * scale)
    tank_or_enclosure_kg = round((420 if is_dry else 980) * scale)
    bushing_hv_qty = 2 if is_single_phase else 3
    bushing_lv_qty = 2 if is_single_phase else 4
    is_hv_oltc = rating_kva >= 5000

    items = [
        {
            "code": "BOM-01",
            "component": "Magnetic Core Laminations",
            "category": "Active Part",
            "specification": "CRGO Silicon Steel (0.27 mm, M4 / 27M3, step-lap 45° mitred joints)",
            "quantity": core_mass_kg,
            "unit": "kg",
            "standard": f"{standard} / IEC 60404-8-7",
            "status": "Pending Sizing" if rating_is_pending else "Estimated",
        },
        {
            "code": "BOM-02",
            "component": "HV Winding Conductor",
            "category": "Active Part",
            "specification": (
                "Enamelled Electrolytic Copper Wire / Glass-Fiber Insulated"
                if is_dry
                else "Paper-Insulated Electrolytic Copper Conductor (CTC / Rectangular)"
            ),
            "quantity": hv_copper_kg,
            "unit": "kg",
            "standard": "IEC 60317 / Cu-ETP 99.95%",
            "status": "Pending Sizing" if rating_is_pending else "Estimated",
        },
        {
            "code": "BOM-03",
            "component": "LV Winding Conductor",
            "category": "Active Part",
            "specification": "Electrolytic Copper Foil / Strip Winding (Class H/F Thermal Rating)",
            "quantity": lv_copper_kg,
            "unit": "kg",
            "standard": "IEC 60317 / Cu-ETP",
            "status": "Pending Sizing" if rating_is_pending else "Estimated",
        },
        {
            "code": "BOM-04",
            "component": "Solid Insulation System",
            "category": "Insulation",
            "specification": (
                "Nomex Aramid Paper & Fiberglass Spacers (Class F/H, 155–180°C)"
                if is_dry
                else "High-Density Pre-Compressed Pressboard, Kraft Paper & Oil Ducts"
            ),
            "quantity": insulation_kg,
            "unit": "kg",
            "standard": "IEC 60641 / IEC 60085",
            "status": "Estimated",
        },
        {
            "code": "BOM-05",
            "component": "Cast Epoxy Resin Encapsulation" if is_dry else "Dielectric Insulating Mineral Oil",
            "category": "Insulation",
            "specification": (
                "Vacuum-Cast Quartz-Filled Epoxy Resin (Self-Extinguishing F1/E2/C2)"
                if is_dry
                else "Uninhibited Mineral Transformer Oil (High Breakdown >60 kV)"
            ),
            "quantity": cooling_medium_qty,
            "unit": "kg" if is_dry else "L",
            "standard": "IEC 60076-11" if is_dry else "IEC 60296",
            "status": "Estimated",
        },
        {
            "code": "BOM-06",
            "component": "HV Terminal Bushings",
            "category": "Accessories",
            "specification": f"Porcelain / Epoxy Insulator Bushings rated for {voltage}",
            "quantity": bushing_hv_qty,
            "unit": "pcs",
            "standard": "IEC 60137 / EN 50180",
            "status": "Verify Voltage" if "pending" in voltage.lower() else "Matched",
        },
        {
            "code": "BOM-07",
            "component": "LV Terminal Bushings / Busbars",
            "category": "Accessories",
            "specification": "Tin-Plated Copper LV Terminals with Neutral Connection",
            "quantity": bushing_lv_qty,
            "unit": "pcs",
            "standard": "EN 50386 / IEC 60137",
            "status": "Matched",
        },
        {
            "code": "BOM-08",
            "component": "Protective IP Enclosure & Cooling Fans" if is_dry else f"Corrugated Tank & {cooling} Radiators",
            "category": "Mechanical",
            "specification": (
                "Powder-Coated Sheet Steel Enclosure (IP23/IP31) with Forced Air Fans"
                if is_dry
                else f"Mild Steel Vacuum-Tested Tank, Conservator & {cooling} Cooling Fins"
            ),
            "quantity": tank_or_enclosure_kg,
            "unit": "kg",
            "standard": "ISO 12944 C4 / IEC 60529",
            "status": "Estimated",
        },
        {
            "code": "BOM-09",
            "component": "On-Load Tap Changer (OLTC)" if is_hv_oltc else "Off-Circuit Tap Changer (DETC)",
            "category": "Accessories",
            "specification": (
                "Motor-Driven Vacuum OLTC (±10% in 17 steps)"
                if is_hv_oltc
                else "5-Position Off-Circuit Tap Switch (±2 × 2.5%)"
            ),
            "quantity": 1,
            "unit": "set",
            "standard": "IEC 60214-1",
            "status": "Review Required" if rating_is_pending else "Matched",
        },
        {
            "code": "BOM-10",
            "component": "Thermal & Protection Instrumentation",
            "category": "Accessories",
            "specification": (
                "PT100 Winding Temperature Sensors + Digital Trip/Alarm Relay"
                if is_dry
                else "Buchholz Relay, Oil/Winding Temp Indicators (OTI/WTI), PRV & Breather"
            ),
            "quantity": 1,
            "unit": "kit",
            "standard": f"{standard} Protection Suite",
            "status": "Matched",
        },
    ]

    return {
        "project_id": project["id"],
        "basis_kva": rating_kva,
        "basis_note": (
            "Preliminary baseline (1,000 kVA reference) — finalize kVA in Technical Brief to lock exact quantities."
            if rating_is_pending
            else f"Derived from {project.get('powerRating')} · {voltage} · {project.get('transformerType')} ({cooling})"
        ),
        "summary": {
            "total_items": len(items),
            "active_part_mass_kg": core_mass_kg + hv_copper_kg + lv_copper_kg,
            "core_mass_kg": core_mass_kg,
            "copper_mass_kg": hv_copper_kg + lv_copper_kg,
            "insulation_type": "Dry-Type Cast Resin" if is_dry else "Mineral Oil-Immersed",
            "estimated_cost_egp": project.get("estimatedCost", {}).get("amount", 0),
        },
        "items": items,
    }


# ---------------------------------------------------------------------------
# Router
# ---------------------------------------------------------------------------
class WorkspaceRoutes:
    router = APIRouter(prefix="/workspace", tags=["Workspace"])

    @router.get("/overview", summary="Live dashboard overview computed from SQLite")
    async def get_overview(current_user: dict = Depends(get_current_user)):
        with get_connection() as conn:
            if current_user["role"] in ELEVATED_ROLES:
                proj_rows = conn.execute(
                    "SELECT * FROM projects ORDER BY updated_at DESC, created_at DESC"
                ).fetchall()
                act_rows = conn.execute(
                    "SELECT * FROM project_activities ORDER BY id DESC LIMIT 12"
                ).fetchall()
            else:
                proj_rows = conn.execute(
                    """
                    SELECT * FROM projects
                     WHERE owner_user_id = ?
                     ORDER BY updated_at DESC, created_at DESC
                    """,
                    (current_user["id"],),
                ).fetchall()
                act_rows = conn.execute(
                    """
                    SELECT * FROM project_activities
                     WHERE user_id = ?
                     ORDER BY id DESC LIMIT 12
                    """,
                    (current_user["id"],),
                ).fetchall()

            total = len(proj_rows)
            in_progress = sum(1 for r in proj_rows if r["status_group"] == "In Progress")
            under_review = sum(1 for r in proj_rows if r["status_group"] == "Under Review")
            completed = sum(1 for r in proj_rows if r["status_group"] == "Completed")
            on_hold = sum(1 for r in proj_rows if r["status_group"] == "On Hold")
            total_cost_egp = sum(float(r["estimated_cost_egp"] or 0) for r in proj_rows)

            def pct(count: int) -> str:
                return f"{round((count / total) * 100)}%" if total > 0 else "0%"

            status_breakdown = [
                {"label": "In Progress", "count": in_progress, "capacity": pct(in_progress), "color": "#60a5fa"},
                {"label": "Completed", "count": completed, "capacity": pct(completed), "color": "#4ade80"},
                {"label": "Under Review", "count": under_review, "capacity": pct(under_review), "color": "#eab308"},
                {"label": "On Hold", "count": on_hold, "capacity": pct(on_hold), "color": "#9ca3af"},
            ]

            recent_projects = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "customer": r["client"],
                    "type": r["transformer_type"],
                    "stage": r["current_stage"],
                    "progress": r["progress"],
                    "status": r["status"],
                }
                for r in proj_rows[:6]
            ]

            activities = [
                {
                    "id": a["id"],
                    "projectId": a["project_id"],
                    "title": a["title"],
                    "description": a["description"],
                    "time": _relative_time(a["created_at"]),
                    "color": a["color"],
                }
                for a in act_rows[:6]
            ]

            notifications = [
                {
                    "title": a["title"],
                    "detail": a["project_id"] or a["description"],
                    "time": _relative_time(a["created_at"]),
                }
                for a in act_rows[:5]
            ]

        return {
            "stats": {
                "total": total,
                "inProgress": in_progress,
                "pendingReviews": under_review,
                "completed": completed,
                "onHold": on_hold,
                "estimatedCostEgp": total_cost_egp,
            },
            "projectStatus": status_breakdown,
            "recentActivities": activities,
            "recentProjects": recent_projects,
            "notifications": notifications,
        }

    @router.get("/projects", summary="List projects accessible to the authenticated user")
    async def list_projects(
        search: str | None = Query(default=None),
        status: str | None = Query(default=None),
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            if current_user["role"] in ELEVATED_ROLES:
                rows = conn.execute(
                    "SELECT * FROM projects ORDER BY created_at DESC, id DESC"
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM projects
                     WHERE owner_user_id = ?
                     ORDER BY created_at DESC, id DESC
                    """,
                    (current_user["id"],),
                ).fetchall()

            results = []
            for row in rows:
                docs, reqs = _load_project_children(conn, row["id"])
                item = _serialize_project(row, documents=docs, requirements=reqs)
                if status and status != "All" and item["statusGroup"] != status and item["status"] != status:
                    continue
                if search:
                    haystack = " ".join(
                        [
                            item["projectNumber"],
                            item["name"],
                            item["technicalScope"],
                            item["client"],
                            item["standard"],
                            item["status"],
                        ]
                    ).lower()
                    if search.strip().lower() not in haystack:
                        continue
                results.append(item)

        return {"projects": results}

    @router.post("/projects", status_code=201, summary="Create a new project in SQLite")
    async def create_project(
        payload: ProjectCreateIn,
        current_user: dict = Depends(get_current_user),
    ):
        status_val = payload.status if payload.status in VALID_STATUSES else "In Progress"
        status_group = _status_to_group(status_val)

        with get_connection() as conn:
            project_id = _next_project_id(conn)
            conn.execute(
                """
                INSERT INTO projects (
                    id, project_number, name, technical_scope, client, standard,
                    transformer_type, voltage, phase, cooling, power_rating,
                    current_stage, progress, validation_percentage, estimated_cost_egp,
                    status, status_group, tags_json, description, owner_user_id
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, '[]', ?, ?)
                """,
                (
                    project_id,
                    project_id,
                    payload.name.strip(),
                    payload.technical_scope.strip(),
                    payload.client.strip(),
                    payload.standard.strip(),
                    payload.transformer_type.strip(),
                    payload.voltage.strip(),
                    payload.phase.strip(),
                    payload.cooling.strip(),
                    payload.power_rating.strip(),
                    payload.current_stage.strip(),
                    payload.estimated_cost_egp,
                    status_val,
                    status_group,
                    payload.description.strip(),
                    current_user["id"],
                ),
            )
            conn.execute(
                """
                INSERT INTO project_activities (project_id, user_id, title, description, color)
                VALUES (?, ?, ?, ?, '#60a5fa')
                """,
                (
                    project_id,
                    current_user["id"],
                    f"New project {project_id} created",
                    f"{payload.name.strip()} — {payload.client.strip()}",
                ),
            )
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            project = _serialize_project(row, documents=[], requirements=[])

        return {"project": project}

    @router.get("/projects/{project_id}", summary="Get a single project with documents and requirements")
    async def get_project(
        project_id: str,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "You are not authorized to access this project.")
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(row, documents=docs, requirements=reqs)
        return {"project": project}

    @router.get("/projects/{project_id}/bom", summary="Get engineered Bill of Materials (BOM) for a request")
    async def get_project_bom(
        project_id: str,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "You are not authorized to access this project.")
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(row, documents=docs, requirements=reqs)
        return {"bom": _build_engineering_bom(project)}

    @router.get("/projects/{project_id}/cad", summary="Get saved Zoo MCP 3D CAD metadata for a request")
    async def get_project_cad(
        project_id: str,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")
        return {"cad": load_saved_cad_metadata(project_id)}

    @router.post("/projects/{project_id}/cad/generate", summary="Generate 3D CAD (GLB + STEP + KCL) via Zoo MCP")
    def generate_project_cad(
        project_id: str,
        payload: CadGenerateIn | None = None,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(row, documents=docs, requirements=reqs)

        try:
            cad_meta = generate_transformer_cad_via_zoo_mcp(
                project_id=project_id,
                power_rating=project.get("powerRating") or "1000 kVA",
                voltage=project.get("voltage") or "11/0.4 kV",
                transformer_type=project.get("transformerType") or "Distribution Transformer",
                cooling=project.get("cooling") or "ONAN",
                phase=project.get("phase") or "3 Phase",
                technical_scope=project.get("technicalScope") or "",
                custom_prompt=payload.custom_prompt if payload else "",
                custom_kcl=payload.custom_kcl if payload else "",
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Zoo MCP CAD generation failed: {exc}") from exc

        with get_connection() as conn:
            dims = cad_meta.get("physical_properties") or {}
            conn.execute(
                """
                INSERT INTO project_activities (project_id, user_id, title, description, color)
                VALUES (?, ?, ?, ?, '#60a5fa')
                """,
                (
                    project_id,
                    current_user["id"],
                    f"3D CAD generated via Zoo MCP for {project_id}",
                    f"{dims.get('length_mm', 0)}×{dims.get('width_mm', 0)}×{dims.get('height_mm', 0)} mm (GLB + STEP)",
                ),
            )
        return {"cad": cad_meta}

    @router.get("/projects/{project_id}/cad/files/{filename}", summary="Download or stream generated CAD artifact (GLB/STEP/KCL)")
    async def download_project_cad_file(
        project_id: str,
        filename: str,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")

        file_path = resolve_cad_file(project_id, filename)
        if file_path is None:
            raise HTTPException(404, "CAD file not generated yet.")

        media_map = {
            "model.glb": "model/gltf-binary",
            "model.step": "application/step",
            "model.kcl": "text/plain; charset=utf-8",
        }
        return FileResponse(
            path=str(file_path),
            media_type=media_map.get(filename, "application/octet-stream"),
            filename=f"{project_id}-{filename}",
        )

    @router.post(
        "/projects/{project_id}/approve",
        summary="Engineer approves Technical Brief and automatically triggers AI 3D CAD generation",
    )
    def approve_project_brief(
        project_id: str,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")

            next_progress = max(int(row["progress"] or 0), 75)
            conn.execute(
                """
                UPDATE projects
                   SET design_validated = 1,
                       validation_percentage = CASE WHEN validation_percentage < 100 THEN 100 ELSE validation_percentage END,
                       current_stage = '3D CAD Design',
                       progress = ?,
                       status = 'In Progress',
                       status_group = 'In Progress',
                       updated_at = datetime('now')
                 WHERE id = ?
                """,
                (next_progress, project_id),
            )
            conn.execute(
                """
                INSERT INTO project_activities (project_id, user_id, title, description, color)
                VALUES (?, ?, ?, ?, '#34d399')
                """,
                (
                    project_id,
                    current_user["id"],
                    f"Technical Brief approved for {project_id}",
                    "Engineer approved brief — AI Agent starting automatic 3D CAD generation",
                ),
            )
            updated_row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(updated_row, documents=docs, requirements=reqs)

        cad_meta = None
        cad_error = None
        try:
            cad_meta = generate_transformer_cad_via_zoo_mcp(
                project_id=project_id,
                power_rating=project.get("powerRating") or "1000 kVA",
                voltage=project.get("voltage") or "11/0.4 kV",
                transformer_type=project.get("transformerType") or "Distribution Transformer",
                cooling=project.get("cooling") or "ONAN",
                phase=project.get("phase") or "3 Phase",
                technical_scope=project.get("technicalScope") or "",
            )
            with get_connection() as conn:
                dims = cad_meta.get("physical_properties") or {}
                conn.execute(
                    """
                    UPDATE projects
                       SET progress = CASE WHEN progress < 88 THEN 88 ELSE progress END,
                           current_stage = '3D CAD Ready',
                           updated_at = datetime('now')
                     WHERE id = ?
                    """,
                    (project_id,),
                )
                conn.execute(
                    """
                    INSERT INTO project_activities (project_id, user_id, title, description, color)
                    VALUES (?, ?, ?, ?, '#60a5fa')
                    """,
                    (
                        project_id,
                        current_user["id"],
                        f"AI Agent generated colored 3D CAD for {project_id}",
                        f"{dims.get('length_mm', 0)}×{dims.get('width_mm', 0)}×{dims.get('height_mm', 0)} mm (GLB + STEP)",
                    ),
                )
                refreshed_row = conn.execute(
                    "SELECT * FROM projects WHERE id = ?", (project_id,)
                ).fetchone()
                docs, reqs = _load_project_children(conn, project_id)
                project = _serialize_project(refreshed_row, documents=docs, requirements=reqs)
        except Exception as exc:
            cad_error = str(exc)

        return {
            "project": project,
            "cad": cad_meta,
            "cad_error": cad_error,
        }

    @router.post(
        "/projects/{project_id}/brief/chat",
        summary="Engineer <-> AI Agent chat that automatically updates the read-only Technical Brief",
    )
    def engineer_brief_chat(
        project_id: str,
        payload: EngineerBriefChatIn,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(row, documents=docs, requirements=reqs)

        bom = _build_engineering_bom(project)
        session_id = (payload.session_id or f"eng-brief-{project_id}").strip()
        engineer_message = payload.message.strip()

        enriched_prompt = (
            f"[ENGINEER TECHNICAL BRIEF SESSION — {project['projectNumber']}]\n"
            f"Client: {project['client']} | Title: {project['name']}\n"
            f"Specs: Rating={project['powerRating']}, Voltage={project['voltage']}, "
            f"Phase={project['phase']}, Type={project['transformerType']}, "
            f"Cooling={project['cooling']}, Standard={project['standard']}\n"
            f"Current Technical Brief:\n{project['description'] or project['technicalScope']}\n\n"
            f"Engineer Request:\n{engineer_message}"
        )

        try:
            agent_res = run_multi_agent(
                message=enriched_prompt,
                session_id=session_id,
                user_role="engineer",
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Engineering AI Agent failed: {exc}") from exc

        reply_text = agent_res.get("reply") or "No response returned."

        # Automatically update the project's Technical Brief & specs if requested
        sync_res = _auto_update_brief_from_chat(
            project=project,
            bom=bom,
            engineer_message=engineer_message,
            agent_reply=reply_text,
        )

        brief_updated = False
        change_summary = ""
        if sync_res.should_update and (
            (sync_res.updated_brief_markdown and sync_res.updated_brief_markdown.strip())
            or any(
                getattr(sync_res, f)
                for f in ("power_rating", "voltage", "phase", "transformer_type", "cooling", "standard")
            )
        ):
            updates: dict[str, object] = {}
            if sync_res.updated_brief_markdown and sync_res.updated_brief_markdown.strip():
                updates["description"] = sync_res.updated_brief_markdown.strip()[:6000]
            if sync_res.power_rating and sync_res.power_rating.strip():
                updates["power_rating"] = sync_res.power_rating.strip()[:60]
            if sync_res.voltage and sync_res.voltage.strip():
                updates["voltage"] = sync_res.voltage.strip()[:60]
            if sync_res.phase and sync_res.phase.strip():
                updates["phase"] = sync_res.phase.strip()[:40]
            if sync_res.transformer_type and sync_res.transformer_type.strip():
                updates["transformer_type"] = sync_res.transformer_type.strip()[:100]
            if sync_res.cooling and sync_res.cooling.strip():
                updates["cooling"] = sync_res.cooling.strip()[:60]
            if sync_res.standard and sync_res.standard.strip():
                updates["standard"] = sync_res.standard.strip()[:60]

            if updates:
                # Re-require engineer approval after AI modifies the brief
                updates["design_validated"] = 0
                change_summary = (sync_res.change_summary or "Technical Brief updated by AI Agent").strip()
                with get_connection() as conn:
                    set_clause = ", ".join(f"{k} = ?" for k in updates)
                    conn.execute(
                        f"UPDATE projects SET {set_clause}, updated_at = datetime('now') WHERE id = ?",
                        (*updates.values(), project_id),
                    )
                    conn.execute(
                        """
                        INSERT INTO project_activities (project_id, user_id, title, description, color)
                        VALUES (?, ?, ?, ?, '#60a5fa')
                        """,
                        (
                            project_id,
                            current_user["id"],
                            f"AI Agent updated Technical Brief for {project_id}",
                            change_summary,
                        ),
                    )
                    updated_row = conn.execute(
                        "SELECT * FROM projects WHERE id = ?", (project_id,)
                    ).fetchone()
                    docs, reqs = _load_project_children(conn, project_id)
                    project = _serialize_project(updated_row, documents=docs, requirements=reqs)
                bom = _build_engineering_bom(project)
                brief_updated = True

        return {
            "reply": reply_text,
            "brief_updated": brief_updated,
            "change_summary": change_summary,
            "project": project,
            "bom": bom,
        }

    @router.post(
        "/projects/{project_id}/client/chat",
        summary="Client <-> BI Multi-Agent chat that automatically researches & syncs the Engineer Technical Brief",
    )
    def client_request_chat(
        project_id: str,
        payload: ClientRequestChatIn,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(row, documents=docs, requirements=reqs)

        session_id = (payload.session_id or f"client-req-{project_id}").strip()
        client_message = payload.message.strip()

        try:
            agent_res = run_multi_agent(
                message=client_message,
                session_id=session_id,
                user_role="client",
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"BI Multi-Agent failed: {exc}") from exc

        brief_synced = False
        decision = agent_res.get("decision", "final_answer")

        # Whenever the request is in scope (not blocked or off-topic), let the BI Review Gate
        # synthesize & persist the complete Technical Brief + structured specs into SQLite
        if decision not in {"blocked_guardrail", "off_topic"} and (
            agent_res.get("worker_reports") or agent_res.get("technical_brief")
        ):
            sync_res = _sync_client_multi_agent_to_project(
                project=project,
                client_message=client_message,
                agent_res=agent_res,
            )
            if sync_res.should_sync:
                updates: dict[str, object] = {}
                if sync_res.technical_brief_markdown and sync_res.technical_brief_markdown.strip():
                    updates["description"] = sync_res.technical_brief_markdown.strip()[:6000]
                if sync_res.power_rating and "pending" not in sync_res.power_rating.lower():
                    updates["power_rating"] = sync_res.power_rating.strip()[:60]
                if sync_res.voltage and "pending" not in sync_res.voltage.lower():
                    updates["voltage"] = sync_res.voltage.strip()[:60]
                if sync_res.phase and sync_res.phase.strip():
                    updates["phase"] = sync_res.phase.strip()[:40]
                if sync_res.transformer_type and "pending" not in sync_res.transformer_type.lower():
                    updates["transformer_type"] = sync_res.transformer_type.strip()[:100]
                if sync_res.cooling and "pending" not in sync_res.cooling.lower():
                    updates["cooling"] = sync_res.cooling.strip()[:60]
                if sync_res.standard and sync_res.standard.strip():
                    updates["standard"] = sync_res.standard.strip()[:60]
                if sync_res.technical_scope and sync_res.technical_scope.strip():
                    updates["technical_scope"] = sync_res.technical_scope.strip()[:200]
                if sync_res.project_title and sync_res.project_title.strip():
                    # Upgrade raw greeting-like title (e.g. "السلام عليكم...") to clean engineering title
                    cur_name = str(project.get("name") or "")
                    if cur_name.startswith(("السلام", "أهلا", "اهلا", "مرحبا")) or cur_name.endswith("..."):
                        updates["name"] = sync_res.project_title.strip()[:160]

                if updates:
                    with get_connection() as conn:
                        next_prog = max(int(project.get("progress") or 0), 45)
                        if not project.get("designValidated"):
                            updates["current_stage"] = "Engineering Review"
                            updates["progress"] = next_prog
                            updates["status"] = "Under Review"
                            updates["status_group"] = "Under Review"
                        set_clause = ", ".join(f"{k} = ?" for k in updates)
                        conn.execute(
                            f"UPDATE projects SET {set_clause}, updated_at = datetime('now') WHERE id = ?",
                            (*updates.values(), project_id),
                        )
                        conn.execute(
                            """
                            INSERT INTO project_activities (project_id, user_id, title, description, color)
                            VALUES (?, ?, ?, ?, '#60a5fa')
                            """,
                            (
                                project_id,
                                current_user["id"],
                                f"BI Agent & Sub-Workers prepared Technical Brief for {project_id}",
                                f"{updates.get('power_rating', project.get('powerRating'))} · {updates.get('voltage', project.get('voltage'))} · {updates.get('cooling', project.get('cooling'))}",
                            ),
                        )
                        updated_row = conn.execute(
                            "SELECT * FROM projects WHERE id = ?", (project_id,)
                        ).fetchone()
                        docs, reqs = _load_project_children(conn, project_id)
                        project = _serialize_project(updated_row, documents=docs, requirements=reqs)
                    brief_synced = True

        return {
            "reply": agent_res.get("reply") or "",
            "decision": decision,
            "clarification_questions": agent_res.get("clarification_questions") or [],
            "brief_synced": brief_synced,
            "project": project,
        }

    @router.patch("/projects/{project_id}", summary="Update a project")
    async def update_project(
        project_id: str,
        payload: ProjectUpdateIn,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "You are not authorized to modify this project.")

            updates: dict = {}
            if payload.name is not None:
                updates["name"] = payload.name.strip()
            if payload.client is not None:
                updates["client"] = payload.client.strip()
            if payload.technical_scope is not None:
                updates["technical_scope"] = payload.technical_scope.strip()
            if payload.transformer_type is not None:
                updates["transformer_type"] = payload.transformer_type.strip()
            if payload.standard is not None:
                updates["standard"] = payload.standard.strip()
            if payload.voltage is not None:
                updates["voltage"] = payload.voltage.strip()
            if payload.phase is not None:
                updates["phase"] = payload.phase.strip()
            if payload.cooling is not None:
                updates["cooling"] = payload.cooling.strip()
            if payload.power_rating is not None:
                updates["power_rating"] = payload.power_rating.strip()
            if payload.current_stage is not None:
                updates["current_stage"] = payload.current_stage.strip()
            if payload.progress is not None:
                updates["progress"] = payload.progress
            if payload.status is not None:
                if payload.status not in VALID_STATUSES:
                    raise HTTPException(400, "Invalid project status.")
                updates["status"] = payload.status
                updates["status_group"] = _status_to_group(payload.status)
            if payload.tags is not None:
                updates["tags_json"] = json.dumps(list(dict.fromkeys(payload.tags)))
            if payload.estimated_cost_egp is not None:
                updates["estimated_cost_egp"] = payload.estimated_cost_egp
            if payload.description is not None:
                updates["description"] = payload.description.strip()

            if updates:
                set_clause = ", ".join(f"{k} = ?" for k in updates)
                conn.execute(
                    f"UPDATE projects SET {set_clause}, updated_at = datetime('now') WHERE id = ?",
                    (*updates.values(), project_id),
                )
                conn.execute(
                    """
                    INSERT INTO project_activities (project_id, user_id, title, description, color)
                    VALUES (?, ?, ?, ?, '#34d399')
                    """,
                    (
                        project_id,
                        current_user["id"],
                        f"Project {project_id} updated",
                        ", ".join(updates.keys()),
                    ),
                )

            updated = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(updated, documents=docs, requirements=reqs)

        return {"project": project}

    @router.delete("/projects/{project_id}", summary="Delete a project (owner or admin)")
    async def delete_project(
        project_id: str,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if current_user["role"] != "admin" and row["owner_user_id"] != current_user["id"]:
                raise HTTPException(403, "Only the project owner or an admin can delete this project.")
            conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        return {"message": f"Project {project_id} deleted."}

    @router.post("/projects/{project_id}/documents", status_code=201, summary="Attach a document to a project")
    async def upload_project_document(
        project_id: str,
        file: UploadFile = File(...),
        current_user: dict = Depends(get_current_user),
    ):
        contents = await file.read()
        size = len(contents)
        filename = file.filename or "document.pdf"
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "file"

        with get_connection() as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")

            conn.execute(
                """
                INSERT INTO project_documents
                    (project_id, name, file_type, file_size, status, detail, progress, uploaded_by)
                VALUES (?, ?, ?, ?, 'parsed', ?, 100, ?)
                """,
                (
                    project_id,
                    filename,
                    ext,
                    size,
                    f"Uploaded ({size:,} bytes)",
                    current_user["id"],
                ),
            )
            conn.execute(
                """
                INSERT INTO project_activities (project_id, user_id, title, description, color)
                VALUES (?, ?, ?, ?, '#34d399')
                """,
                (
                    project_id,
                    current_user["id"],
                    f"Document uploaded to {project_id}",
                    filename,
                ),
            )
            proj_row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(proj_row, documents=docs, requirements=reqs)

        return {"project": project}

    @router.post("/projects/{project_id}/requirements", status_code=201, summary="Add a requirement to a project")
    async def add_requirement(
        project_id: str,
        payload: RequirementCreateIn,
        current_user: dict = Depends(get_current_user),
    ):
        req_status = payload.status if payload.status in VALID_REQ_STATUSES else "Missing"
        with get_connection() as conn:
            row = conn.execute(
                "SELECT owner_user_id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, row["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")

            count = conn.execute(
                "SELECT COUNT(*) AS c FROM project_requirements WHERE project_id = ?",
                (project_id,),
            ).fetchone()["c"]
            req_code = f"REQ-{count + 1:03d}"

            conn.execute(
                """
                INSERT INTO project_requirements
                    (project_id, req_code, requirement, customer_value, design_value, source_page, status)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    project_id,
                    req_code,
                    payload.requirement.strip(),
                    payload.customer_value.strip(),
                    payload.design_value.strip(),
                    payload.source_page,
                    req_status,
                ),
            )
            _recalculate_validation(conn, project_id)
            conn.execute(
                """
                INSERT INTO project_activities (project_id, user_id, title, description, color)
                VALUES (?, ?, ?, ?, '#60a5fa')
                """,
                (
                    project_id,
                    current_user["id"],
                    f"Requirement {req_code} added to {project_id}",
                    payload.requirement.strip(),
                ),
            )
            proj_row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(proj_row, documents=docs, requirements=reqs)

        return {"project": project}

    @router.patch(
        "/projects/{project_id}/requirements/{req_code}",
        summary="Update requirement status or append comment",
    )
    async def update_requirement(
        project_id: str,
        req_code: str,
        payload: RequirementUpdateIn,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            proj = conn.execute(
                "SELECT owner_user_id FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            if proj is None:
                raise HTTPException(404, "Project not found.")
            if not _can_access_project(current_user, proj["owner_user_id"]):
                raise HTTPException(403, "Not authorized.")

            req_row = conn.execute(
                """
                SELECT * FROM project_requirements
                 WHERE project_id = ? AND req_code = ?
                """,
                (project_id, req_code),
            ).fetchone()
            if req_row is None:
                raise HTTPException(404, "Requirement not found.")

            next_status = req_row["status"]
            if payload.status is not None:
                if payload.status not in VALID_REQ_STATUSES:
                    raise HTTPException(400, "Status must be Met, Missing, or Issue.")
                next_status = payload.status

            next_design = (
                payload.design_value.strip()
                if payload.design_value is not None
                else req_row["design_value"]
            )
            try:
                comments = json.loads(req_row["comments_json"] or "[]")
            except json.JSONDecodeError:
                comments = []

            if payload.comment:
                comments.append(
                    {
                        "author": current_user["full_name"] or current_user["username"],
                        "text": payload.comment.strip(),
                        "time": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"),
                    }
                )

            conn.execute(
                """
                UPDATE project_requirements
                   SET status = ?,
                       design_value = ?,
                       comments_json = ?,
                       updated_at = datetime('now')
                 WHERE id = ?
                """,
                (next_status, next_design, json.dumps(comments), req_row["id"]),
            )
            _recalculate_validation(conn, project_id)
            proj_row = conn.execute(
                "SELECT * FROM projects WHERE id = ?", (project_id,)
            ).fetchone()
            docs, reqs = _load_project_children(conn, project_id)
            project = _serialize_project(proj_row, documents=docs, requirements=reqs)

        return {"project": project}

    @router.get("/activities", summary="List workspace activity feed")
    async def list_activities(current_user: dict = Depends(get_current_user)):
        with get_connection() as conn:
            if current_user["role"] in ELEVATED_ROLES:
                rows = conn.execute(
                    "SELECT * FROM project_activities ORDER BY id DESC LIMIT 50"
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM project_activities
                     WHERE user_id = ?
                     ORDER BY id DESC LIMIT 50
                    """,
                    (current_user["id"],),
                ).fetchall()
        return {
            "activities": [
                {
                    "id": r["id"],
                    "projectId": r["project_id"],
                    "title": r["title"],
                    "description": r["description"],
                    "color": r["color"],
                    "time": _relative_time(r["created_at"]),
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        }

    @router.get("/ai/history", summary="List persisted AI Assistant messages for current user")
    async def get_ai_history(current_user: dict = Depends(get_current_user)):
        with get_connection() as conn:
            rows = conn.execute(
                """
                SELECT id, project_id, question, answer, created_at
                  FROM ai_messages
                 WHERE user_id = ?
                 ORDER BY id DESC LIMIT 30
                """,
                (current_user["id"],),
            ).fetchall()
        return {
            "messages": [
                {
                    "id": str(r["id"]),
                    "projectId": r["project_id"],
                    "question": r["question"],
                    "answer": r["answer"],
                    "time": _relative_time(r["created_at"]),
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        }

    @router.post("/ai/ask", status_code=201, summary="Ask the AI Assistant using live DB project data")
    async def ask_ai(
        payload: AiAskIn,
        current_user: dict = Depends(get_current_user),
    ):
        question = payload.question.strip()
        with get_connection() as conn:
            project_summary = ""
            project_id = payload.project_id
            if project_id:
                row = conn.execute(
                    "SELECT * FROM projects WHERE id = ?", (project_id,)
                ).fetchone()
                if row is not None and _can_access_project(current_user, row["owner_user_id"]):
                    docs, reqs = _load_project_children(conn, project_id)
                    met = sum(1 for r in reqs if r["status"] == "Met")
                    missing = sum(1 for r in reqs if r["status"] == "Missing")
                    issues = sum(1 for r in reqs if r["status"] == "Issue")
                    project_summary = (
                        f"Project {row['project_number']} ({row['name']}, client: {row['client']}, "
                        f"scope: {row['technical_scope']}, standard: {row['standard']}, "
                        f"status: {row['status']}, estimated cost: EGP {float(row['estimated_cost_egp']):,.0f}). "
                        f"Database records show {len(docs)} uploaded document(s) and {len(reqs)} requirement(s): "
                        f"{met} Met, {missing} Missing, {issues} Issue ({row['validation_percentage']}% validated)."
                    )
                else:
                    project_id = None

            if not project_summary:
                proj_count = conn.execute(
                    "SELECT COUNT(*) AS c FROM projects"
                    if current_user["role"] in ELEVATED_ROLES
                    else "SELECT COUNT(*) AS c FROM projects WHERE owner_user_id = ?",
                    () if current_user["role"] in ELEVATED_ROLES else (current_user["id"],),
                ).fetchone()["c"]
                answer = (
                    f"Workspace currently has {proj_count} project(s) stored in SQLite. "
                    "Select a project or create one in My Projects to run requirement, document, and cost queries against live records."
                )
            else:
                answer = f"{project_summary} Query logged for engineering review: \"{question}\""

            cursor = conn.execute(
                """
                INSERT INTO ai_messages (user_id, project_id, question, answer)
                VALUES (?, ?, ?, ?)
                """,
                (current_user["id"], project_id, question, answer),
            )
            msg_id = cursor.lastrowid

        return {
            "message": {
                "id": str(msg_id),
                "projectId": project_id,
                "question": question,
                "answer": answer,
                "time": "Just now",
            }
        }
