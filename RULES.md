# Rules

- Surgical edits only: change the minimum needed, nothing else
- Never refactor code outside the scope of the current task
- Never rename variables, functions, or files unless explicitly asked
- Always read the relevant file before editing it
- Always log completed work using tools/log_report.py
- If blocked, log the blocker and stop — do not guess
- Report format must be:
  - DONE: what was completed
  - CHANGED: filename — what changed and why
  - BLOCKED: anything not done and why
  - ASSUMPTIONS: gaps you filled in

## Context Maintenance (MANDATORY)

- **After EVERY task that modifies files**, output a `[PATCH NOTES]` block
- **Update context files** before ending session:
  - `.ai-context/STATE.md` — Move "Next" to "Current Task", add to "Done"
  - `.ai-context/FILE-INDEX.md` — Update line ranges, add new files, update dates
  - `.ai-context/LAST-SESSION.md` — Summarize session work
- **Never end a session** without updating context if changes were made
- This ensures all AI agents (Claude, Qwen, Gemini) have synchronized context
