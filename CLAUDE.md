# YAP-A-TrON — Claude Agent Context

## Agent Infrastructure

### Context Files (read these at session start)
- `.ai-context/STATE.md` — current task, what's done, what's next
- `.ai-context/STACK.md` — full tech stack, forbidden dirs, critical rules
- `.ai-context/GLOSSARY.md` — component names, terms, agent names
- `.ai-context/LAST-SESSION.md` — what happened last session
- `.ai-context/FILE-INDEX.md` — exact file paths and line ranges for the entire codebase

### Skills (invoke when relevant)
- `.agents/skills/neuroquant-doc-updater/SKILL.md` — run FIRST before editing any documented component
- `.agents/skills/neuroquant-concept-ui/SKILL.md` — when adding any new algorithm or UI component users need to understand

### Workflow
- After completing any major task, output PATCH NOTES in the format defined in `.agents/POST-TASK-UPDATER.md`
- Do NOT read all context files every session — only read what's relevant to the current task
- FILE-INDEX.md has line numbers — use them instead of reading full files
- **DO NOT update context files yourself** — this wastes tokens. Instead, output detailed change instructions for other agents (Qwen/Gemini) to execute.
- **Context Change Report** (output at end of session, DO NOT execute):
  1. `STATE.md` changes needed — specify exact sections to update ("Done", "Current Task", "Active Files")
  2. `FILE-INDEX.md` changes needed — list new files with line ranges, updated Last Modified dates
  3. `LAST-SESSION.md` changes needed — provide summary text to append
  4. Output PATCH NOTES block at end of session
- **Other agents (Qwen/Gemini) will execute** the context file updates based on your report
- **Never skip the report** — even for small changes, document what needs updating

## Stack
- **Backend**: FastAPI (Python 3.12+), SQLite
- **AI Engine**: OpenAI Whisper (transcription), OpenRouter API (LLM)
- **Frontend**: Vanilla JavaScript (Module Pattern), Tailwind CSS
- **Desktop Shell**: Electron

## Rules
- Read RULES.md before making any changes
- Make surgical edits only — do not refactor unrelated code
- After every task, log to Google Sheets using tools/log_report.py
- Report format: DONE / CHANGED / BLOCKED / ASSUMPTIONS

## Recent Features (2026-03-09)
- **Transcript Management**:
  - Expandable transcript content (Show more/Show less for >500 chars)
  - Manual session assignment from transcripts (no AI re-processing required)
  - Project filtering in transcripts view
  - New endpoint: `POST /api/v1/transcripts/{id}/assign-to-session`
  - New DB function: `create_raw_session_from_transcript()`

## Agent Log
Sheet: https://docs.google.com/spreadsheets/d/1YISwmjLe03YsvtBmC_A5mKtw7QmpabNxJlCnfOILuQI/edit#gid=0
Script: tools/log_report.py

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

## Skills
See skills/ directory for task-specific guidelines
