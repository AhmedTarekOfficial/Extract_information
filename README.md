# Elsewedy Electric — AI Transformer Intelligence (VoltSpec)

An end-to-end **Multi-Agent AI & 3D CAD Engineering Platform** that automates electrical transformer specification, Bill of Materials (BOM) estimation, and parametric 3D CAD generation — turning a factory owner's plain everyday description into a reviewed Technical Brief, BOM, and interactive colored 3D B-Rep transformer model.

---

## Demo Video (Full Walkthrough — 1080p, Arabic Voiceover & Subtitles)

[![Watch Full 1080p Demo Video](docs/demo_preview.gif)](https://github.com/AhmedTarekOfficial/Extract_information/releases/download/v1.0.0/demo_elsewedy_ai_full_ar.mp4)

> **[▶ Watch / Download Full 6-Minute 1080p Demo Video (`demo_elsewedy_ai_full_ar.mp4`)](https://github.com/AhmedTarekOfficial/Extract_information/releases/download/v1.0.0/demo_elsewedy_ai_full_ar.mp4)**  
> Includes enhanced studio Arabic voiceover, real-time word-highlighted Arabic subtitles, live multi-turn AI Assistant, MCP Multi-Agent architecture, Engineer Technical Brief & BOM, and interactive **Zoo MCP Colored 3D CAD** (`Disassemble`, Blue Hover Part Inspector with `mm` dimensions, and `.STEP / .GLB / .KCL` exports).

![Platform Highlights — 6 Scenes](docs/demo_showcase.jpg)

---

## Core Architecture & Features

| Layer | Technology | Location |
|-------|------------|----------|
| **Backend API** | Python 3.12, FastAPI, SQLite (WAL), LangGraph | `src/` |
| **Multi-Agent Orchestrator** | BI Supervisor + 5 ReAct Sub-Workers, Groq ↔ Gemini Failover | `src/agentic_system/multi_agent/` |
| **Unified MCP Server + 3D CAD** | Official `mcp 2.x` + `zoo-mcp` (KCL → Colored `.GLB` / `.STEP`) | `src/agentic_system/mcp_server/` |
| **Multilingual RAG Knowledge Base** | ChromaDB (`fundamentals`), `intfloat/multilingual-e5-base` | `src/agentic_system/knowledge/Retrival/` |
| **Frontend Workspace** | React, Vite, Three.js (`GLTFLoader`, `OrbitControls`, `Raycaster`), KaTeX | `ELSEWEDY-ELECTRIC/` |

### Highlights
- **Strict Role-Isolated Workspaces:** Separate authenticated layouts for **Clients** (`/user-dashboard`, `/user/projects`, `/user/projects/new`, `/user/ai-assistant`) and **Engineers** (`/engineer/requests`, `/engineer/requests/:id`) backed by SQLite JWT auth.
- **BI Supervisor & ReAct Sub-Workers over MCP:**
  - `requirements_analyst`, `knowledge_engineer` (ChromaDB RAG), `standards_researcher` (Tavily live search), `calculation_engineer` (deterministic Python transformer calculator), and `cad_design_engineer` (Zoo MCP).
  - Speaks to non-technical clients in warm everyday language (with analogies and authentic KaTeX math rendering when asked), while syncing a complete 5-section **Read-Only 3D Technical Brief** directly to the Engineer Workbench.
- **Input, Tool & Output Guardrails:** Prompt-injection detection (deterministic rules + Groq Prompt Guard), high-voltage safety gate, secret/PII redaction, indirect tool-output sanitization, and non-technical client jargon auditing.
- **Persistent SQLite Memory & Rolling Context Summarization:** Remembers project facts cleanly across long multi-turn conversations (`db/agent_memory.db`).
- **Engineer Workbench & Interactive Colored 3D CAD:**
  - **AI-Managed Read-Only Technical Brief:** Engineers instruct the adjacent AI Agent to revise specs — the Agent updates the Technical Brief and BOM automatically in SQLite.
  - **BOM Materials:** IEC 60076 / 60076-11 component weights & specs with category filters and CSV export.
  - **Approve Brief → Automatic Zoo MCP 3D CAD:** Approving a brief triggers parametric colored KCL compilation (`.GLB`, `.STEP`, `.KCL`) with an interactive Three.js viewer supporting **Disassemble / Reassemble**, **Explode Slider**, **Blue Hover/Click Part Highlight (`EdgesGeometry`)**, and real **Component Inspector HUD** (`mm`).

---

## 1. Prerequisites

| Program | Version | Download |
|---------|---------|----------|
| **Python** | 3.12+ | https://www.python.org/downloads/ |
| **Node.js** | 20+ (includes `npm`) | https://nodejs.org/ |
| **Git** | Any | https://git-scm.com/downloads |

---

## 2. Clone & Configure Environment

```bash
git clone https://github.com/AhmedTarekOfficial/Extract_information.git
cd Extract_information
cp .env.example .env
```

Fill in your API keys inside `.env` (never commit `.env`):
- `GROQ_API_KEY` and/or `GEMINI_API_KEY` (Multi-LLM fallback chain)
- `TAVILY_API_KEY` (Live IEC/grid research)
- `ZOO_API_KEY` (Zoo MCP 3D CAD engine)

---

## 3. Run the Backend (Terminal 1)

### Linux / macOS
```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python db/init_db.py
uvicorn src.main:app --reload
```

### Windows (PowerShell)
```powershell
python -m venv venv
venv\Scripts\Activate.ps1
pip install -r requirements.txt
python db\init_db.py
uvicorn src.main:app --reload
```

Backend runs on **http://127.0.0.1:8000** (Swagger Docs: http://127.0.0.1:8000/docs).

---

## 4. Run the Frontend (Terminal 2)

```bash
cd ELSEWEDY-ELECTRIC
npm install
npm run dev
```

Frontend runs on **http://localhost:5173**.

---

## 5. Rebuild the RAG Knowledge Base (Optional)

Place your transformer engineering PDFs inside `src/agentic_system/knowledge/books/`, then run:

```bash
python -m src.agentic_system.knowledge.Retrival.pipeline
```

This extracts chapters/sections, preserves equations & tables, embeds chunks with `intfloat/multilingual-e5-base`, and populates the local ChromaDB `fundamentals` collection.

---

## 6. Project Structure

```text
Extract_information/
├── db/
│   ├── schema.sql                       # SQLite schema
│   ├── init_db.py                       # Database initializer
│   └── cad_models/                      # Saved Zoo MCP .glb / .step / .kcl outputs
├── docs/
│   ├── demo_preview.gif                 # Inline README demo highlight GIF
│   └── demo_showcase.jpg                # 6-scene visual platform overview
├── ELSEWEDY-ELECTRIC/                   # Active React + Vite + Three.js frontend
│   └── src/
│       ├── pages/                       # Client & Engineer pages
│       └── components/                  # Dashboard, 3D Donut, Engineer & CAD Viewer
├── src/
│   ├── main.py                          # FastAPI entrypoint
│   ├── database.py                      # SQLite WAL helper
│   ├── auth_deps.py                     # JWT Bearer auth dependencies
│   ├── routes/                          # Auth, Workspace (BOM/CAD/Brief), Multi-Agent
│   └── agentic_system/
│       ├── multi_agent/                 # BI Supervisor, ReAct Workers, Guardrails, Memory
│       ├── mcp_server/                  # Unified MCP server + Zoo MCP CAD client
│       └── knowledge/Retrival/          # Modular RAG ingestion & ChromaDB store
├── .env.example                         # Environment variable template
└── requirements.txt                     # Python dependencies
```
