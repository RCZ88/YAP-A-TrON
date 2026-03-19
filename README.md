# YAP-A-TrON // Scientific Signal Integration Unit
### Model: Y-A-P Series 01-M // Laboratory Grade Data Capture

YAP-A-TrON is a hardware-inspired workspace designed for the rapid capture and AI-driven structuring of spontaneous neural output (spontaneous ideas, todos, and project notes). It functions as a "Scientific Instrument" for your workflow, converting raw acoustic or manual signals into actionable data.

---

## 🛠 CORE SPECIFICATIONS

### 1. Unified Signal Input
*   **Acoustic Signal Module:** High-fidelity voice recording with local Whisper-based transcription.
*   **Manual Entry Terminal:** A dedicated "Amber Screen" direct bus for keyboard-only input when acoustic conditions are suboptimal or system policies restrict audio processing.
*   **Mode Toggle:** Seamless switching between Voice and Manual modes via tactile UI controls.

### 2. Signal Processing & Analysis
*   **Structured LLM Integration:** Converts raw transcripts into categorized output (Main Goals, Key Points, Actionable Todos, and Extracted Ideas).
*   **Dynamic Prompting:** Choose from multiple analysis modules (e.g., "Tidy Transcript", "Extract Todos", "Project Summary") to determine how AI handles your captured data.
*   **Validation Protocol:** A specialized preview workflow for Todos, allowing you to select which extracted items are committed to the permanent record.

### 3. Magnetic Storage Unit
*   **3D Vertical Cover Flow:** A tactile, hardware-inspired project selector. Browse through project modules in a depth-mapped vertical stack.
*   **Keyboard Navigation:** Full support for Up/Down arrow keys and ESC/Enter for rapid project switching.
*   **Active Slot Indicator:** Visual confirmation of the currently "loaded" project on the main dashboard, featuring an amber status light and pulse-feedback on insertion.

### 4. Transcript Management (NEW)
*   **Expandable Content:** Long transcripts (>500 chars) feature a "Show more/Show less" dropdown to view full content.
*   **Manual Session Assignment:** Add any transcript to a project's sessions without AI re-processing.
*   **Project Filtering:** Filter transcripts by assigned project.
*   **Visual Indicators:** Badges show session existence, project assignment, and word count.

---

## 🧬 TECHNICAL STACK

-   **Backend:** FastAPI (Python 3.12) // SQLite (Local-first storage)
-   **AI Engine:** OpenAI Whisper (Transcription) // Structured LLM via OpenRouter
-   **Frontend:** Vanilla JavaScript (Module Pattern) // Tailwind CSS
-   **Visuals:** 3D CSS Transformations // Retro-futuristic Industrial UI
-   **Shell:** Electron (Desktop Integration)

---

## 🚀 INSTALLATION & CALIBRATION

### 1. Environment Configuration
Create a `.env` file in the root directory based on `.env.example`:
```env
OPENROUTER_API_KEY=your_api_key_here
SQLITE_PATH=./productivity.db
```

### 2. Backend Setup
Ensure you have Python 3.12+ installed.
```powershell
# Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt
```
*Note: Whisper transcription requires `ffmpeg` to be installed and available on your system PATH.*

### 3. Frontend / Electron Execution
Install Node dependencies and start the unit:
```bash
npm install
npm run electron:start
```

### 4. Electron Terminal Logging
Electron now emits structured logs for main process lifecycle, backend child process output, renderer console events, and frontend API request metadata.

Runtime environment variables:
```bash
ELECTRON_LOG_LEVEL=info
ELECTRON_LOG_HTTP=1
ELECTRON_LOG_VERBOSE_EVENTS=0
```

- `ELECTRON_LOG_LEVEL`: `debug`, `info`, `warn`, `error` (default: `info`)
- `ELECTRON_LOG_HTTP`: `1` to log API request/response metadata, `0` to disable (default: `1`)
- `ELECTRON_LOG_VERBOSE_EVENTS`: `1` for high-frequency window/loading debug events, `0` for balanced output (default: `0`)

---

## 🕹 OPERATION GUIDE

1.  **Initialize Project:** Click the **Magnetic Storage** unit on the dashboard. Use the arrow keys or levers to select your target project module.
2.  **Select Mode:** Use the toggle on the left to select **Voice** (Microphone) or **Manual** (Terminal).
3.  **Capture Signal:**
    *   In Voice mode, click the large **Brass Dial** to start/stop recording.
    *   In Manual mode, type into the **Amber Terminal** and click the **Process Input** lever.
4.  **Process Buffer:** Choose an analysis prompt from the modal to format your data.
5.  **Commit Data:** Verify the structured results and add them to your persistent storage.

### Transcript Management
1.  **View Transcripts:** Navigate to the Transcripts tab from the Module dropdown.
2.  **Filter by Project:** Use the project filter dropdown to show transcripts from a specific project.
3.  **Expand Content:** Click "Show more" on transcripts with long content to view the full text.
4.  **Add to Session:** 
    *   Click "Add to Session" on any transcript without an existing session.
    *   Select a project from the modal (or leave unassigned).
    *   Click "Create Session" to create a minimal session entry.
5.  **Copy Transcript:** Click "Copy" to copy the full transcript text to clipboard.

---

## 🎨 VISUAL INTERFACE
The YAP-A-TrON utilizes a proprietary **Obsidian Green & Brass** color palette, optimized for long-duration laboratory usage. Background overlays utilize a "Grain" and "Patent Grid" finish to simulate physical instrument surfaces.

---
**UNIT STATUS: OPERATIONAL** // **MAINTAIN SIGNAL INTEGRITY**
