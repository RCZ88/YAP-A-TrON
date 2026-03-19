# Skill: Reporting to Google Sheets

## ⚠️ MANDATORY: ALWAYS LOG EVERY TASK

**This is the #1 priority after completing any task.** Do not skip this step.

Call `tools/log_report.py` at the end of EVERY task, regardless of:
- Whether the session is new or continuing
- Whether you have context or not
- Whether the task succeeded, failed, or was blocked

If you have no context, ask the user for the task details to log.

After completing any task (fix, feature, refactor, etc.), ALWAYS execute:

```bash
python tools/log_report.py --task "<task description>" --done "<what was completed>" --changed "<files modified>" --blocked "<any blockers or None>" --assumptions "<any assumptions or None>" --agent "claude-code"
```

**IMPORTANT: The --agent parameter MUST match the current model:**
- If YOU are Claude → use `--agent "claude-code"`
- If YOU are Qwen → use `--agent "qwen"`
- If YOU are GPT → use `--agent "gpt"`
- If YOU are another model → use your actual model name

NEVER hardcode a different agent name. Always identify YOURSELF.

---

After completing every task, append one row to the Google Sheet
log using by calling tools/log_report.py.

The purpose of these logs is to provide complete, detailed context
for future planning agents. A planning agent reading this sheet
must be able to reconstruct EXACTLY what happened without seeing
the code. One-line summaries are USELESS.

## Required Report Fields

### --task
The task name or description. Keep this concise but descriptive.
Example: "Fix LSTM class imbalance bug"

### --done (REQUIRED: Full detail)
Must include complete implementation detail:

1. **What the task was trying to achieve**
   - The problem statement
   - Why it was needed

2. **Every specific change made**
   - NOT just "fixed X"
   - BUT HOW it was fixed
   - The actual code/logic changes

3. **Values, thresholds, formulas, or logic changed**
   - Include before → after values
   - Specific numbers/formulas used
   - Line numbers or function names where changes occurred

**Example of ENOUGH detail:**
```
Fixed LSTM class imbalance in training pipeline. Changed label threshold
from hardcoded 0.002 to dynamic percentile: threshold = np.percentile(abs_returns, 33).
This creates approximately equal class distribution (33% LONG, 33% SHORT, 33% HOLD).
Added weighted CrossEntropyLoss with class_weights = 1 / class_counts to handle
remaining imbalance. Changed dropout parameter in NeuroQuantLSTM.__init__ from
0.5 to 0.3 to reduce underfitting. Deleted models/lstm_weights.pt to force
retraining with new threshold logic. These 4 changes address: 1) dataset
balancing, 2) loss function weighting, 3) model capacity, 4) forcing fresh
training.
```

**WRONG (insufficient detail):**
```
Fixed class imbalance bug.
Applied 4 fixes.
```

### --changed (REQUIRED: Every file touched)
Must include for EVERY file modified:

1. **Filename**
2. **Specific location changed** (function name, line numbers, or class)
3. **What changed** (before → after values, logic changes)

**Example of ENOUGH detail:**
```
lstm_model.py: NeuroQuantLSTM.__init__ dropout parameter changed from 0.5 to 0.3.
lstm_model.py: MarketAgent.train() lines 219-242: Replaced hardcoded threshold
0.002 with dynamic percentile calculation: threshold = np.percentile(np.abs(returns), 33).
lstm_model.py: MarketAgent.train() lines 279-283: Added class weight calculation:
class_counts = torch.bincount(y_dir, minlength=3).float();
class_weights = 1.0 / (class_counts + 1e-8).
lstm_model.py: MarketAgent.train() line 298: Changed loss from nn.CrossEntropyLoss()
to nn.CrossEntropyLoss(weight=class_weights).
models/lstm_weights.pt: Deleted file to force retraining.
requirements.txt: No changes needed.
```

**WRONG (insufficient detail):**
```
lstm_model.py modified.
Deleted saved weights.
```

### --blocked
If nothing blocked: write exactly "None"

If blocked, include:
1. **Exact error message** if there was one
2. **Which file and line** caused the block
3. **What was attempted** before giving up
4. **What the next step** should be to unblock

**Example:**
```
TypeError: 'NoneType' object has no attribute 'values' at sentiment_engine.py:742.
Attempted to add null check and default empty dict. Still failing because response
is None from LLM call. Next step: Add retry logic with exponential backoff for
failed LLM calls, or fallback to cached sentiment data.
```

### --assumptions
If no assumptions: write exactly "None"

If assumptions were made, include:
1. **Every place where the spec was ambiguous**
2. **What decision was made and why**
3. **What the alternative interpretation was**

**Example:**
```
User requested "fix performance" but didn't specify what to optimize.
Assumed latency was the priority because it's a real-time trading system.
Alternative could have been memory optimization or throughput. Decided on
latency because high-frequency trading requires fast signal generation.
```

## Usage

Run the logging script:
```bash
python tools/log_report.py \
  --task "Task name here" \
  --done "Full detail of what was completed..." \
  --changed "filename1.py: details, filename2.py: details..." \
  --blocked "None" or "full blocker details..." \
  --assumptions "None" or "full assumption details..." \
  --agent "claude-code"
```

**CRITICAL: Use YOUR actual model name for --agent**
- If you are Claude → `--agent "claude-code"`
- If you are Qwen → `--agent "qwen"`
- If you are GPT → `--agent "gpt"`
- If you are another model → use YOUR model name

The agent name identifies WHO did the work. Never use another model's name.

## Fallback

If script fails or Google Sheets is unreachable, append to agent_log.md:

```markdown
## [YYYY-MM-DD HH:MM] — [task name]
**DONE:** [full detail]
**CHANGED:** [full detail]
**BLOCKED:** [None or full detail]
**ASSUMPTIONS:** [None or full detail]
```

Never skip reporting. If both methods fail, print the complete report
to the terminal so the user can copy it manually.
