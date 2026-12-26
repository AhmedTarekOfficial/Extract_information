"""
BI Supervisor Agent (Reasoning, Task Decomposition, Plain-Language <-> Engineering Translation,
Everyday Real-World Analogies, Progressive Simplification, and Long-Term Context Recall).

Key design principles:
1. Analyzes the user's request with FULL long-term memory (rolling summary + persistent facts +
   recent verbatim turns) so it accurately recalls details even after 200+ messages.
2. Detects when the user asks to simplify ("بسطلي / مش فاهم / explain simply"):
   - Skips redundant academic textbook re-lookups when simplifying an earlier answer.
   - Switches into Ultra-Simple Everyday Analogy Mode: strictly forbids repeating physics jargon
     (like "الحث المتبادل" / "mutual induction" / "magnetic flux" / "eddy currents") and instead
     uses vivid everyday analogies (wireless phone charger, water pressure regulator, car gearbox).
3. For non-technical clients (`user_role != "engineer"`):
   - ALWAYS explains concepts in warm, human, everyday language first — NO dry textbook definitions.
   - NEVER asks raw technical questions (vector group, BIL, ONAN/ONAF, %Z) — translates gaps into
     at most 3 simple, everyday facility/business questions.
   - Simultaneously maintains a rigorous `technical_brief` for the company's electrical engineers.
"""

from __future__ import annotations

import json
import logging
import re

from langchain_core.messages import HumanMessage, SystemMessage

from src.agentic_system.mcp_server import get_mcp_client
from src.agentic_system.persona import system_prompt as BASE_PERSONA

from .config import MAX_SUPERVISOR_ROUNDS
from .llm_router import MultiLLMFallbackClient, get_llm_router
from .state import MultiAgentState, SupervisorPlan, SupervisorSynthesis
from .workers import describe_workers_for_supervisor

logger = logging.getLogger(__name__)

_SIMPLIFY_REQUEST_RE = re.compile(
    r"(?:"
    r"بسط|أبسط|ابسط|مش\s+فاهم|ما\s*فهمت|مفهمتش|فهمني|وضح\s*أكتر|ببساطة|كلام\s+صعب|معقد"
    r"|يعني\s+(?:ايه|إيه)|بلاش\s+كلام\s+علمي|بالبلدي|زي\s+العامي"
    r"|\bsimplify\b|\bexplain\s+(?:simply|simpler|like\s+i'?m)\b|\beli5\b|\btoo\s+technical\b|\bdon'?t\s+understand\b|\bplain\s+english\b"
    r")",
    re.IGNORECASE,
)

_PURE_GREETING_RE = re.compile(
    r"^\s*(?:"
    r"(?:ال)?سلام\s+عليكم(?:\s+ورحمة\s+الله(?:\s+وبركاته)?)?"
    r"|أهلا(?:ً|\s+بيك|\s+وسهلا(?:ً)?)?|اهلا(?:\s+بيك|\s+وسهلا)?"
    r"|مرحبا(?:ً)?|صباح\s+(?:الخير|النور|الفل)|مساء\s+(?:الخير|النور|الفل)"
    r"|ازيك|إزيك|ازي\s+الحال|عامل\s+(?:ايه|إيه)|هاي|هلو|الو|ألو"
    r"|شكرا(?:ً)?|تسلم|متشكر|تمام|ماشي|اوكي|أوكي"
    r"|hi|hello|hey|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|ok(?:ay)?"
    r")[\s!؟?.,،]*$",
    re.IGNORECASE,
)


def _build_greeting_reply(text: str) -> str:
    low = text.strip().lower()
    is_ar = any("\u0600" <= ch <= "\u06ff" for ch in text)
    if not is_ar:
        if "thank" in low:
            return "You're welcome! Let me know whenever you need help with anything else."
        return "Hello! Welcome — how can I help you today?"
    if "سلام" in low:
        return "وعليكم السلام ورحمة الله وبركاته! أهلاً بيك، أقدر أساعدك في إيه النهارده؟"
    if any(k in low for k in ("شكر", "تسلم", "متشكر")):
        return "العفو يا فندم، تحت أمرك في أي وقت! لو احتجت أي حاجة تانية قولي فوراً."
    if any(k in low for k in ("صباح",)):
        return "صباح النور! أهلاً بيك، أقدر أساعدك في إيه النهارده؟"
    if any(k in low for k in ("مساء",)):
        return "مساء النور! أهلاً بيك، أقدر أساعدك في إيه النهارده؟"
    if any(k in low for k in ("تمام", "ماشي", "اوكي", "أوكي")):
        return "تمام، أنا جاهز معاك في أي وقت — قولي حابب نبدأ بإيه."
    return "أهلاً بيك! إزيك؟ أقدر أساعدك في إيه النهارده؟"


_CONCISE_REQUEST_RE = re.compile(
    r"(?:"
    r"مختصر|باختصار|بإيجاز|إيجاز|بسرعة|سريعا|سريعاً|في\s+سطر(?:ين)?|كلمتين|بايجاز|لخص|تلخيص|خلاصة"
    r"|\bbrief(?:ly)?\b|\bshort(?:er)?\b|\bconcise(?:ly)?\b|\bsummariz(?:e|ed)\b|\btl;?dr\b|\bin\s+(?:one|two|a\s+few)\s+(?:lines?|sentences?)\b"
    r")",
    re.IGNORECASE,
)


def detect_simplification_request(text: str) -> bool:
    return bool(_SIMPLIFY_REQUEST_RE.search(text or ""))


def detect_concise_request(text: str) -> bool:
    return bool(_CONCISE_REQUEST_RE.search(text or ""))


def build_memory_context_block(state: MultiAgentState) -> str:
    """Assemble O(1)-bounded memory context: Rolling Summary + Persistent Facts + Recent Turns."""
    parts: list[str] = []
    summary = (state.get("conversation_summary") or "").strip()
    facts = state.get("extracted_facts") or {}
    history = state.get("conversation_history") or []

    if summary:
        parts.append(f"=== LONG-TERM CONVERSATION SUMMARY (Earlier Turns) ===\n{summary}")
    if facts:
        parts.append(
            "=== PERSISTENT EXTRACTED CLIENT FACTS ===\n"
            + json.dumps(facts, ensure_ascii=False, indent=2)
        )
    if history:
        recent_lines = "\n".join(
            f"{m.get('role', 'user').upper()}: {m.get('content', '')}" for m in history[-6:]
        )
        parts.append(f"=== RECENT VERBATIM MESSAGES ===\n{recent_lines}")
    else:
        parts.append("=== RECENT VERBATIM MESSAGES ===\nNone (first message in conversation).")

    return "\n\n".join(parts)


def supervisor_plan_node(
    state: MultiAgentState,
    llm_router: MultiLLMFallbackClient | None = None,
) -> dict:
    """
    Supervisor Stage 1: Reason over the user's request + persistent memory & decompose into SubTasks.
    """
    router = llm_router or get_llm_router()
    worker_catalog = describe_workers_for_supervisor()
    user_request = state.get("user_request", "")
    user_role = state.get("user_role", "client")
    memory_block = build_memory_context_block(state)
    history = state.get("conversation_history") or []
    is_simplify = detect_simplification_request(user_request)
    is_concise = detect_concise_request(user_request)

    # Fast-path 0: Pure greeting / acknowledgment -> reply warmly & naturally with ZERO premature questions!
    if _PURE_GREETING_RE.match(user_request):
        greeting_reply = _build_greeting_reply(user_request)
        trace_entries = list(state.get("trace_log") or [])
        trace_entries.append(
            {
                "node": "supervisor_plan",
                "llm": "fast_path_greeting",
                "is_in_scope": True,
                "reasoning": "Pure greeting/politeness message -> warm natural reply with zero premature project questions.",
                "subtasks": [],
            }
        )
        return {
            "is_simplification_request": False,
            "plan": {"reasoning": "Pure greeting fast-path.", "is_in_scope": True, "subtasks": []},
            "pending_tasks": [],
            "decision": "final_answer",
            "client_reply": greeting_reply,
            "plain_language_questions": [],
            "technical_brief": {},
            "trace_log": trace_entries,
        }

    # Fast-path 1: if the user is asking to simplify or shorten an explanation from the previous turn
    # (short follow-up with no new project numbers/data), go straight to synthesis instead of re-fetching RAG!
    if (is_simplify or is_concise) and history and len(user_request) < 180 and not re.search(r"\d+\s*(?:kva|mva|kw|kv|ماكينة|مصنع)", user_request, re.IGNORECASE):
        trace_entries = list(state.get("trace_log") or [])
        trace_entries.append(
            {
                "node": "supervisor_plan",
                "llm": "fast_path_restyle",
                "is_in_scope": True,
                "is_simplification_request": is_simplify,
                "is_concise_request": is_concise,
                "reasoning": "User asked to simplify or shorten the previous answer -> skipping redundant RAG fetch to rewrite cleanly.",
                "subtasks": [],
            }
        )
        return {
            "is_simplification_request": is_simplify,
            "plan": {
                "reasoning": "Direct progressive simplification/concise rewrite without repeating prior answer.",
                "is_in_scope": True,
                "subtasks": [],
            },
            "pending_tasks": [],
            "round_count": int(state.get("round_count") or 0) + 1,
            "trace_log": trace_entries,
        }

    system_msg = (
        "You are the BI Supervisor & Orchestrator of a Transformer Manufacturing Multi-Agent System.\n"
        "Your job right now is REASONING and TASK DECOMPOSITION (do NOT answer the user yet unless off-topic).\n\n"
        f"Available Specialist ReAct Sub-Worker Agents:\n{worker_catalog}\n\n"
        "Rules:\n"
        "1. Scope check: We ONLY handle electrical engineering, power distribution, and transformer "
        "requirements/design/manufacturing workflows — INCLUDING follow-up questions referring back to earlier "
        "conversation details! If the request is totally unrelated (e.g. cooking, politics, medical advice, general coding), "
        "set `is_in_scope: false` and write a polite redirect in `off_topic_reply` in the user's language.\n"
        "2. Memory recall check: If the user is ONLY asking to recall something already clearly recorded in "
        "LONG-TERM CONVERSATION SUMMARY or PERSISTENT EXTRACTED CLIENT FACTS (with no new lookup or calculation needed), "
        "you may return an empty `subtasks: []` list so synthesis answers directly from verified memory.\n"
        "3. Smart decomposition: Break the request into 1 to 4 focused subtasks when research/calculation is needed:\n"
        "   - Pure conceptual/theory question (e.g., what is a transformer, cooling types, losses): 1 worker (`knowledge_engineer`).\n"
        "   - Factory/facility transformer sizing or specification request: ALWAYS dispatch a complete team:\n"
        "     * `requirements_analyst` (extract confirmed facts, infer transformer type/cooling/ambient derating/expansion margin, estimate typical connected load range if exact kW not given)\n"
        "     * `standards_researcher` (look up city/country utility MV grid voltage e.g. Egypt 11kV/22kV -> 400V 50Hz & applicable IEC 60076 clauses)\n"
        "     * `knowledge_engineer` (retrieve cooling class, ambient derating, vector group & design guidelines from local `fundamentals` textbooks)\n"
        "     * `calculation_engineer` (compute deterministic preliminary kVA rating, HV/LV full-load currents & standard IEC rating using client numbers OR clearly-labeled estimated industrial load range + expansion factor)\n"
        "   - Always pass key details from LONG-TERM SUMMARY / PERSISTENT FACTS inside each subtask's `context`.\n"
        "4. Respond with ONLY a valid JSON object matching this exact schema:\n"
        "{\n"
        '  "reasoning": "Brief clear reasoning about the problem and decomposition",\n'
        '  "is_in_scope": true,\n'
        '  "off_topic_reply": "",\n'
        '  "user_language": "Arabic or English",\n'
        '  "subtasks": [\n'
        '    {"task_id": "T1", "assigned_worker": "knowledge_engineer", "objective": "...", "context": "..."}\n'
        "  ]\n"
        "}"
    )

    human_msg = (
        f"User Role: {user_role}\n"
        f"{memory_block}\n\n"
        f"Current User Message:\n{user_request}"
    )

    plan, model_used = router.invoke_json(
        [SystemMessage(content=system_msg), HumanMessage(content=human_msg)],
        schema=SupervisorPlan,
    )

    # Record Supervisor's planning draft into the unified MCP Reasoning Scratchpad
    session_id = str(state.get("session_id") or "default")
    try:
        get_mcp_client().call_tool(
            "reasoning_sketchpad",
            {
                "session_id": f"{session_id}:supervisor",
                "thought_number": 1,
                "total_thoughts": 2,
                "stage": "problem_framing",
                "next_thought_needed": bool(plan.is_in_scope),
                "thought": (
                    f"[Supervisor Plan] {plan.reasoning} | "
                    f"Assigned subtasks: {[(t.task_id, t.assigned_worker) for t in plan.subtasks]}"
                ),
            },
        )
    except Exception as exc:
        logger.debug("Optional MCP scratchpad logging skipped in supervisor_plan: %s", exc)

    trace_entries = list(state.get("trace_log") or [])
    trace_entries.append(
        {
            "node": "supervisor_plan",
            "llm": model_used,
            "is_in_scope": plan.is_in_scope,
            "is_simplification_request": is_simplify,
            "reasoning": plan.reasoning,
            "subtasks": [t.model_dump() for t in plan.subtasks],
        }
    )

    if not plan.is_in_scope:
        return {
            "is_simplification_request": is_simplify,
            "plan": plan.model_dump(),
            "pending_tasks": [],
            "decision": "off_topic",
            "client_reply": plan.off_topic_reply
            or "عذراً، أنا مساعد متخصص فقط في متطلبات وتصميم المحولات الكهربائية والهندسة الكهربائية. كيف يمكنني مساعدتك بخصوص مشروعك الكهربائي؟",
            "plain_language_questions": [],
            "technical_brief": {},
            "trace_log": trace_entries,
        }

    tasks = [t.model_dump() for t in plan.subtasks]
    return {
        "is_simplification_request": is_simplify,
        "plan": plan.model_dump(),
        "pending_tasks": tasks,
        "round_count": int(state.get("round_count") or 0) + 1,
        "trace_log": trace_entries,
    }


def supervisor_synthesize_node(
    state: MultiAgentState,
    llm_router: MultiLLMFallbackClient | None = None,
) -> dict:
    """
    Supervisor Stage 2 (BI Decision Maker):
    Synthesizes verified WorkerReports + Long-Term Memory into an ultra-clear, human-friendly
    client reply (with real-world analogies when explaining concepts) plus a structured Technical Brief.
    """
    router = llm_router or get_llm_router()
    user_request = state.get("user_request", "")
    user_role = state.get("user_role", "client")
    is_simplify = bool(state.get("is_simplification_request")) or detect_simplification_request(user_request)
    is_concise = detect_concise_request(user_request)
    memory_block = build_memory_context_block(state)
    reports = state.get("worker_reports") or []
    round_count = int(state.get("round_count") or 1)
    can_redispatch = round_count < MAX_SUPERVISOR_ROUNDS and not is_simplify and not is_concise

    reports_json = json.dumps(reports, indent=2, ensure_ascii=False) if reports else "None (direct memory/simplification synthesis)."

    simplification_rules = ""
    if is_simplify:
        simplification_rules = (
            "\n=== ULTRA-SIMPLE PROGRESSIVE SIMPLIFICATION MODE (CRITICAL!) ===\n"
            "The user just told you they did NOT understand or asked you to simplify ('بسطلي / مش فاهم / simplify').\n"
            "1. STRICTLY FORBIDDEN to repeat academic physics terms from the previous turn! "
            "DO NOT use words like: 'الحث المتبادل', 'الفيض المغناطيسي', 'القوة الدافعة الكهربائية', "
            "'التيارات الدوامية', 'الممانعة', 'mutual induction', 'magnetic flux', 'electromagnetic induction', 'impedance'.\n"
            "2. Explain it like you are talking to a friend over coffee or a 12-year-old, using ONE concrete, "
            "vivid everyday life analogy:\n"
            "   - For how a transformer transfers electricity without touching: compare it to a **wireless phone charger (الشاحن اللاسلكي بتاع الموبايل)** "
            "     where you just place the phone next to the pad and power jumps across through an invisible magnetic push, without any metal wire touching!\n"
            "   - For raising/lowering voltage: compare it to a **water pressure regulator (محبس/منظم ضغط الميه)** or **car gearbox (فتيس العربية)** "
            "     that turns huge street-level electrical pressure into gentle, safe power that won't burn your home/factory machines.\n"
            "3. Keep it SHORT and crystal clear: 3 to 5 friendly conversational sentences maximum. ZERO formulas, ZERO textbook tone.\n"
            "4. End with one warm check-in like: 'وصلت الفكرة كده ولا تحب أوضح جزء معين أكتر؟'\n"
        )

    concise_rules = ""
    if is_concise:
        concise_rules = (
            "\n=== STRICT CONCISE / SHORT ANSWER MODE (MANDATORY!) ===\n"
            "The user explicitly asked for a SHORT / CONCISE answer ('بشكل مختصر / باختصار / في سطرين / brief').\n"
            "1. HARD LENGTH LIMIT: Reply in **2 to 3 short sentences maximum** (under 45 words total!).\n"
            "2. NO greeting filler ('أهلاً بك يا فندم، يسعدني...'), NO bullet-point essays, NO extra sections.\n"
            "3. Give ONLY the direct core answer in fresh, super-crisp everyday language.\n"
        )

    anti_repeat_rules = (
        "\n=== STRICT ANTI-COPY-PASTE RULE ===\n"
        "- Inspect the previous ASSISTANT message(s) in RECENT VERBATIM MESSAGES.\n"
        "- NEVER copy-paste, recycle, or repeat your earlier response verbatim!\n"
        "- If the user asks again or asks for a different angle/length (shorter, simpler, focused on benefit/purpose), "
        "write a COMPLETELY FRESH answer tailored specifically to what they just asked.\n"
    )

    client_communication_rules = (
        "=== CRITICAL CLIENT TRANSLATION & HUMAN EXPLANATION RULES (NON-TECHNICAL USER) ===\n"
        "The user is a REGULAR CLIENT / FACTORY OWNER with ZERO electrical engineering background.\n"
        "0. ROLE & VOICE (CRITICAL — NEVER FLIP PERSPECTIVE!):\n"
        "   - YOU are the company's AI Consultant (المساعد الذكي للسويدي إلكتريك) speaking TO the client (صاحب المصنع/المشروع).\n"
        "   - ALWAYS speak as 'إحنا / فريقنا الهندسي' addressing the client as 'يا فندم / مصنعك / طلبك'. NEVER speak as the client!\n"
        "   - NEVER call a client 'يا بشمهندس' / 'يا باشمهندس' / 'Engineer'! Address them politely as 'يا فندم' or 'أهلاً بك'.\n"
        "1. EXPLAINING CONCEPTS (NO DRY TEXTBOOK LANGUAGE!):\n"
        "   - NEVER drop dry academic phrases like 'قائم على مبدأ الحث المتبادل' or 'يتولد فيض مغناطيسي متغير' on a normal user!\n"
        "   - ALWAYS explain concepts using familiar everyday analogies (شاحن الموبايل، منظم ضغط الميه، فتيس العربية).\n"
        "   - Speak naturally in warm, clear Egyptian Arabic (if the user wrote in Arabic) or plain friendly English.\n"
        "   - Put ALL rigorous technical specs, voltages, kVA estimates, equations, and standards inside `technical_brief` for the engineer — NOT dumped into `client_reply`!\n"
        "2. WHEN TO ASK QUESTIONS vs WHEN NOT TO ASK (STRICT SUB-WORKER GAP RULE!):\n"
        "   - DO NOT ask questions by default! Asking questions is NOT mandatory.\n"
        "   - First inspect `missing_info_gaps` returned by the ReAct Sub-Workers.\n"
        "   - If the Sub-Workers returned `missing_info_gaps: []` — OR if the client already described their factory/business, general equipment, location/environment, and needs — choose `decision: 'final_answer'` and set `plain_language_questions: []`!\n"
        "     In that case, speaking as the company's consultant, warmly confirm in 3–4 clear everyday sentences:\n"
        "     (a) What we understood about their factory/project and operating conditions (e.g., plastic factory in 10th of Ramadan, outdoor hot room, 18h operation, planned expansion),\n"
        "     (b) The general non-technical direction we recommend (e.g., an outdoor heat-resistant transformer sized with room for their planned 2-machine expansion),\n"
        "     (c) That our engineering team now has the preliminary technical brief to review and finalize the exact design, and they can share any extra notes or photos here anytime — WITH ZERO QUESTIONS!\n"
        "   - ONLY choose `decision: 'ask_client'` when the Sub-Workers explicitly reported a genuine, blocking non-technical business gap (e.g., the client gave almost no description of what the place is or what equipment they run).\n"
        "3. STRICTLY BANNED TECHNICAL QUESTIONS FOR CLIENTS:\n"
        "   - Even when `decision == 'ask_client'`, NEVER EVER ask a client for:\n"
        "     * kW / kVA / MVA ratings or reading a machine 'Nameplate' / 'لوحة البيانات'\n"
        "     * Utility voltage levels ('11 ألف فولت ولا 22 ألف فولت' / '11kV vs 22kV')\n"
        "     * Redundancy architecture ('محول واحد ولا محولين أساسي واحتياطي')\n"
        "     * Vector group, BIL, ONAN/ONAF, %Z, OLTC, Power Factor, Ampere, or Hz\n"
        "   - Instead, translate any genuine blocking gap into AT MOST 1 to 2 ultra-simple everyday business questions ANY non-technical owner can answer effortlessly (e.g., 'المنتجات اللي المصنع بينتجها حجمها صغير ولا كبير؟' or 'المكان اللي هيتحط فيه المحول جوه المبنى ولا بره في الحوش؟'), and YOU translate their everyday answers into technical specs inside `technical_brief`!\n"
        "4. LONG-TERM MEMORY RECALL:\n"
        "   - Always check `LONG-TERM CONVERSATION SUMMARY` and `PERSISTENT EXTRACTED CLIENT FACTS` so you seamlessly remember what the user said 50 or 200 messages ago.\n"
        f"{anti_repeat_rules}"
        f"{concise_rules}"
        f"{simplification_rules}"
        if user_role != "engineer"
        else (
            "The user is an ELECTRICAL ENGINEER: use precise engineering terminology, equations, IEC/IEEE standards, and citations "
            "(unless they explicitly asked to simplify or keep it brief).\n"
            f"{anti_repeat_rules}"
            f"{concise_rules}"
            f"{simplification_rules}"
        )
    )

    system_msg = (
        f"{BASE_PERSONA}\n\n"
        "=== BI SUPERVISOR SYNTHESIS INSTRUCTIONS ===\n"
        f"{client_communication_rules}\n"
        "Decision rules:\n"
        "- Choose `decision: 'final_answer'` (with `plain_language_questions: []`) whenever:\n"
        "  (a) Sub-workers have NO genuine blocking non-technical `missing_info_gaps`, OR\n"
        "  (b) The client already described their facility/machines/environment well enough to hand off a preliminary Technical Brief to our engineers (technical details like exact kVA, 11kV vs 22kV, or redundancy are verified by the Engineer — NOT asked to the client!), OR\n"
        "  (c) Answering a conceptual question, simplifying a concept, or recalling earlier facts.\n"
        "- Choose `decision: 'ask_client'` ONLY when Sub-Workers explicitly report a genuine blocking non-technical business gap that cannot be inferred or left for engineer review — and ask at most 1–2 simple everyday questions.\n"
        + (
            "- Choose `decision: 'redispatch'` ONLY if workers missed a crucial lookup/calculation solvable without asking the user.\n"
            if can_redispatch
            else "- DO NOT choose 'redispatch'; choose 'ask_client' or 'final_answer'.\n"
        )
        + "\nAnti-hallucination rule: ONLY state facts supported by Worker Reports, Long-Term Memory, or standard electrical knowledge. "
        "Never invent prices, part numbers, or uncomputed numbers.\n\n"
        "Respond with ONLY a valid JSON object matching this exact schema:\n"
        "{\n"
        '  "decision": "final_answer | ask_client | redispatch",\n'
        '  "reasoning": "Brief BI reasoning",\n'
        '  "client_reply": "Warm, crystal-clear reply in the user\'s language.",\n'
        '  "plain_language_questions": ["Up to 3 everyday non-technical questions if decision==ask_client"],\n'
        '  "technical_brief": {\n'
        '    "confirmed_requirements": ["..."],\n'
        '    "inferred_engineering_specs": ["..."],\n'
        '    "missing_information": ["..."],\n'
        '    "calculations_and_equations": ["..."],\n'
        '    "sources": ["..."],\n'
        '    "risks_or_compatibility_flags": ["..."],\n'
        '    "next_step": "..."\n'
        "  },\n"
        '  "followup_subtasks": []\n'
        "}"
    )

    human_msg = (
        f"{memory_block}\n\n"
        f"Current User Message:\n{user_request}\n\n"
        f"Verified Reports from Specialist ReAct Sub-Workers:\n{reports_json}"
    )

    synthesis, model_used = router.invoke_json(
        [SystemMessage(content=system_msg), HumanMessage(content=human_msg)],
        schema=SupervisorSynthesis,
    )

    decision = synthesis.decision
    if decision == "redispatch" and (not can_redispatch or not synthesis.followup_subtasks):
        decision = "ask_client" if synthesis.plain_language_questions else "final_answer"

    # Record Supervisor's BI synthesis decision into the unified MCP Reasoning Scratchpad
    session_id = str(state.get("session_id") or "default")
    try:
        get_mcp_client().call_tool(
            "reasoning_sketchpad",
            {
                "session_id": f"{session_id}:supervisor",
                "thought_number": 2,
                "total_thoughts": 2,
                "stage": "synthesis",
                "next_thought_needed": decision == "redispatch",
                "thought": (
                    f"[Supervisor BI Decision: {decision}] {synthesis.reasoning} | "
                    f"SimplifyMode={is_simplify} | Questions={len(synthesis.plain_language_questions)}"
                ),
            },
        )
    except Exception as exc:
        logger.debug("Optional MCP scratchpad logging skipped in supervisor_synthesize: %s", exc)

    questions = synthesis.plain_language_questions[:3]
    client_reply = synthesis.client_reply.strip()
    if decision == "ask_client" and questions:
        if not any(q[:25] in client_reply for q in questions if len(q) >= 10):
            q_block = "\n".join(f"{idx}. {q}" for idx, q in enumerate(questions, 1))
            client_reply = f"{client_reply}\n\n{q_block}"

    trace_entries = list(state.get("trace_log") or [])
    trace_entries.append(
        {
            "node": "supervisor_synthesize",
            "llm": model_used,
            "decision": decision,
            "is_simplification_request": is_simplify,
            "reasoning": synthesis.reasoning,
            "questions_count": len(questions),
        }
    )

    update: dict = {
        "decision": decision,
        "client_reply": client_reply,
        "plain_language_questions": questions,
        "technical_brief": synthesis.technical_brief,
        "trace_log": trace_entries,
    }

    if decision == "redispatch":
        update["pending_tasks"] = [t.model_dump() for t in synthesis.followup_subtasks]
        update["round_count"] = round_count + 1
    else:
        update["pending_tasks"] = []

    return update
