# Skill: Bug Investigation

Step 1 — Read before touching
Read every file mentioned in the bug report. Do not modify anything yet.

Step 2 — Trace the data flow
Follow the data from source to symptom. For backend bugs: 
from API call → processing → response. For frontend bugs: 
from WebSocket/API → state → render.

Step 3 — Identify root cause
State the root cause in one sentence. If you cannot identify it with 
certainty, say so — do not guess and fix.

Step 4 — Propose minimal fix
The smallest possible change that fixes the root cause.
Not a rewrite. Not a refactor. Just the fix.

Step 5 — Confirm before applying
Show the before/after diff and wait for approval.