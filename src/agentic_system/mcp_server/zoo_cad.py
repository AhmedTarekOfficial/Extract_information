"""
Zoo MCP Parametric 3D Transformer CAD Generator (`zoo-mcp` integration).

Invokes the official Zoo MCP server (`venv/bin/zoo-mcp`) over Model Context Protocol
(`stdio` transport -> `evaluate_kcl`) to synthesize real B-Rep industrial 3D CAD models
directly from an engineer's Technical Brief:
- Exports `.glb` (interactive web 3D viewer via Three.js GLTFLoader)
- Exports `.step` (true B-Rep CAD for SolidWorks / AutoCAD / FreeCAD)
- Saves parametric `.kcl` source code & physical measurements (bounding box, volume, surface area)
- Supports custom engineer prompt modifications (LLM-assisted KCL revision validated through
  Zoo's mock preflight + real CAD execution, with safe parametric fallback).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import shutil
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

logger = logging.getLogger(__name__)

PROJECT_ROOT: Path = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env")

CAD_STORAGE_DIR: Path = PROJECT_ROOT / "db" / "cad_models"
CAD_STORAGE_DIR.mkdir(parents=True, exist_ok=True)


def _find_zoo_mcp_binary() -> str:
    """Locate the installed `zoo-mcp` executable in the active Python venv or PATH."""
    candidates = [
        Path(sys.executable).parent / "zoo-mcp",
        PROJECT_ROOT / "venv" / "bin" / "zoo-mcp",
        Path(sys.prefix) / "bin" / "zoo-mcp",
    ]
    for cand in candidates:
        if cand.is_file():
            return str(cand)
    found = shutil.which("zoo-mcp")
    if found:
        return found
    raise FileNotFoundError(
        "Official `zoo-mcp` executable not found. Install it with: venv/bin/pip install zoo-mcp"
    )


def _run_async(coro):
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)

    box: dict[str, Any] = {}
    err: dict[str, BaseException] = {}

    def _worker() -> None:
        try:
            box["value"] = asyncio.run(coro)
        except BaseException as exc:
            err["error"] = exc

    t = threading.Thread(target=_worker, daemon=True)
    t.start()
    t.join()
    if "error" in err:
        raise err["error"]
    return box.get("value")


def _parse_kva(power_rating: str, technical_scope: str = "") -> float:
    combined = f"{power_rating or ''} {technical_scope or ''}".replace(",", "")
    m_mva = re.search(r"(\d+(?:\.\d+)?)\s*mva", combined, re.IGNORECASE)
    if m_mva:
        return float(m_mva.group(1)) * 1000.0
    m_kva = re.search(r"(\d+(?:\.\d+)?)\s*kva", combined, re.IGNORECASE)
    if m_kva:
        return float(m_kva.group(1))
    m_kw = re.search(r"(\d+(?:\.\d+)?)\s*kw", combined, re.IGNORECASE)
    if m_kw:
        return float(m_kw.group(1)) / 0.85
    return 1000.0


def build_transformer_kcl(
    power_rating: str = "1000 kVA",
    voltage: str = "11/0.4 kV",
    transformer_type: str = "Distribution Transformer",
    cooling: str = "ONAN",
    phase: str = "3 Phase",
    technical_scope: str = "",
) -> tuple[str, dict[str, Any]]:
    """
    Generate verified parametric KCL (KittyCAD Language) geometry scaled proportionally
    to the transformer's electrical rating and type (Oil-Immersed vs Dry-Type).
    """
    kva = _parse_kva(power_rating, technical_scope)
    is_dry = "dry" in f"{transformer_type} {cooling}".lower()
    is_single = "1" in str(phase) and "3" not in str(phase)

    # Geometric linear scale factor ~ (kVA / 1000)^(1/3), bounded for clean proportions
    s = max(0.65, min(2.4, (max(kva, 50.0) / 1000.0) ** (1.0 / 3.0)))

    if is_dry:
        # Dry-Type Cast-Resin 3-Limb Core & Coil Assembly
        base_l = round(1480 * s)
        base_w = round(760 * s)
        yoke_h = round(180 * s)
        limb_h = round(920 * s)
        limb_w = round(170 * s)
        core_d = round(220 * s)
        coil_r_out = round(205 * s)
        coil_h = round(780 * s)
        pitch = round(430 * s)
        skid_h = round(110 * s)
        skid_w = round(110 * s)
        bus_h = round(260 * s)

        kcl = f"""@settings(defaultLengthUnit = mm)
// Parametric Dry-Type Cast-Resin Transformer ({power_rating}, {voltage}, {cooling})

baseL = {base_l}
baseW = {base_w}
skidH = {skid_h}
skidW = {skid_w}
yokeH = {yoke_h}
limbH = {limb_h}
limbW = {limb_w}
coreD = {core_d}
coilR = {coil_r_out}
coilH = {coil_h}
pitch = {pitch}
busH = {bus_h}

// Twin Steel Base Mounting Channels (Dark Structural Steel)
skidFront = startSketchOn(XY)
  |> startProfile(at = [-baseL / 2, -baseW / 2])
  |> angledLine(angle = 0, length = baseL)
  |> angledLine(angle = 90, length = skidW)
  |> angledLine(angle = 180, length = baseL)
  |> close()
  |> extrude(length = skidH)
  |> appearance(color = "#2b3240", metalness = 65, roughness = 45)

skidRear = startSketchOn(XY)
  |> startProfile(at = [-baseL / 2, baseW / 2 - skidW])
  |> angledLine(angle = 0, length = baseL)
  |> angledLine(angle = 90, length = skidW)
  |> angledLine(angle = 180, length = baseL)
  |> close()
  |> extrude(length = skidH)
  |> appearance(color = "#2b3240", metalness = 65, roughness = 45)

// Bottom CRGO Core Yoke (Laminated Silicon Steel)
bottomYokePlane = offsetPlane(XY, offset = skidH)
bottomYoke = startSketchOn(bottomYokePlane)
  |> startProfile(at = [-(pitch + limbW), -coreD / 2])
  |> angledLine(angle = 0, length = 2 * (pitch + limbW))
  |> angledLine(angle = 90, length = coreD)
  |> angledLine(angle = 180, length = 2 * (pitch + limbW))
  |> close()
  |> extrude(length = yokeH)
  |> appearance(color = "#5b677a", metalness = 78, roughness = 30)

// Core Limbs + Cast-Resin HV/LV Coils
coilBasePlane = offsetPlane(XY, offset = skidH + yokeH)

limbL = startSketchOn(coilBasePlane)
  |> startProfile(at = [-pitch - limbW / 2, -coreD / 2])
  |> angledLine(angle = 0, length = limbW)
  |> angledLine(angle = 90, length = coreD)
  |> angledLine(angle = 180, length = limbW)
  |> close()
  |> extrude(length = limbH)
  |> appearance(color = "#64748b", metalness = 80, roughness = 28)

limbC = startSketchOn(coilBasePlane)
  |> startProfile(at = [-limbW / 2, -coreD / 2])
  |> angledLine(angle = 0, length = limbW)
  |> angledLine(angle = 90, length = coreD)
  |> angledLine(angle = 180, length = limbW)
  |> close()
  |> extrude(length = limbH)
  |> appearance(color = "#64748b", metalness = 80, roughness = 28)

limbR = startSketchOn(coilBasePlane)
  |> startProfile(at = [pitch - limbW / 2, -coreD / 2])
  |> angledLine(angle = 0, length = limbW)
  |> angledLine(angle = 90, length = coreD)
  |> angledLine(angle = 180, length = limbW)
  |> close()
  |> extrude(length = limbH)
  |> appearance(color = "#64748b", metalness = 80, roughness = 28)

coilStartPlane = offsetPlane(XY, offset = skidH + yokeH + (limbH - coilH) / 2)
coilL = startSketchOn(coilStartPlane)
  |> circle(center = [-pitch, 0], radius = coilR)
  |> extrude(length = coilH)
  |> appearance(color = "#9b2c2c", metalness = 18, roughness = 34)

coilC = startSketchOn(coilStartPlane)
  |> circle(center = [0, 0], radius = coilR)
  |> extrude(length = coilH)
  |> appearance(color = "#9b2c2c", metalness = 18, roughness = 34)

coilRBody = startSketchOn(coilStartPlane)
  |> circle(center = [pitch, 0], radius = coilR)
  |> extrude(length = coilH)
  |> appearance(color = "#9b2c2c", metalness = 18, roughness = 34)

// Top CRGO Core Yoke & Clamping Beam
topYokePlane = offsetPlane(XY, offset = skidH + yokeH + limbH)
topYoke = startSketchOn(topYokePlane)
  |> startProfile(at = [-(pitch + limbW), -coreD / 2])
  |> angledLine(angle = 0, length = 2 * (pitch + limbW))
  |> angledLine(angle = 90, length = coreD)
  |> angledLine(angle = 180, length = 2 * (pitch + limbW))
  |> close()
  |> extrude(length = yokeH)
  |> appearance(color = "#5b677a", metalness = 78, roughness = 30)

// HV Copper Terminal Risers
termPlane = offsetPlane(XY, offset = skidH + 2 * yokeH + limbH)
hv1 = startSketchOn(termPlane)
  |> circle(center = [-pitch, 0], radius = {round(34 * s)})
  |> extrude(length = busH)
  |> appearance(color = "#c87533", metalness = 85, roughness = 24)
hv2 = startSketchOn(termPlane)
  |> circle(center = [0, 0], radius = {round(34 * s)})
  |> extrude(length = busH)
  |> appearance(color = "#c87533", metalness = 85, roughness = 24)
hv3 = startSketchOn(termPlane)
  |> circle(center = [pitch, 0], radius = {round(34 * s)})
  |> extrude(length = busH)
  |> appearance(color = "#c87533", metalness = 85, roughness = 24)
"""
        params = {
            "architecture": "Dry-Type Cast-Resin 3-Limb Assembly",
            "basis_kva": round(kva, 1),
            "scale_factor": round(s, 3),
            "base_mm": f"{base_l} x {base_w}",
            "coil_od_mm": coil_r_out * 2,
            "overall_height_est_mm": skid_h + 2 * yoke_h + limb_h + bus_h,
        }
        return kcl.strip(), params

    # Oil-Immersed Power / Distribution Transformer (Tank + Cooling Radiators + Conservator + Bushings)
    tank_l = round(1550 * s)
    tank_w = round(840 * s)
    tank_h = round(1360 * s)
    skid_h = round(110 * s)
    skid_w = round(120 * s)
    cover_h = round(45 * s)
    fin_d = round(230 * s)
    fin_t = round(38 * s)
    fin_h = round(1060 * s)
    fin_z = skid_h + round(140 * s)
    hv_r = round(48 * s)
    hv_h = round(430 * s)
    lv_r = round(30 * s)
    lv_h = round(220 * s)
    cons_l = round(920 * s)
    cons_w = round(280 * s)
    cons_h = round(260 * s)
    hv_pitch = round(380 * s)
    lv_pitch = round(240 * s)

    # Generate 4 symmetric radiator cooling fin banks on front and rear sides
    fin_offsets = [round((-0.34 + idx * 0.226) * tank_l) for idx in range(4)]
    fin_blocks = []
    for idx, x_pos in enumerate(fin_offsets, 1):
        fin_blocks.append(
            f"""finFront{idx} = startSketchOn(finPlane)
  |> startProfile(at = [{x_pos - fin_t // 2}, -{tank_w // 2 + fin_d}])
  |> angledLine(angle = 0, length = finT)
  |> angledLine(angle = 90, length = finD)
  |> angledLine(angle = 180, length = finT)
  |> close()
  |> extrude(length = finH)
  |> appearance(color = "#64748b", metalness = 68, roughness = 32)

finRear{idx} = startSketchOn(finPlane)
  |> startProfile(at = [{x_pos - fin_t // 2}, {tank_w // 2}])
  |> angledLine(angle = 0, length = finT)
  |> angledLine(angle = 90, length = finD)
  |> angledLine(angle = 180, length = finT)
  |> close()
  |> extrude(length = finH)
  |> appearance(color = "#64748b", metalness = 68, roughness = 32)"""
        )
    fins_kcl = "\n\n".join(fin_blocks)

    if is_single:
        hv_xs = [-hv_pitch // 2, hv_pitch // 2]
        lv_xs = [-lv_pitch // 2, lv_pitch // 2]
    else:
        hv_xs = [-hv_pitch, 0, hv_pitch]
        lv_xs = [round(-1.5 * lv_pitch), round(-0.5 * lv_pitch), round(0.5 * lv_pitch), round(1.5 * lv_pitch)]

    hv_y = round(-tank_w * 0.20)
    lv_y = round(tank_w * 0.24)
    hv_kcl = "\n".join(
        f"""hvBushing{i} = startSketchOn(bushingPlane)
  |> circle(center = [{x}, {hv_y}], radius = hvR)
  |> extrude(length = hvH)
  |> appearance(color = "#8c4a2f", metalness = 10, roughness = 22)
hvShed{i} = startSketchOn(offsetPlane(bushingPlane, offset = {round(hv_h * 0.45)}))
  |> circle(center = [{x}, {hv_y}], radius = hvR * 1.45)
  |> extrude(length = {round(32 * s)})
  |> appearance(color = "#a3593a", metalness = 10, roughness = 20)"""
        for i, x in enumerate(hv_xs, 1)
    )
    lv_kcl = "\n".join(
        f"""lvBushing{i} = startSketchOn(bushingPlane)
  |> circle(center = [{x}, {lv_y}], radius = lvR)
  |> extrude(length = lvH)
  |> appearance(color = "#c87533", metalness = 85, roughness = 24)"""
        for i, x in enumerate(lv_xs, 1)
    )

    kcl = f"""@settings(defaultLengthUnit = mm)
// Parametric Oil-Immersed Transformer ({power_rating}, {voltage}, {cooling}, {phase})

tankL = {tank_l}
tankW = {tank_w}
tankH = {tank_h}
skidH = {skid_h}
skidW = {skid_w}
coverH = {cover_h}
finD = {fin_d}
finT = {fin_t}
finH = {fin_h}
hvR = {hv_r}
hvH = {hv_h}
lvR = {lv_r}
lvH = {lv_h}

// Twin Base Skid Channels (Dark Structural Steel)
skidLeft = startSketchOn(XY)
  |> startProfile(at = [-tankL / 2 - 40, -tankW / 2 + 40])
  |> angledLine(angle = 0, length = tankL + 80)
  |> angledLine(angle = 90, length = skidW)
  |> angledLine(angle = 180, length = tankL + 80)
  |> close()
  |> extrude(length = skidH)
  |> appearance(color = "#2b3240", metalness = 65, roughness = 45)

skidRight = startSketchOn(XY)
  |> startProfile(at = [-tankL / 2 - 40, tankW / 2 - 40 - skidW])
  |> angledLine(angle = 0, length = tankL + 80)
  |> angledLine(angle = 90, length = skidW)
  |> angledLine(angle = 180, length = tankL + 80)
  |> close()
  |> extrude(length = skidH)
  |> appearance(color = "#2b3240", metalness = 65, roughness = 45)

// Main Steel Oil Tank (Industrial Transformer Slate)
tankBase = offsetPlane(XY, offset = skidH)
tank = startSketchOn(tankBase)
  |> startProfile(at = [-tankL / 2, -tankW / 2])
  |> angledLine(angle = 0, length = tankL)
  |> angledLine(angle = 90, length = tankW)
  |> angledLine(angle = 180, length = tankL)
  |> close()
  |> extrude(length = tankH)
  |> appearance(color = "#475569", metalness = 55, roughness = 38)

// Side Cooling Radiator Fin Banks ({cooling})
finPlane = offsetPlane(XY, offset = {fin_z})
{fins_kcl}

// Bolted Top Cover Plate
coverPlane = offsetPlane(XY, offset = skidH + tankH)
cover = startSketchOn(coverPlane)
  |> startProfile(at = [-(tankL + 90) / 2, -(tankW + 90) / 2])
  |> angledLine(angle = 0, length = tankL + 90)
  |> angledLine(angle = 90, length = tankW + 90)
  |> angledLine(angle = 180, length = tankL + 90)
  |> close()
  |> extrude(length = coverH)
  |> appearance(color = "#334155", metalness = 62, roughness = 35)

// HV & LV Insulator Bushings
bushingPlane = offsetPlane(XY, offset = skidH + tankH + coverH)
{hv_kcl}
{lv_kcl}

// Overhead Oil Conservator Support Risers & Tank
consRiser1 = startSketchOn(bushingPlane)
  |> circle(center = [-{round(cons_l * 0.30)}, {round(tank_w * 0.40)}], radius = {round(26 * s)})
  |> extrude(length = {round(240 * s)})
  |> appearance(color = "#3b4758", metalness = 65, roughness = 38)
consRiser2 = startSketchOn(bushingPlane)
  |> circle(center = [{round(cons_l * 0.30)}, {round(tank_w * 0.40)}], radius = {round(26 * s)})
  |> extrude(length = {round(240 * s)})
  |> appearance(color = "#3b4758", metalness = 65, roughness = 38)

consPlane = offsetPlane(bushingPlane, offset = {round(240 * s)})
conservator = startSketchOn(consPlane)
  |> startProfile(at = [-{cons_l // 2}, {round(tank_w * 0.40) - cons_w // 2}])
  |> angledLine(angle = 0, length = {cons_l})
  |> angledLine(angle = 90, length = {cons_w})
  |> angledLine(angle = 180, length = {cons_l})
  |> close()
  |> extrude(length = {cons_h})
  |> appearance(color = "#52657a", metalness = 52, roughness = 36)
"""
    params = {
        "architecture": f"Oil-Immersed Tank + {cooling} Radiators + Conservator",
        "basis_kva": round(kva, 1),
        "scale_factor": round(s, 3),
        "tank_mm": f"{tank_l} x {tank_w} x {tank_h}",
        "radiator_banks": 8,
        "hv_bushings": len(hv_xs),
        "lv_bushings": len(lv_xs),
    }
    return kcl.strip(), params


def _revise_kcl_with_llm(base_kcl: str, custom_prompt: str) -> str | None:
    """Use our Multi-LLM fallback router to adapt parametric KCL per engineer's instruction."""
    try:
        from langchain_core.messages import HumanMessage, SystemMessage
        from src.agentic_system.multi_agent.llm_router import get_llm_router

        router = get_llm_router()
        sys_msg = (
            "You are a Zoo KCL (KittyCAD Language) CAD engineer.\n"
            "Modify the provided working parametric KCL code according to the engineer's request.\n"
            "CRITICAL KCL SYNTAX RULES:\n"
            "- Keep `@settings(defaultLengthUnit = mm)` at line 1.\n"
            "- Use ONLY valid KCL primitives already shown: `startSketchOn`, `offsetPlane`, `startProfile`, "
            "`angledLine`, `close()`, `circle`, `extrude(length = ...)`.\n"
            "- Never invent unsupported functions or Python syntax.\n"
            "- Return ONLY raw KCL code inside a ```kcl ... ``` block (no prose)."
        )
        hum_msg = (
            f"Engineer Modification Request:\n{custom_prompt}\n\n"
            f"Current Working KCL:\n```kcl\n{base_kcl}\n```"
        )
        ai_msg, _ = router.invoke([SystemMessage(content=sys_msg), HumanMessage(content=hum_msg)])
        text = ai_msg.content if isinstance(ai_msg.content, str) else str(ai_msg.content)
        m = re.search(r"```(?:kcl)?\s*(.*?)```", text, flags=re.DOTALL | re.IGNORECASE)
        candidate = (m.group(1) if m else text).strip()
        if "@settings" in candidate and "extrude" in candidate:
            return candidate
    except Exception as exc:
        logger.warning("LLM KCL revision skipped (%s); using base parametric KCL.", exc)
    return None


async def _evaluate_kcl_via_zoo_mcp(
    kcl_code: str,
    glb_dir: Path,
    step_dir: Path,
) -> dict[str, Any]:
    """Call `evaluate_kcl` on the official `zoo-mcp` server over real MCP stdio."""
    zoo_bin = _find_zoo_mcp_binary()
    env = dict(os.environ)
    tok = env.get("ZOO_API_TOKEN") or env.get("ZOO_API_KEY") or env.get("KITTYCAD_API_TOKEN") or ""
    if not tok:
        raise RuntimeError("ZOO_API_TOKEN / ZOO_API_KEY is not configured in .env.")
    env["ZOO_API_TOKEN"] = tok
    env["KITTYCAD_API_TOKEN"] = tok

    params = StdioServerParameters(command=zoo_bin, args=[], env=env)
    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            res = await session.call_tool(
                "evaluate_kcl",
                {
                    "kcl_code": kcl_code,
                    "physical_properties_request": {
                        "properties": ["bounding_box", "volume", "surface_area"],
                        "unit_length": "mm",
                    },
                    "exports": [
                        {"format": "glb", "destination_dir": str(glb_dir)},
                        {"format": "step", "destination_dir": str(step_dir)},
                    ],
                },
            )
            raw_text = res.content[0].text if res.content and hasattr(res.content[0], "text") else str(res)
            try:
                return json.loads(raw_text)
            except Exception:
                return {"ok": False, "message": raw_text}


def generate_transformer_cad_via_zoo_mcp(
    project_id: str,
    power_rating: str = "1000 kVA",
    voltage: str = "11/0.4 kV",
    transformer_type: str = "Distribution Transformer",
    cooling: str = "ONAN",
    phase: str = "3 Phase",
    technical_scope: str = "",
    custom_prompt: str = "",
    custom_kcl: str = "",
) -> dict[str, Any]:
    """
    Generate, evaluate, and persist a real 3D Transformer CAD model (`.glb`, `.step`, `.kcl`)
    using the official Zoo MCP server (`zoo-mcp`).
    """
    safe_id = re.sub(r"[^A-Za-z0-9._-]", "_", str(project_id or "default"))
    proj_dir = CAD_STORAGE_DIR / safe_id
    glb_dir = proj_dir / "glb_tmp"
    step_dir = proj_dir / "step_tmp"

    for d in (glb_dir, step_dir):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True, exist_ok=True)

    base_kcl, design_params = build_transformer_kcl(
        power_rating=power_rating,
        voltage=voltage,
        transformer_type=transformer_type,
        cooling=cooling,
        phase=phase,
        technical_scope=technical_scope,
    )

    kcl_to_run = custom_kcl.strip() if custom_kcl and custom_kcl.strip() else base_kcl
    revision_applied = False
    fallback_note = ""

    if not custom_kcl and custom_prompt and custom_prompt.strip():
        revised = _revise_kcl_with_llm(base_kcl, custom_prompt.strip())
        if revised:
            kcl_to_run = revised
            revision_applied = True

    eval_res = _run_async(_evaluate_kcl_via_zoo_mcp(kcl_to_run, glb_dir=glb_dir, step_dir=step_dir))

    # If custom LLM-revised KCL failed Zoo's preflight, retry cleanly with guaranteed base KCL
    if not eval_res.get("ok") and revision_applied:
        fallback_note = (
            "Custom KCL edit did not pass Zoo preflight; regenerated with verified parametric baseline."
        )
        for d in (glb_dir, step_dir):
            shutil.rmtree(d, ignore_errors=True)
            d.mkdir(parents=True, exist_ok=True)
        kcl_to_run = base_kcl
        revision_applied = False
        eval_res = _run_async(_evaluate_kcl_via_zoo_mcp(kcl_to_run, glb_dir=glb_dir, step_dir=step_dir))

    if not eval_res.get("ok"):
        raise RuntimeError(f"Zoo MCP evaluate_kcl failed: {eval_res.get('message', eval_res)}")

    # Move exported GLB and STEP to stable filenames inside proj_dir
    glb_files = list(glb_dir.glob("*.glb"))
    step_files = list(step_dir.glob("*.step")) + list(step_dir.glob("*.stp"))

    final_glb = proj_dir / "model.glb"
    final_step = proj_dir / "model.step"
    final_kcl = proj_dir / "model.kcl"

    if glb_files:
        shutil.copy2(glb_files[0], final_glb)
    if step_files:
        shutil.copy2(step_files[0], final_step)
    final_kcl.write_text(kcl_to_run, encoding="utf-8")

    # Clean temp export dirs
    shutil.rmtree(glb_dir, ignore_errors=True)
    shutil.rmtree(step_dir, ignore_errors=True)

    phys = (eval_res.get("inspection") or {}).get("physical_properties") or {}
    bbox = (phys.get("bounding_box") or {}).get("dimensions") or {}
    vol = (phys.get("volume") or {}).get("value")
    area = (phys.get("surface_area") or {}).get("value")

    metadata = {
        "project_id": project_id,
        "engine": "Zoo MCP Server (evaluate_kcl · B-Rep CAD Kernel)",
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "custom_prompt": custom_prompt.strip() if custom_prompt else "",
        "revision_applied": revision_applied,
        "note": fallback_note,
        "design_params": design_params,
        "physical_properties": {
            "length_mm": round(float(bbox.get("x", 0)), 1),
            "width_mm": round(float(bbox.get("y", 0)), 1),
            "height_mm": round(float(bbox.get("z", 0)), 1),
            "volume_m3": round(float(vol) / 1e9, 4) if vol else None,
            "surface_area_m2": round(float(area) / 1e6, 2) if area else None,
        },
        "files": {
            "glb": f"/workspace/projects/{project_id}/cad/files/model.glb" if final_glb.exists() else None,
            "step": f"/workspace/projects/{project_id}/cad/files/model.step" if final_step.exists() else None,
            "kcl": f"/workspace/projects/{project_id}/cad/files/model.kcl" if final_kcl.exists() else None,
            "glb_size_bytes": final_glb.stat().st_size if final_glb.exists() else 0,
            "step_size_bytes": final_step.stat().st_size if final_step.exists() else 0,
        },
        "kcl_code": kcl_to_run,
    }
    (proj_dir / "metadata.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return metadata


def load_saved_cad_metadata(project_id: str) -> dict[str, Any] | None:
    safe_id = re.sub(r"[^A-Za-z0-9._-]", "_", str(project_id or "default"))
    meta_file = CAD_STORAGE_DIR / safe_id / "metadata.json"
    if not meta_file.is_file():
        return None
    try:
        return json.loads(meta_file.read_text(encoding="utf-8"))
    except Exception:
        return None


def resolve_cad_file(project_id: str, filename: str) -> Path | None:
    if filename not in {"model.glb", "model.step", "model.kcl"}:
        return None
    safe_id = re.sub(r"[^A-Za-z0-9._-]", "_", str(project_id or "default"))
    target = CAD_STORAGE_DIR / safe_id / filename
    return target if target.is_file() else None
