# ALTERMINAL / NeuroQuant — System Architecture

> Auto-maintained by AI agents. Updated after every feature implementation.
> Human-readable. Non-technical users should be able to understand each section.
> **Last updated:** [DATE] by [AGENT]

---

## What this system does

ALTERMINAL is an AI-powered crypto trading platform. It watches live market
data, trains a neural network on historical price patterns, combines multiple
signal sources, and makes paper trading decisions autonomously.

The goal is to generate a statistical edge — not to be right every time,
but to be right *more often than random* with disciplined risk management.

---

## System Overview

| Component | Category | Status | Description |
|-----------|----------|--------|-------------|
| Bybit Feed | DATA | ACTIVE | Primary OHLCV candles + WebSocket streaming |
| Gate.io Feed | DATA | ACTIVE | Indonesia fallback when Bybit unreachable |
| Technical Indicators | FEATURES | ACTIVE | 26 indicators: RSI, MACD, EMA, BB, ATR, etc. |
| Funding Rate + OI | FEATURES | ACTIVE | 5 derivatives features (market sentiment) |
| Triple Barrier Labels | LABELING | ACTIVE | Volatility-scaled dynamic BUY/SELL/HOLD labels |
| LSTM Neural Net | MODEL | ACTIVE | 1-layer, 64 hidden, 31 features, attention |
| LLM Sentiment Engine | SIGNAL | ACTIVE | Gemini macro sentiment score via news |
| Rule-Based Signal | SIGNAL | ACTIVE | RSI+MACD fallback while LSTM trains |
| Kelly Risk Engine | RISK | ACTIVE | Quarter Kelly position sizing + ATR stops |
| Paper Trading Engine | EXECUTION | ACTIVE | Autonomous sim trading state machine |

---

## Signal Flow

```
RAW DATA
  ├── Bybit REST + WebSocket (primary)
  └── Gate.io REST (fallback, Indonesia-accessible)
        │
        ▼
FEATURE ENGINEERING  (data/indicators.py)
  ├── 26 technical indicators
  │     RSI, MACD, EMA-9/21/50/200, Bollinger Bands,
  │     ATR, Stochastic, Williams %R, OBV, MFI, etc.
  └── 5 derivatives features
        funding_rate, funding_rate_zscore,
        open_interest, oi_change_pct, oi_zscore
        │
        ▼
LABELING  (data/indicators.py — triple_barrier_labels)
  └── Triple Barrier Method
        volatility window: 20 candles
        upper/lower multiplier: 1.5× ATR
        vertical barrier: 10 candles
        output: BUY(+1) / SELL(-1) / HOLD(0)
        │
        ▼
LSTM TRAINING  (models/lstm_model.py)
  └── 1 layer, 64 hidden, 1 attention head
        lookback: 60 candles
        features: 31
        loss: weighted CrossEntropy
        early stopping: patience=5
        │
        ▼
SIGNAL GENERATION  (main.py)
  ├── LSTM output: P(BUY), P(SELL), P(HOLD)
  ├── LLM Sentiment: score -1 to +1 (Gemini)
  └── Rule-Based fallback: RSI+MACD composite
        │
        ▼
RISK ENGINE  (risk/risk_engine.py)
  └── Quarter Kelly sizing
        ATR-based SL (3×ATR) / TP (5×ATR)
        Monte Carlo validation (10k paths)
        │
        ▼
PAPER TRADING ENGINE  (trading/paper_engine.py)
  └── State machine: FLAT → IN_TRADE → COOLDOWN
        entry: confidence > 68%, sentiment aligned
        exit: SL/TP hit, signal flip, 60-candle timeout
        cooldown: 10 candles between trades
```

---

## Components

<!-- Agent-maintained section. Add new blocks below this line. -->
<!-- Format: copy from references/block-formats.md in the skill -->

### Technical Indicators (26 features)

**Category:** FEATURES
**Added:** 2024 (project start)
**Status:** ACTIVE

#### What it is
A set of 26 mathematical calculations applied to raw OHLCV candle data.
Each indicator summarizes a different aspect of price behaviour — momentum,
trend direction, volatility, volume pressure.

#### How it works
Applied per candle to a rolling window of historical prices. Key indicators:
- `RSI` = 100 - (100 / (1 + avg_gain / avg_loss)) over 14 periods
- `MACD` = EMA(12) - EMA(26); Signal = EMA(9) of MACD
- `BB%` = (price - lower_band) / (upper_band - lower_band)
- `ATR` = average true range over 14 periods (volatility measure)

#### Why it matters
Raw price data has too much noise for a model to learn from directly.
Indicators distill price movement into learnable patterns. Without them,
the LSTM would need far more data to find the same patterns.

#### Known limitations
- Indicators are all derived from the same price data — they are correlated
- Lagging indicators (MACD, EMA) are slow to react to sudden reversals
- No order book data included at this stage

---

### Triple Barrier Labeling

**Category:** LABELING
**Added:** 2024 (Track B)
**Status:** ACTIVE

#### What it is
A method for labeling historical candles as BUY, SELL, or HOLD that
accounts for how far price actually moves — not just direction. A label
is assigned based on which "barrier" price hits first after each candle.

#### How it works
For each candle, three barriers are set:
- Upper barrier: `close × (1 + multiplier × volatility)` → if hit first = BUY
- Lower barrier: `close × (1 - multiplier × volatility)` → if hit first = SELL
- Vertical barrier: N candles into the future → if neither hit = HOLD

`volatility` = rolling standard deviation of returns over `volatility_window` candles.
This makes barriers wider when the market is volatile, narrower when calm.

#### Why it matters
Simple labels ("if price goes up in next N candles = BUY") create noisy,
unstable training targets. Triple Barrier labels are tied to actual
trade outcomes, making them more aligned with real profit/loss.

#### Parameters
| Parameter | Current Value | Effect of Changing |
|-----------|--------------|-------------------|
| volatility_window | 20 candles | Larger = smoother barriers |
| upper/lower multiplier | 1.5 | Higher = fewer BUY/SELL labels, more HOLD |
| vertical_barrier | 10 candles | Longer = labels look further ahead |

#### Known limitations
- HOLD is overrepresented (market is sideways most of the time)
- Addressed by weighted CrossEntropyLoss during training

---

### LSTM Neural Network

**Category:** MODEL
**Added:** 2024 (Track A refinement)
**Status:** ACTIVE

#### What it is
A neural network that reads the last 60 candles and predicts whether
the next significant move will be up (BUY), down (SELL), or sideways (HOLD).
LSTM stands for Long Short-Term Memory — it is designed to find patterns
across time sequences.

#### How it works
Input: 60 candles × 31 features (a "window" of recent market history)
Processing: LSTM layer finds temporal patterns → attention weights key candles
Output: Three probabilities that sum to 1.0 — `[P(BUY), P(SELL), P(HOLD)]`
Signal score: `score = P(BUY) - P(SELL)` → range: -1.0 to +1.0

#### Architecture summary
- Input shape: 60 × 31
- LSTM: 1 layer, 64 hidden units
- Attention: 1 head (weights which of the 60 candles matter most)
- Dropout: 0.4 (prevents memorising training data)
- Output: softmax over 3 classes
- Loss: weighted CrossEntropyLoss
- Early stopping: patience=5 epochs

#### Accuracy interpretation
| Accuracy | Interpretation |
|----------|----------------|
| < 40% | Below random — do not use signals |
| 40–45% | Marginally above random — reduce position sizes |
| 45–52% | Tradeable edge with proper risk management |
| 52–58% | Strong edge — professional-grade range |
| > 58% | Verify for overfitting |

#### Known limitations
- Trained on one asset (BTC) — may not generalise to altcoins
- Struggles with black swan events not present in training data
- Current accuracy ~39% — improving with more training data

---

### Quarter Kelly Position Sizing

**Category:** RISK
**Added:** 2024 (project start)
**Status:** ACTIVE

#### What it is
A formula that calculates how much of the account balance to risk on each
trade. It is conservative by design — it uses 25% of what the pure Kelly
Criterion would suggest, to protect against estimation errors.

#### How it works
Full Kelly: `f = (win_prob × avg_win - loss_prob × avg_loss) / avg_win`
Quarter Kelly: `position_size = f × 0.25 × account_balance`

Where win_prob and loss_prob come from the paper trading performance history.

#### Known limitations
- Kelly assumes accurate win probability estimate — early in paper trading,
  this estimate has high uncertainty
- Does not yet incorporate regime-based multipliers (planned)

---

## Performance History

| Date | Val Acc | Train Loss | Val Loss | Notes |
|------|---------|------------|----------|-------|
| — | 39.3% | 0.739 | 0.776 | Baseline: 1-layer LSTM, 31 features, 6mo 15m data |

---

## Planned Improvements

- [ ] Bayesian signal fusion (replace current voting logic)
- [ ] HMM regime detection (4 regimes with confidence scores)
- [ ] Technical rules engine as Signal C
- [ ] Multi-timeframe momentum score as Signal D
- [ ] Self-evaluation feedback loop (signal accuracy tracking)
- [ ] Circuit breakers (consecutive loss pause, drawdown limit)
- [ ] Walk-forward validation (purged, no lookahead)
- [ ] Limit order book features (Signal E)
- [ ] Multi-asset support