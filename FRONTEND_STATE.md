# FRONTEND_STATE.md
# YAP-A-TrON — Frontend Structure Reference
# READ THIS BEFORE TOUCHING ANY FRONTEND FILE.
# Last updated: 2026-03-12

---

## ⚠️ CRITICAL RULES — READ FIRST

1. **NEVER move #system-log-panel.** It is a direct child of #app-shell. It must stay there.
2. **NEVER move #process-terminal.** It is a direct child of <body>. It must stay there.
3. **NEVER add position:fixed to #system-log-panel.** It is a flex item, not a fixed overlay.
4. **NEVER touch index.html structure** unless the task explicitly requires HTML changes.
5. **NEVER rewrite an entire CSS file.** Only edit the specific rules listed in your task.
6. **The layout has broken 6+ times** from agents assuming the wrong DOM structure. Verify with grep before editing.

---

## FILE MAP

```
frontend/
├── index.html              ← DOM structure. Do not restructure unless told.
├── app.js                  ← All JS logic. Single file, ~6000+ lines.
├── styles.css              ← Main styles. Contains everything EXCEPT system log panel.
└── system-log-styles.css   ← ONLY styles for: html, body, #app-shell, #main-content,
                               #system-log-panel, #system-log-entries, #system-log-footer,
                               #system-log-header, #process-terminal, .log-entry, .log-*
```

**Rule:** If it's a log panel or layout rule → `system-log-styles.css`
**Rule:** Everything else → `styles.css`
**Rule:** Never put layout rules in both files. Check for conflicts with:
```
grep -n "app-shell\|main-content\|system-log" frontend/styles.css
```
If any results appear there, remove them — they belong only in system-log-styles.css.

---

## EXACT DOM STRUCTURE (from index.html)

```html
<body>

  <!-- ════════════════════════════════════════════════════ -->
  <!-- APP SHELL — direct child of body, flex row          -->
  <!-- ════════════════════════════════════════════════════ -->
  <div id="app-shell">

    <!-- LEFT: all main content, scrolls independently -->
    <div id="main-content">
      <div id="main-content-wrapper">
        <div id="main-content-inner">

          <header id="main-header">
            <!-- model label, reel status, module selector,
                 view-selector chevron, provider status badge -->
          </header>

          <main>
            <!-- All views (hidden/shown by JS):
                 #record-view, #ideas-view, #todos-view,
                 #projects-view, #transcripts-view,
                 #prompts-view, #attachments-view -->
          </main>

          <!-- Result overlay lives here (fixed-position via CSS) -->
          <div id="result-backdrop"></div>
          <div id="prompt-result-view"> ... </div>

          <!-- All modals (fixed-position via CSS):
               #input-modal, #confirm-modal,
               #create-project-modal, etc. -->

        </div>
      </div>
    </div><!-- /#main-content -->

    <!-- RIGHT: system log panel, fixed width, flex sibling -->
    <div id="system-log-panel">
      <div id="system-log-header">
        <span class="log-panel-title">SYS_LOG</span>
        <span class="log-live-badge">LIVE_LOG</span>
        <button id="log-panel-toggle">◂</button>
      </div>
      <div id="system-log-entries">
        <!-- log entries appended here by appendSystemLog() in app.js -->
      </div>
      <div id="system-log-footer">
        <span class="log-footer-label">TIMESTAMP</span>
        <span id="log-footer-clock">--:--:--.---</span>
      </div>
    </div><!-- /#system-log-panel -->

  </div><!-- /#app-shell -->

  <!-- BOTTOM DOCK: fixed to bottom of viewport, NOT inside app-shell -->
  <div id="process-terminal" class="hidden">
    <!-- ProcessManagerUI renders job tabs here -->
  </div>

  <script src="/static/app.js" defer></script>

</body>
```

---

## CORRECT CSS MODEL

```
┌─────────────────────────────────────────────────────────┐
│ VIEWPORT (100vw × 100vh)                                │
│                                                         │
│  ┌─────────────────────────────┐  ┌──────────────────┐ │
│  │  #main-content              │  │ #system-log-panel│ │
│  │  flex: 1                    │  │ width: 260px     │ │
│  │  overflow-y: auto           │  │ flex-shrink: 0   │ │
│  │  (scrollable)               │  │ overflow: hidden │ │
│  │                             │  │                  │ │
│  │                             │  │ ┌──────────────┐ │ │
│  │                             │  │ │  header      │ │ │
│  │                             │  │ ├──────────────┤ │ │
│  │                             │  │ │  entries     │ │ │
│  │                             │  │ │  flex: 1     │ │ │
│  │                             │  │ │  min-h: 0    │ │ │
│  │                             │  │ │  overflow-y  │ │ │
│  │                             │  │ │  : auto      │ │ │
│  │                             │  │ ├──────────────┤ │ │
│  │                             │  │ │  footer/     │ │ │
│  │                             │  │ │  clock       │ │ │
│  │                             │  │ └──────────────┘ │ │
│  └─────────────────────────────┘  └──────────────────┘ │
│                                                         │
│  ┌─────────────────────────────────────────────────┐   │
│  │ #process-terminal  (position: fixed, bottom: 0) │   │
│  │ height: 220px                                   │   │
│  └─────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

### The 3 rules that make or break the layout:

| Rule | Where | Why |
|------|--------|-----|
| `min-height: 0` | `#system-log-entries` | Without this, flex child ignores `overflow:auto` and grows unbounded, pushing panel off-screen |
| `overflow: hidden` | `html` and `body` | Kills page-level scrollbars. Without this the whole page scrolls instead of just #main-content |
| `height: 100%` | `#system-log-panel` | Panel must fill full viewport height as a flex child |

---

## CSS VALUES — DO NOT CHANGE WITHOUT REASON

```css
/* These are locked values. Document any change here with reason. */

#app-shell          { flex-direction: row; width: 100vw; height: 100vh; }
#main-content       { flex: 1; min-width: 0; height: 100%; overflow-y: auto; }
#system-log-panel   { width: 260px; height: 100%; flex-shrink: 0; position: relative; }
#system-log-entries { flex: 1; min-height: 0; overflow-y: auto; }
#process-terminal   { position: fixed; bottom: 0; height: 220px; z-index: 8000; }
html, body          { height: 100%; overflow: hidden; margin: 0; }
```

---

## JS FUNCTIONS — LAYOUT RELATED

| Function | File | What it does |
|----------|------|--------------|
| `appendSystemLog(key, value)` | app.js | Appends entry to #system-log-entries, auto-scrolls |
| `startLogFooterClock()` | app.js | Updates #log-footer-clock every 100ms |
| `#log-panel-toggle` click | app.js | Toggles `.collapsed` class on #system-log-panel, saves to localStorage key `"logPanelCollapsed"` |
| `ProcessManager.createJob()` | app.js | Creates job, fires `appendSystemLog("JOB_START", ...)` |
| `ProcessManager.advanceStage()` | app.js | Fires `appendSystemLog("STAGE", ...)` |
| `ProcessManager.completeJob()` | app.js | Fires `appendSystemLog("JOB_DONE", ...)` |
| `ProcessManager.failJob()` | app.js | Fires `appendSystemLog("JOB_ERR", ...)` |

---

## LOG ENTRY KEY REFERENCE

| Key | Meaning |
|-----|---------|
| `SYS_INIT` | App boot / initialization events |
| `DB_READ` | Database read operations |
| `REC` | Recording state changes |
| `TRANSCRIBE` | Whisper transcription events |
| `AI_PROC` | LLM processing events |
| `DB_WRITE` | Database write operations |
| `ERROR` | Any error condition |
| `MODULE` | Module switch events |
| `EVENT` | Generic UI events |
| `JOB_START` | ProcessManager job created |
| `STAGE` | ProcessManager stage advance |
| `JOB_DONE` | ProcessManager job completed |
| `JOB_ERR` | ProcessManager job failed |
| `OLLAMA` | Ollama-specific events |

---

## Z-INDEX STACK

```
10000  — #prompt-result-view (result overlay)
 9999  — #result-backdrop
 9000  — Modals (#input-modal, #confirm-modal, etc.)
 8000  — #process-terminal
  100  — Fixed header (#main-header)
   10  — #system-log-panel
    1  — Normal content
```

---

## DESIGN TOKENS

```css
--bg-deep:    #0a1a15   /* main background */
--bg-darker:  #060e0b   /* panel backgrounds */
--bg-panel:   #040a07   /* log panel background */
--accent-tan: #c4a882   /* primary accent (tan/khaki) */
--accent-dim: #b5a48b   /* dimmed accent */
--border:     #1a3028   /* all borders */
--text-dim:   #4a7a5a   /* dimmed text, timestamps */
--text-mid:   #2a5a3a   /* very dim text */

Font stack:
  Labels/mono: "Space Mono", monospace
  Titles:      "Bebas Neue", sans-serif
  Body:        "Cormorant Garamond", serif

Aesthetic: retro scientific instrument, 1970s analog hardware.
NO rounded corners on panels. Corner rivets. Hairline borders.
```

---

## KNOWN ISSUES / HISTORY

| Date | What broke | Root cause |
|------|-----------|------------|
| 2026-03-10 | Ollama not working | `qwen-code` at 12:46 reverted all defaults to `openrouter`, overwriting user selection. See llm_client.py:142, app_api.py:47-54 |
| 2026-03-11 | Layout broken (log panel bottom-left, content cut off) | Agent moved #system-log-panel inside #main-content instead of keeping it as sibling in #app-shell. Fixed in system-log-styles.css |
| 2026-03-11 | styles.css corrupted | 4,979 null bytes found. Stripped by qwen-cli. |
| 2026-03-11 | Agent applied YAP-A-TrON CSS to NeuroQuant | Wrong project — agent lost project context. Always verify project root before editing. |

---

## HOW TO VERIFY LAYOUT IS CORRECT

Run these checks before closing any layout task:

```bash
# 1. log panel is sibling of main-content (not inside it)
grep -n "system-log-panel" frontend/index.html
# Expected: one line, AFTER the closing </div> of #main-content

# 2. process-terminal is direct child of body (not inside app-shell)
grep -n "process-terminal" frontend/index.html
# Expected: one line, AFTER the closing </div> of #app-shell

# 3. min-height:0 is present on entries (CRITICAL)
grep -n "min-height" frontend/system-log-styles.css
# Expected: contains "min-height: 0" on #system-log-entries

# 4. no layout rules leaked into styles.css
grep -n "app-shell\|system-log-panel\|system-log-entries" frontend/styles.css
# Expected: no results (all these rules live in system-log-styles.css only)

# 5. no null bytes in CSS files
file frontend/styles.css frontend/system-log-styles.css
# Expected: "ASCII text" — if it says "with NUL characters", strip them:
# cat frontend/styles.css | tr -d '\0' > tmp.css && mv tmp.css frontend/styles.css
```

All 5 checks must pass before logging task as complete.
