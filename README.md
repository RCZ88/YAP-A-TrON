# YAP-A-TrON // Scientific Signal Integration Unit

> A retro-futuristic voice AI workspace desktop application designed for rapid capture and AI-driven structuring of spontaneous ideas, todos, and project notes.

---

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?style=flat&logo=python&logoColor=white)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=flat&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Electron](https://img.shields.io/badge/Electron-37-47848F?style=flat&logo=electron&logoColor=white)](https://electronjs.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-3-38B2AC?style=flat&logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Desktop App](https://img.shields.io/badge/Desktop-App-green?style=flat)](https://github.com/anomalyco/YAP-A-TrON)

---

## Features

| Feature | Description |
|---------|-------------|
| **Voice Recording** | High-fidelity voice capture with local Whisper-based transcription |
| **Manual Entry Terminal** | "Amber Screen" keyboard input for text-based signal capture |
| **AI Processing** | Structured LLM integration via OpenRouter or Ollama for converting transcripts into actionable data |
| **Quick Transcribe Overlay** | Global hotkey-triggered always-on-top microphone for instant voice capture |
| **3D Project Selector** | Hardware-inspired magnetic storage unit with vertical cover flow |
| **Transcript Management** | View, filter, copy, and assign transcripts to projects |
| **Multi-Modal Input** | Seamless toggle between Voice and Manual modes |

---

## Architecture

```mermaid
graph TB
    subgraph Client["Electron Desktop Shell"]
        UI[Vanilla JS Frontend]
        QT[Quick Transcribe Overlay]
    end
    
    subgraph Backend["FastAPI Backend :8002"]
        API[API Endpoints]
        WHISPER[Whisper Transcription]
        LLM[LLM Processing<br/>OpenRouter/Ollama]
    end
    
    subgraph Data["Data Layer"]
        SQL[(SQLite<br/>productivity.db)]
        CVX[Convex Cloud<br/>Optional]
    end
    
    UI -->|HTTP| API
    QT -->|IPC| UI
    QT -->|Audio| WHISPER
    WHISPER --> API
    API --> LLM
    API --> SQL
    API --> CVX
    
    style UI fill:#1a1a2e,color:#fff
    style API fill:#0f3460,color:#fff
    style QT fill:#16213e,color:#fff
    style SQL fill:#1b4332,color:#fff
```

---

## Tech Stack

| Component | Technology |
|-----------|------------|
| **Backend** | FastAPI (Python 3.12) |
| **Database** | SQLite (local-first) + Convex (cloud optional) |
| **Transcription** | OpenAI Whisper (local) |
| **LLM Processing** | OpenRouter API / Ollama (local) |
| **Frontend** | Vanilla JavaScript (Module Pattern) + Tailwind CSS |
| **Desktop Shell** | Electron 37 |
| **Testing** | Playwright |

---

## Quick Start

### Prerequisites

- Python 3.12+
- Node.js 18+
- FFmpeg (for Whisper audio processing)

### Installation

```bash
# Clone the repository
git clone https://github.com/anomalyco/YAP-A-TrON.git
cd YAP-A-TrON

# Create virtual environment
python -m venv .venv
source .venv/bin/activate  # Linux/Mac
.venv\Scripts\activate     # Windows

# Install Python dependencies
pip install -r requirements.txt

# Install Node dependencies
npm install
```

### Configuration

Create a `.env` file in the root directory:

```env
OPENROUTER_API_KEY=your_api_key_here
SQLITE_PATH=./productivity.db
# Optional: Convex cloud support
# CONVEX_URL=your_convex_deployment_url
```

### Running the Application

```bash
# Start the Electron app (includes backend)
npm run electron:start
```

The application will:
1. Launch the FastAPI backend on port 8002
2. Open the Electron desktop window
3. Initialize the Quick Transcribe overlay (always-on-top mic button)

---

## Usage Guide

### Recording Voice Input

1. Click the **Brass Dial** (record button) to start recording
2. Click again to stop
3. A modal will appear with processing options

### Quick Transcribe (Global Hotkey)

- **Default shortcut:** `Ctrl+Shift+S`
- Click the small mic icon in the system tray area to toggle recording
- Audio is automatically transcribed and copied to clipboard

### Manual Text Entry

1. Toggle to **Manual** mode using the left-side switch
2. Type into the **Amber Terminal**
3. Click **Process Input** to analyze

### Project Management

1. Click the **Magnetic Storage** unit to open the project selector
2. Use arrow keys or click to select a project
3. The selected project becomes the destination for new captures

---

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+S` | Toggle Quick Transcribe overlay |
| Arrow Up/Down | Navigate project selector |
| Enter | Select project |
| ESC | Close modals |

---

## Project Structure

```
YAP-A-TrON/
├── app_api.py              # FastAPI backend
├── transcriber.py          # Whisper transcription
├── database.py             # Database abstraction (SQLite/Convex)
├── requirements.txt        # Python dependencies
├── package.json           # Node dependencies
├── electron/
│   ├── main.js           # Electron main process
│   ├── preload.js        # Preload script
│   └── overlay.html      # Quick Transcribe overlay
├── frontend/
│   ├── app.js           # Main frontend application
│   ├── index.html       # HTML entry point
│   └── system-log-styles.css
├── convex/               # Convex cloud functions (optional)
└── tools/               # Utility scripts
```

---

## Development

### Running Tests

```bash
npx playwright test
```

### Logging

Electron provides structured logging:

```bash
ELECTRON_LOG_LEVEL=info ELECTRON_LOG_HTTP=1 npm run electron:start
```

---

## License

MIT License - See [LICENSE](LICENSE) for details.

---

## Acknowledgments

- OpenAI Whisper for local transcription
- Electron team for the desktop shell
- Tailwind CSS for the styling system

---

<div align="center">

**Built with ❤️ using FastAPI + Electron**

[Report Bug](https://github.com/anomalyco/YAP-A-TrON/issues) · [Request Feature](https://github.com/anomalyco/YAP-A-TrON/issues)

</div>
