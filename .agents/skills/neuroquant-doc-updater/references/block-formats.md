# Block Formats — NeuroQuant Documentation

Use the correct format for the feature category. Copy the template,
fill in every field. Do not skip fields — write "N/A" if genuinely
not applicable, with a brief reason.

---

## Universal Block Template

Every category uses this as a base. Category-specific additions follow.

```markdown
### [FEATURE NAME]

**Category:** [DATA | FEATURES | LABELING | MODEL | SIGNAL | FUSION | REGIME | RISK | EXECUTION | EVALUATION]
**Added:** [YYYY-MM-DD]
**Status:** ACTIVE | EXPERIMENTAL | DEPRECATED

#### What it is
[1-2 sentences. Plain English. A non-technical user must understand this.
No acronyms without expansion. No jargon without definition.]

#### How it works
[Technical explanation. Show the math in plain notation.
Example: `final_score = Σ(weight_i × score_i)` where weight_i is the
regime-adjusted trust weight for signal i, and score_i is the signal
value ranging from -1 (strong sell) to +1 (strong buy).]

#### Why it matters
[What specific problem does this solve? What was happening before it
existed? What would break or degrade if this were removed?]

#### Inputs
| Input | Type | Range / Values | Source |
|-------|------|----------------|--------|
| [name] | [float/int/str] | [range or enum] | [file or endpoint] |

#### Outputs
| Output | Type | Range / Values | Meaning |
|--------|------|----------------|---------|
| [name] | [float/int/str] | [range or enum] | [what this value means] |

#### Parameters
| Parameter | Current Value | Effect of Changing |
|-----------|--------------|-------------------|
| [param] | [value] | [what happens if you raise/lower it] |

#### Known limitations
- [Honest limitation 1 — do not sanitize these]
- [Honest limitation 2]

#### Files
| File | What changed |
|------|-------------|
| `[path/filename.py]` | [What was added or modified and why] |
```

---

## MODEL category additions

After the universal block, add:

```markdown
#### Architecture summary
- Input shape: [sequence_length × feature_count]
- Hidden layers: [count, sizes]
- Output: [shape and meaning]
- Loss function: [name + why this loss was chosen]
- Optimizer: [name + learning rate]
- Regularization: [dropout rate, L2, early stopping params]

#### Training data requirements
- Minimum sequences: [number]
- Recommended sequences: [number]
- Lookback window: [candles]
- Label source: [which labeling method]

#### Accuracy interpretation
| Accuracy | Interpretation |
|----------|----------------|
| < 40% | Below random — do not use signals |
| 40–45% | Marginally above random — low confidence mode |
| 45–52% | Tradeable edge with proper risk management |
| 52–58% | Strong edge — professional-grade range |
| > 58% | Verify for overfitting before trusting |
```

---

## SIGNAL category additions

```markdown
#### Signal specification
- Output score range: [-1.0 to +1.0]
- Score meaning: -1.0 = strongest sell, 0 = neutral, +1.0 = strongest buy
- Confidence range: [0.0 to 1.0]
- Confidence meaning: [how to interpret the confidence value]
- Typical range in practice: [what values are common vs extreme]

#### When to trust this signal
- Best conditions: [market regime or data conditions]
- Least reliable when: [conditions that degrade it]
- Discard if: [threshold below which to ignore]
```

---

## FUSION category additions

```markdown
#### Combination method
[Voting | Weighted average | Bayesian | Other]

Describe the exact combination formula:
`[formula in plain text math]`

#### Regime weight table
| Signal | TRENDING | RANGING | HIGH_VOL | DOWNTREND |
|--------|----------|---------|----------|-----------|
| [sig]  | [weight] | [weight]| [weight] | [weight]  |

#### Tie-breaking rule
[What happens when the fused score is near zero / signals disagree]
```

---

## REGIME category additions

```markdown
#### Regime definitions
| Regime | Characteristics | Trading implication |
|--------|----------------|---------------------|
| [name] | [what makes it this regime] | [how trading changes] |

#### Detection method
[HMM | Rule-based | ML classifier]
- Lookback: [candles or time period]
- Update frequency: [every N candles]
- Transition logic: [how regime changes are confirmed]
```

---

## RISK category additions

```markdown
#### Position sizing formula
`[formula in plain text]`

Where:
- [variable]: [meaning and source]

#### Hard limits
| Limit | Value | Reason |
|-------|-------|--------|
| Max position size | [%] | [why this cap] |
| Max leverage | [x] | [why this cap] |
| Max drawdown before pause | [%] | [why this threshold] |

#### Circuit breakers
| Trigger | Action | Duration |
|---------|--------|----------|
| [condition] | [what happens] | [how long] |
```

---

## EVALUATION category additions

```markdown
#### Metric definitions
| Metric | Formula | Good value | Warning threshold |
|--------|---------|-----------|-------------------|
| [name] | [formula] | [target] | [when to be concerned] |

#### Validation method
- Type: [walk-forward | holdout | cross-validation]
- Train period: [length]
- Test period: [length]
- Gap: [gap between train/test to prevent lookahead]
```