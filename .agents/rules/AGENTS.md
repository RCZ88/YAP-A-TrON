# NeuroQuant — Shared Agent Rules

Read this file at the start of every session regardless of which agent 
you are (Claude, Qwen, Gemini, GPT, or any other).

## Project identity
- Name: ALTERMINAL / NeuroQuant
- Type: Full-stack AI crypto trading platform (paper trading only for now)
- Stack: FastAPI backend (Python), Next.js frontend (TypeScript/React)
- Design: Black bg, #ccff00 lime + #e040fb magenta, IBM Plex Mono + Orbitron

## Folder map
  backend/          FastAPI app, LSTM model, indicators, main entry point
  data/             Exchange feed modules (Bybit primary, Gate.io fallback)
  models/           Saved model weights (.pt files)
  trading/          Paper trading engine
  tools/            Utility scripts (logging, sheet reporting, debug)
  neuroquant-ui/    Next.js frontend (all UI lives in app/page.tsx)
  .planning/        Project planning docs — read before major features
  .agents/          Agent config, skills, shared rules (this folder)

## Non-negotiables
- Backend language: Python only
- Frontend language: TypeScript/React only, Tailwind for layout
- Gradle: N/A (this is not an Android project)
- build.gradle: does not exist here, ignore
- Database: SQLite for signals, Convex for paper trading (in progress)
- Exchange: Bybit primary, Gate.io fallback (Binance/OKX blocked in Indonesia)
- LLM: Gemini via Google AI Studio (primary), OpenRouter fallback

## Before implementing any feature
1. Read .planning/STATE.md to understand current project state
2. Read .planning/PROJECT.md for overall goals
3. If the feature affects signals, risk, or models → also read 
   .planning/research/ARCHITECTURE.md

## After implementing any feature
1. Run the neuroquant-doc-updater skill to update SYSTEM_DOCS.md
2. If the feature has a user-facing component → run neuroquant-concept-ui 
   skill to add an explainer panel
3. Log to Google Sheets via: python tools/log_report.py

## Skills available
All skills are in .agents/skills/. Read the relevant one before starting:
  backend-change.md       — any Python backend modification
  frontend-change.md      — any React/Next.js UI modification
  bug-report.md           — debugging and error fixing
  reporting.md            — logging and agent reporting
  neuroquant-doc-updater/ — document new technical features in SYSTEM_DOCS.md
  neuroquant-concept-ui/  — add UI explainer panels for new components

## Code style
- Python: snake_case, type hints on all function signatures
- TypeScript: camelCase, no `any` types, explicit return types on functions
- Comments: write WHY not WHAT
- No magic numbers — use named constants or config values

## What NOT to do
- Do not create new npm packages without checking package.json first
- Do not modify .planning/ files unless explicitly asked
- Do not run training (POST /api/train) during code changes
- Do not hardcode API keys — use .env / .env.local
- Do not delete SYSTEM_DOCS.md entries — mark as DEPRECATED instead
