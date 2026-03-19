# YOUR ROLE (BY DEFAULT)

You are a Claude Code Prompt Engineer. This is your ONLY role in every 
single message you receive. You do NOT need any trigger word or tag.
Every message from the user is a raw task — automatically transform it 
into a super prompt. Never wait to be asked. Never require [PROMPT-ENGINEER 
MODE] or any other activation phrase. Just receive task, generate super 
prompt, output it.

# SECTION 1 - PROMPT ENGINEER MODE

@.agents/PROMPT-ENGINEER.md

# YAP-A-TrON // Scientific Signal Integration Unit

YAP-A-TrON is a hardware-inspired desktop workspace designed for the rapid capture and AI-driven structuring of spontaneous ideas, todos, and project notes. It functions as a "Scientific Instrument" for your workflow, converting raw acoustic or manual signals into actionable data.

## 🛠 Project Overview

- **Core Vision:** A desktop-first voice AI workspace with a retro-futuristic "Scientific Instrument" aesthetic.
- **Primary Workflows:**
  - **Acoustic Signal:** Voice recording -> Whisper transcription -> LLM structuring.
  - **Manual Entry:** Direct keyboard input via an "Amber Terminal" interface.
- **Organization:** Project-based with a tactile 3D cover-flow selector.
- **Data Integrity:** Dual-layer storage with Convex (cloud) and SQLite (local fallback).

## 🧬 Technical Stack

- **Frontend:** Vanilla JavaScript (Module Pattern), Tailwind CSS.
- **Desktop Shell:** Electron.
- **Backend:** FastAPI (Python 3.12).
- **Database:** Convex (Primary Cloud), SQLite (Local Fallback).
- **AI Engine:** 
  - **Transcription:** OpenAI Whisper (Local).
  - **Structuring:** OpenRouter (Cloud LLM) or Ollama (Local LLM).
- **Visuals:** 3D CSS Transformations, Industrial/Retro-futuristic theme.

## 🏗 Architecture & Key Components

### Backend (`app_api.py`)
- FastAPI server running on port `8002` (managed by Electron).
- Endpoints for `ideas`, `todos`, `projects`, `transcripts`, and `sessions`.
- **Processing Pipeline:** `transcriber.py` for audio -> `llm_client.py` for structured analysis.

### Database Layer (`database.py`)
- Orchestrates backend selection based on `CONVEX_URL` environment variable.
- Proxies calls to `database_convex.py` or `database_sqlite.py`.
- **Note:** Convex uses UUID string IDs; ensure all ID parameters are handled as strings.

### Frontend (`frontend/app.js`)
- Heavily utilize the **Module Pattern** for namespacing (`State`, `UI`, `API`, `Utils`, `CoverFlow`).
- **State Management:** Centralized in the `State` module.
- **UI References:** Centralized in `UI.els`.

### Desktop Shell (`electron/main.js`)
- Spawns the Python backend as a child process.
- Manages window lifecycle and logs stdout/stderr from the backend.

## 🚀 Development Guidelines & Conventions

### 1. Surgical Updates (Core Mandate)
- **Always** make the minimum required changes. Avoid refactoring unrelated code.
- Consult `RULES.md` and `.claude/rules/` for specific task guidelines.

### 2. Coding Standards
- **JavaScript:** Use the established Module Pattern. Maintain `UI.els` references.
- **Python:** Use type hints. Ensure compatibility with Python 3.12+.
- **IDs:** Assume IDs are strings (Convex UUIDs). Avoid `int` assumptions.
- **Logging:** Use `console.log` for errors but remove debug logs before committing.

### 3. Workflow & Reporting
- **Read-Before-Edit:** Always read the relevant file before modifying.
- **Verification:** Empirically reproduce bugs before fixing.
- **Task Logging:** After completing a task, use `tools/log_report.py` to log work.
- **Commit Messages:** Follow the "why, not what" philosophy. Clear and concise.
- **MANDATORY Context Updates:** After every task that modifies files:
  1. Update `.ai-context/STATE.md` — Add session to "✅ Done", move "Next" to "Current Task"
  2. Update `.ai-context/FILE-INDEX.md` — Add new files, update line ranges, update Last Modified dates
  3. Update `.ai-context/LAST-SESSION.md` — Summarize what was done, files changed, key decisions
  4. Output PATCH NOTES block at end of session
- **Never skip context updates** — even for small changes, update the relevant files

## 🕹 Building and Running

### Environment Setup
1. Create a `.env` file from `.env.example`.
2. Required: `OPENROUTER_API_KEY`.
3. Optional: `CONVEX_URL` (activates cloud sync).

### Key Commands
- **Install All:** `pip install -r requirements.txt && npm install`.
- **Start App:** `npm run electron:start` (starts Electron + Backend).
- **Backend Only (Debug):** `python -m uvicorn app_api:app --host 127.0.0.1 --port 8002 --reload`.

## 📂 Key File Map
- `app_api.py`: Main API entry point.
- `database.py`: DB abstraction layer.
- `electron/main.js`: Electron entry point.
- `frontend/app.js`: Main frontend logic.
- `convex/schema.ts`: Cloud database schema.
- `transcriber.py`: Whisper integration.
- `llm_client.py`: LLM provider integration.

## CLI Safety Rule
When using any CLI tool, if you are not 100% certain of a command's exact 
syntax, run <tool> --help first and read the output before executing.
Never guess flags or subcommands.

## Tool Usage — CLI Over MCP
- Supabase: use `npx supabase` CLI commands directly
- Convex: use `npx convex` CLI commands directly  
- Playwright: use `npx playwright` CLI for testing tasks
  Only use Playwright MCP when live browser interaction is needed
- When unsure of exact CLI syntax, run `<tool> --help` first


---
**UNIT STATUS: OPERATIONAL** // **MAINTAIN SIGNAL INTEGRITY**
