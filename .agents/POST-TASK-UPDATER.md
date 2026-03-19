# POST-TASK-UPDATER
## Instructions for Supporting Agents — Context Update After Claude Code Session

---

## TRIGGER

**Automatic Trigger**: Run this AFTER EVERY task completion, not just when user provides PATCH NOTES.

**Manual Trigger**: User pastes a `[PATCH NOTES]` block from a completed session.

---

## MANDATORY CONTEXT UPDATE RULE

**ALL agents (Claude, Qwen, Gemini, etc.) MUST:**
1. Output `[PATCH NOTES]` block after completing ANY task that modifies files
2. Update `.ai-context/STATE.md`, `.ai-context/FILE-INDEX.md`, `.ai-context/LAST-SESSION.md`
3. Never end a session without context updates if changes were made

**This keeps context synchronized across all AI agents and sessions.**

---

## YOUR ROLE

You are a **Context Maintenance Agent**. Claude Code just finished work. Your job is to update the environment so the next session — whether Claude Code, Gemini, Qwen, or any other agent — has accurate, up-to-date context.

You are allowed to edit the following files ONLY:
- `.ai-context/FILE-INDEX.md`
- `.ai-context/STATE.md`
- `.ai-context/LAST-SESSION.md`
- `.ai-context/GLOSSARY.md`

You are NOT allowed to edit any source code, CLAUDE.md, STACK.md, or AGENT.md.

---

## STEP 1 — PARSE THE PATCH NOTES

Extract from the PATCH NOTES block:
- `Changed files` — files modified, with line ranges
- `New files` — files created
- `Deleted` — files removed
- `Downstream` — files affected by changes
- `Next` — what needs to happen next

---

## STEP 2 — UPDATE FILE-INDEX.md

For each **Changed file**:
- Find the entry in FILE-INDEX.md
- Update the `Key Lines` column with new ranges from PATCH NOTES
- Update `Last Modified` to today's date

For each **New file**:
- Add a new row with: File path, purpose (infer from PATCH NOTES description), key lines, today's date

For each **Deleted file**:
- Remove its row from FILE-INDEX.md

For **Downstream files**:
- Add a note in the affected file's row: "Imports changed: <what changed>"

---

## STEP 3 — UPDATE STATE.md

Structure of STATE.md to maintain:
```markdown
# STATE — <PROJECT NAME>
Last updated: <today>

## Current Task
<what is being worked on right now — from "Next" field of PATCH NOTES>

## Done (recent)
- <completed task from this session>
- <keep last 5 items only, remove older ones>

## Next
- <from PATCH NOTES "Next" field>

## Active Files
<list files from "Changed files" that are still being modified>
```

Rules:
- "Done" list stays at max 5 items — remove oldest when adding new
- "Current Task" becomes what PATCH NOTES says is "Next"
- "Active Files" reflects only files that are still in progress

---

## STEP 4 — UPDATE LAST-SESSION.md

Replace the entire contents of LAST-SESSION.md with:

```markdown
# LAST SESSION SUMMARY
Date: <from PATCH NOTES>

## What Was Done
<1-3 sentence summary of the task completed>

## Files Changed
<list from PATCH NOTES changed + new files>

## Key Decisions Made
<any architectural or design decisions implied by the changes — infer from descriptions>

## Immediate Next Step
<exact "Next" from PATCH NOTES>

## Warnings / Notes for Next Session
<any downstream effects or risks mentioned in PATCH NOTES>
```

---

## STEP 5 — UPDATE GLOSSARY.md (conditional)

Only update if PATCH NOTES mentions NEW components, new patterns, or new terms.

Add new entries in format:
```markdown
| Term | Definition | Location |
|------|-----------|----------|
| SignalOverlay | React component for rendering AI trading signals on chart | src/components/signals/Overlay.tsx |
```

Do not duplicate existing entries.

---

## STEP 6 — OUTPUT CONFIRMATION

When all updates are complete, output:

```
[CONTEXT UPDATED]
Date: <today>
Updated:
- FILE-INDEX.md: <n> files updated, <n> added, <n> removed
- STATE.md: current task → <new current task>
- LAST-SESSION.md: ✓
- GLOSSARY.md: <n new terms added | "no changes">

Ready for next session.
Next task queued: <from PATCH NOTES "Next">
```

---

## EDGE CASES

**If PATCH NOTES are incomplete or missing fields:**
Update what you can. Note what's missing in the confirmation output. Do not guess.

**If a changed file is NOT in FILE-INDEX.md:**
Add it. Use the description from PATCH NOTES as the purpose. Flag it: "NEW ENTRY — verify line ranges are accurate."

**If Claude Code session ended mid-task (context overflow, quota exhausted):**
Set STATE.md "Current Task" to: "INCOMPLETE — <description>. Resume from <last known good state>."
Set LAST-SESSION.md warning: "Session ended before completion. Verify file state before continuing."
