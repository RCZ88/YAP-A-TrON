# LOGFORGE WORKFLOW REFERENCE
## Claude Code Supercharging Infrastructure
**Version:** 1.0 | **Author:** Clement | **Purpose:** Full system design reference for the prompt engineering + context management pipeline

---

## TABLE OF CONTENTS
1. [System Overview](#system-overview)
2. [The Philosophy](#the-philosophy)
3. [Roles of Each Agent](#roles-of-each-agent)
4. [The Two-Loop Workflow](#the-two-loop-workflow)
5. [File Structure](#file-structure)
6. [Step-by-Step Workflow (With Examples)](#step-by-step-workflow)
7. [The Prompt Engineering Process (How Supporting Agents Transform Prompts)](#prompt-engineering-process)
8. [The Post-Task Update Loop](#post-task-update-loop)
9. [When to Use Which Claude Code Feature](#when-to-use-which-feature)
10. [Quota Management Strategy](#quota-management-strategy)
11. [Anti-Patterns to Avoid](#anti-patterns-to-avoid)

---

## 1. SYSTEM OVERVIEW

This system is a **two-layer AI infrastructure**:

- **Layer 1 — Supporting Agents** (Gemini CLI, Qwen CLI, Codex, Kilo Code): Their ONLY job is to transform your raw idea into a surgical, efficient, Claude Code-optimized prompt. They never touch code directly.
- **Layer 2 — Claude Code**: The executor. Receives the supercharged prompt and does the actual work. Every Claude Code token is spent on execution, not on figuring out what you want.

**The result:** Claude Code operates at peak efficiency because it never wastes context on exploration, clarification, or figuring out file structure — all of that is pre-solved by the supporting agents before Claude Code even starts.

```
YOU (raw idea)
      ↓
SUPPORTING AGENT (Gemini/Qwen/Codex/Kilo)
  reads: .ai-context/ + FILE-INDEX.md + available skills
  outputs: SUPER PROMPT with file refs, line numbers, skill calls
      ↓
CLAUDE CODE (executor)
  reads: CLAUDE.md + super prompt
  executes: surgical, targeted, no exploration needed
      ↓
POST-TASK UPDATE
  Claude Code outputs: PATCH NOTES
      ↓
SUPPORTING AGENT
  updates: .ai-context/ STATE.md, LAST-SESSION.md, FILE-INDEX.md
```

---

## 2. THE PHILOSOPHY

### Context is currency. Never spend it on figuring out what already exists.

Every token Claude Code uses to *explore* your codebase is a token not spent on *building*. The supporting agent does all the exploration cheaply (they're either free or very cheap per token) so Claude Code gets a map, not a mystery.

### Three principles:
1. **Precision over exploration** — Claude Code should be told *exactly* which file and line to touch, not asked to find it.
2. **Skills over reinvention** — if a skill exists for the task, it must be invoked. Skills save 40-80% of output tokens on complex tasks.
3. **Subagents for isolation** — research, verification, and parallel workstreams go to subagents. Main session stays clean for implementation.

---

## 3. ROLES OF EACH AGENT

| Agent | Role | When to Use |
|---|---|---|
| **Claude Code** | Main executor. Codes, edits, builds. | Always the final executor |
| **Gemini CLI** | Prompt engineer. Large context, good at summarizing codebases. | Best for large file analysis and prompt generation |
| **Qwen CLI** | Prompt engineer + backup executor. Fast and cheap. | Daily driver when Claude Code quota is low |
| **Codex CLI** | Focused coding tasks. Good at targeted fixes. | When you need a second opinion on a specific bug |
| **Kilo Code (Gemini Flash)** | Fast, cheap prompt engineering and scaffolding. | Speed tasks, boilerplate generation prompts |

**IMPORTANT:** Supporting agents should NEVER directly edit production code in your project. Their output is always either: (a) a super prompt for Claude Code, or (b) a markdown update for `.ai-context/`.

---

## 4. THE TWO-LOOP WORKFLOW

### Loop A — The Forward Loop (You → Supporting Agent → Claude Code)
Triggered when: you have a task to do.

```
1. You write raw prompt to supporting agent
2. Supporting agent reads context files + FILE-INDEX.md
3. Supporting agent outputs: SUPER PROMPT (ready to paste into Claude Code)
4. You paste super prompt into Claude Code
5. Claude Code executes
```

### Loop B — The Backward Loop (Claude Code → Supporting Agent → Context Update)
Triggered when: Claude Code finishes a major change.

```
1. Claude Code outputs PATCH NOTES (structured summary of what changed)
2. You paste PATCH NOTES into supporting agent
3. Supporting agent updates: STATE.md, LAST-SESSION.md, FILE-INDEX.md
4. Context files are now accurate for next session
```

These two loops together ensure the environment stays accurate and Claude Code always has surgical-precision prompts.

---

## 5. FILE STRUCTURE

```
project-root/
│
├── CLAUDE.md                          ← Claude Code's auto-loaded instructions (symlink to .ai-context/AGENT.md)
│
├── .ai-context/                       ← The living brain of the project
│   ├── AGENT.md                       ← Master instructions for Claude Code (same as CLAUDE.md)
│   ├── STATE.md                       ← Current task, what's done, what's next (updated every session)
│   ├── STACK.md                       ← Full tech stack, forbidden dirs, env vars, model config
│   ├── GLOSSARY.md                    ← Project-specific terms, acronyms, component names
│   ├── LAST-SESSION.md                ← Previous session summary (Claude Code writes this)
│   └── FILE-INDEX.md                  ← *** THE KEY FILE *** Maps files to purpose + key line ranges
│
├── .agents/                           ← Agent infrastructure
│   ├── PROMPT-ENGINEER.md             ← The skill/system prompt used by supporting agents (THIS FILE)
│   ├── POST-TASK-UPDATER.md           ← Instructions for supporting agents to process PATCH NOTES
│   └── skills/                        ← Project-specific skills (symlinked or copied from .claude/skills)
│       ├── neuroquant-doc-updater/
│       └── neuroquant-concept-ui/
│
└── .claude/                           ← Claude Code internal config
    ├── settings.local.json
    └── agents/                        ← Custom subagent definitions
        ├── researcher.md
        └── updater.md
```

### The FILE-INDEX.md — Most Important File

This is what makes the whole system work. It's a living map of your codebase that the supporting agent reads to know exactly where everything is. Format:

```markdown
# FILE INDEX
Last updated: 2025-03-11

## Core Files
| File | Purpose | Key Lines | Last Modified |
|------|---------|-----------|---------------|
| src/trading/engine.ts | Main trading loop, order execution | 45-120 (core loop), 200-250 (risk logic) | 2025-03-10 |
| src/trading/pnl.ts | PnL tracking, position state machine | 30-80 (state machine) | 2025-03-11 |
| src/auth/index.ts | Auth, token refresh | 15-40 (refresh logic) | 2025-03-01 |

## Component Map
| Component | File | Props/Interface at line |
|-----------|------|------------------------|
| ModelInfoPanel | src/components/ModelInfo.tsx | 1-30 |
| SignalOverlay | src/components/signals/Overlay.tsx | 1-25 |
```

---

## 6. STEP-BY-STEP WORKFLOW (WITH EXAMPLES)

### Example A — Fixing a Bug

**You (raw):** "the pnl tracker breaks when i do a partial close"

**Step 1 — Paste to supporting agent with this prefix:**
```
[PROMPT-ENGINEER MODE]
Raw task: "the pnl tracker breaks when i do a partial close"
Read: .ai-context/STATE.md, .ai-context/FILE-INDEX.md
Generate a super prompt for Claude Code.
```

**Step 2 — Supporting agent outputs something like:**
```
[TASK: Bug Fix — PnL Partial Close]
[SKILL: none required]
[MODE: Single-threaded, direct fix]

File: src/trading/pnl.ts
Focus: Lines 30-80 (state machine), specifically the partial close branch

The partial close handler at ~line 55 likely fails to update position.remaining
before recalculating unrealized PnL. Read lines 50-70 carefully.

Steps:
1. Read src/trading/pnl.ts lines 30-80
2. Identify where partial close reduces position size
3. Verify position.remaining is updated BEFORE pnl recalc
4. Fix the ordering issue
5. Do NOT touch lines outside 30-80 unless the bug root is elsewhere

Output: corrected function only. Then output PATCH NOTES in format:
[PATCH NOTES]
- Changed: <file>:<lines>
- What changed: <description>
- Downstream effects: <any files that import this>
```

**Step 3 — Paste that into Claude Code. Done.**

---

### Example B — New Feature (Multi-file)

**You (raw):** "add an AI signals overlay to the chart"

**Supporting agent reads FILE-INDEX.md, sees chart component location, signals types in GLOSSARY.md, and outputs:**
```
[TASK: Feature — AI Signals Overlay]
[SKILL: neuroquant-concept-ui — invoke for the explainer panel]
[MODE: Subagents recommended — parallel research + build]

Subagent A (Research):
  Read: src/components/chart/Chart.tsx (full file)
  Read: src/types/signals.ts lines 1-50
  Report: existing overlay hook points, signal data shape

Subagent B (Build):
  Wait for Subagent A summary
  Create: src/components/signals/Overlay.tsx
  Follow: neuroquant-concept-ui skill for CollapsibleExplainer panel
  Reference: existing pattern at src/components/ModelInfo.tsx lines 1-40

Main session after subagents:
  Wire overlay into Chart.tsx using hook points reported by Subagent A
  DO NOT re-read Chart.tsx in main session (Subagent A summary is sufficient)

Output PATCH NOTES when done.
```

---

## 7. THE PROMPT ENGINEERING PROCESS

### What makes a super prompt "super":

| Element | Why It Matters | Token Savings |
|---------|---------------|---------------|
| Exact file paths | No exploration needed | ~500-2000 tokens |
| Line number ranges | No full-file reads | ~1000-5000 tokens |
| Skill invocation call | Skill loads only when needed, replaces verbose instructions | ~2000-8000 tokens |
| Subagent assignment | Isolates research context from build context | ~5000-20000 tokens |
| Forbidden scope | Claude stops when done, doesn't gold-plate | ~500-2000 tokens |
| PATCH NOTES instruction | Structures output for backward loop | ~0 tokens cost, enables automation |

### The supporting agent's checklist (embedded in PROMPT-ENGINEER.md):
1. Read FILE-INDEX.md — find exact files and lines relevant to task
2. Read STATE.md — understand current context and what's in progress
3. Check available skills — does any skill apply to this task?
4. Classify task complexity — simple (direct), medium (plan mode), complex (subagents)
5. Determine subagent split — what can be parallelized?
6. Write super prompt with: file refs, line ranges, skill calls, forbidden scope, PATCH NOTES instruction

---

## 8. THE POST-TASK UPDATE LOOP

After any major Claude Code session, run the backward loop.

### What Claude Code outputs (PATCH NOTES format):
```
[PATCH NOTES]
Session: 2025-03-11
Changed files:
- src/trading/pnl.ts lines 50-70: fixed partial close ordering
- src/trading/engine.ts lines 200-210: updated to call new pnl signature

New files:
- src/components/signals/Overlay.tsx: AI signals overlay component

Deleted: none

Downstream: anything importing pnl.ts needs to check partial close behavior
Next: wire Overlay.tsx into Chart.tsx
```

### Supporting agent then runs POST-TASK-UPDATER.md instructions:
1. Update FILE-INDEX.md — change line ranges for modified files, add new files
2. Update STATE.md — mark task done, update "next" section
3. Update LAST-SESSION.md — full session summary
4. Update GLOSSARY.md — if any new terms/components were introduced

**This keeps the context environment always accurate for the next session.**

---

## 9. WHEN TO USE WHICH CLAUDE CODE FEATURE

| Situation | Feature | Why |
|-----------|---------|-----|
| Complex architecture / multi-file design | Subagents | Parallel context, clean main session |
| Before any expensive operation | Plan Mode (Shift+Tab) | Catch mistakes before they cost tokens |
| Simple bug, single file | Direct, no subagents | Subagents cost 3-4x tokens, not worth it here |
| Repetitive structured output | Skill | Replaces 2000-8000 tokens of instructions |
| Context hitting 70% | /compact | Preserves thread, saves context |
| Switching tasks entirely | /clear | Full reset, don't carry stale context |
| Check token burn | /cost + /context | Know before you hit the wall |
| Complex reasoning needed | Extended thinking (ultrathink) | Costs more but solves things 1st try |

---

## 10. QUOTA MANAGEMENT STRATEGY

Given your setup (Claude Code GLM plan, Ollama fallback, Gemini/Qwen daily drivers):

### Tier 1 — Claude Code (GLM Plan, days 1-4)
- Use for: all major implementation tasks
- Use Plan Mode liberally — it's input tokens only, much cheaper
- Run /cost every 2-3 tasks
- PATCH NOTES at end of every session

### Tier 2 — Ollama/Qwen3:480b (days 4-5 fallback)
- Use for: anything that doesn't require Claude's specific instruction-following
- Still use PROMPT-ENGINEER.md to generate prompts (feed to Claude Code next session)
- Use for: updating .ai-context/ files, generating context, reviewing logic

### Tier 3 — Gemini CLI / Qwen CLI (daily drivers when Claude Code is out)
- Primary role: prompt engineering (generating super prompts for next Claude Code session)
- Secondary role: code review, debugging with verbal output (no direct edits)
- Kilo Code (Gemini Flash): fast scaffolding, FILE-INDEX.md updates, boilerplate

### The "Save Shots" Rule:
When Claude Code quota is running low, switch to prompt-only mode:
- Use supporting agents to generate and QUEUE super prompts in a `prompts-queue/` folder
- When Claude Code resets, blast through the queue efficiently

---

## 11. ANTI-PATTERNS TO AVOID

| Anti-pattern | Why It Hurts | Fix |
|---|---|---|
| Pasting entire files into context | Costs 5000-20000 tokens per file | Use FILE-INDEX.md line references instead |
| "Fix everything in the project" | Claude explores everything, no focus | One task, one session |
| Skipping PATCH NOTES | FILE-INDEX.md goes stale, next session wastes tokens re-exploring | Always end with PATCH NOTES |
| Using subagents for single-file tasks | 3-4x token cost for no benefit | Subagents only for parallel/isolated tasks |
| Letting supporting agents edit code | Pollutes your environment, creates inconsistencies | Supporting agents output prompts ONLY |
| Ignoring /compact | Session dies mid-task from context overflow | /compact at 70%, /clear between tasks |
| Keeping all MCPs active | Each MCP adds tool definitions to system prompt silently | Disable unused MCPs per session |

---

*LOGFORGE Infrastructure — Maintained by Clement | Update this doc when workflow changes significantly*
