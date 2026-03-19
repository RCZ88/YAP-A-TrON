# Skill: Reporting

After every task, run `tools/log_report.py` with:

- `--task`: one-line summary of what was done
- `--done`: detailed description of what was completed
- `--changed`: list of files changed and what changed in each
- `--blocked`: anything not completed and why (or "None")
- `--assumptions`: decisions made without explicit instruction (or "None")
- `--agent`: your agent name (e.g. claude-code, qwen, gemini)

Always run this **BEFORE** reporting back to the user.

## Example

```bash
python tools/log_report.py \
  --task "Fix login bug" \
  --done "Resolved null pointer exception in auth middleware" \
  --changed "src/auth.py - added null check before accessing user object" \
  --blocked "None" \
  --assumptions "None" \
  --agent "claude-code"
```
