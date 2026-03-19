# PROJECT.md – Vision & Constraints

## 1. Vision

**High-level vision:** Desktop-first voice AI workspace for rapid capture and AI-driven structuring of spontaneous ideas, todos, and project notes. Functions as a "Scientific Instrument" for workflow management.

**Primary goals:**
- Voice recording with Whisper transcription → LLM-processed structured output
- Manual text entry terminal for keyboard-only data capture
- Project-based organization with 3D cover-flow selector
- Convex-backed cloud sync for future multi-user account system

**Non-goals:**
- Real-time collaboration (future phase)
- Mobile apps (future phase)
- Complex migration tooling (Convex handles sync)

## 2. Target users & use cases

**Primary user:** Developer/creator capturing spontaneous thoughts during workflow

**Use cases:**
- Voice memo → AI-structured todos/ideas in 10 seconds
- Manual text dump → categorized project notes
- Session review → extract actionable items from transcripts
- **Transcript management** → Expand long transcripts, manually assign to projects as sessions

## 3. Constraints & priorities

**Technical constraints:**
- Convex database (UUID string IDs everywhere)
- FastAPI backend (Python 3.12+)
- Electron desktop shell
- Frontend: Vanilla JS (open to improvements)

**Priority order:**
1. Signal integrity (data must not be lost)
2. Speed of capture (minimal friction)
3. Visual polish (retro-industrial theme)
4. Future multi-user sync architecture

## 4. Architectural direction

**Backend:**
- FastAPI with router-based structure (`routers/*.py`)
- Convex as primary database (SQLite removed)
- All ID parameters typed as `str` (Convex UUIDs)
- Lazy loading: lists show minimal data, detail views fetch full data

**Frontend:**
- Module pattern for namespacing (`State`, `UI`, `API`, etc.)
- Utility functions for repeated patterns (e.g., `getId(p)` returns `p.id || p._id`)
- Console logging for debugging (no debug statements committed)

**Data flow:**
```
Electron UI → FastAPI → Convex Cloud
     ↓
Local FastAPI auto-spawn on port 8002
```

## 5. AI interaction preferences (project-specific)

**Do:**
- Fix ID mismatches silently (string vs int, `id` vs `_id`)
- Create utility functions for repeated patterns (>3 occurrences)
- Add console.log for errors (browser + uvicorn terminal)
- Ask before: changing UI layout, removing features, architectural refactors
- Lazy load data (minimal in lists, full on detail view)

**Don't:**
- Leave debug console.log statements in PRs
- Add migration scripts (Convex handles schema)
- Cascade delete sessions→todos/ideas (future settings feature)
- Assume int IDs (Convex uses UUID strings)

**Never again:**
- Type hints mismatched with actual data (e.g., `project_id: int` when Convex returns `str`)
- UI elements without `UI.els` references
- Functions called with `undefined` IDs (add guards)
- Quick actions triggering full LLM processing (direct DB write for simple adds)
