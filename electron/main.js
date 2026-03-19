const { app, BrowserWindow, session } = require("electron");
const { spawn } = require("child_process");
const http = require("http");
const path = require("path");

const HOST = "127.0.0.1";
const PORT = 8002;
const BASE_URL = `http://${HOST}:${PORT}`;
const ICON_PATH = path.join(__dirname, "icon.png");

const LOG_LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

const LOG_LEVEL = (process.env.ELECTRON_LOG_LEVEL || "info").toLowerCase();
const LOG_HTTP = process.env.ELECTRON_LOG_HTTP !== "0";
const LOG_VERBOSE_EVENTS = process.env.ELECTRON_LOG_VERBOSE_EVENTS === "1";

let backendProcess = null;
let httpLoggingInitialized = false;

function normalizeError(error) {
  if (!error) return undefined;
  return {
    name: error.name,
    message: error.message,
    stack: error.stack
  };
}

function safeStringify(context) {
  if (!context || typeof context !== "object") {
    return "{}";
  }
  try {
    return JSON.stringify(context);
  } catch (error) {
    return JSON.stringify({ contextError: "Failed to stringify context", error: normalizeError(error) });
  }
}

function shouldLog(level) {
  const configured = LOG_LEVELS[LOG_LEVEL] || LOG_LEVELS.info;
  const target = LOG_LEVELS[level] || LOG_LEVELS.info;
  return target >= configured;
}

function log(level, processName, event, context) {
  if (!shouldLog(level)) return;
  const line = `${new Date().toISOString()} | ${level.toUpperCase()} | ${processName} | ${event} | ${safeStringify(context)}`;
  if (level === "error") {
    console.error(line);
    return;
  }
  if (level === "warn") {
    console.warn(line);
    return;
  }
  console.log(line);
}

function logSystemInfo() {
  log("info", "main", "app.startup", {
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    cwd: process.cwd(),
    pid: process.pid,
    logLevel: LOG_LEVEL,
    logHttp: LOG_HTTP,
    logVerboseEvents: LOG_VERBOSE_EVENTS
  });
}

function parseStreamLines(stream, processName, streamName, level) {
  if (!stream) return;
  let buffer = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      log(level, processName, `${streamName}.line`, { line });
    }
  });
  stream.on("end", () => {
    if (buffer.trim()) {
      log(level, processName, `${streamName}.line`, { line: buffer });
    }
  });
}

function waitForBackend(url, timeoutMs = 20000) {
  const startedAt = Date.now();
  let attempts = 0;
  let lastError = null;

  log("info", "main", "backend.wait.start", { url, timeoutMs });

  return new Promise((resolve, reject) => {
    const attempt = () => {
      attempts += 1;
      if (LOG_VERBOSE_EVENTS) {
        log("debug", "main", "backend.wait.attempt", { attempts, elapsedMs: Date.now() - startedAt });
      }
      const req = http.get(`${url}/health`, (res) => {
        res.resume();
        if (res.statusCode >= 200 && res.statusCode < 500) {
          log("info", "main", "backend.wait.ready", {
            url,
            attempts,
            statusCode: res.statusCode,
            latencyMs: Date.now() - startedAt
          });
          resolve();
          return;
        }
        retry(new Error(`Unexpected status code: ${res.statusCode}`));
      });

      req.on("error", (error) => {
        retry(error);
      });

      req.end();
    };

    const retry = (error) => {
      lastError = error;
      const elapsedMs = Date.now() - startedAt;
      if (elapsedMs > timeoutMs) {
        const timeoutError = new Error("Timed out waiting for backend");
        log("error", "main", "backend.wait.timeout", {
          code: "E_BACKEND_TIMEOUT",
          attempts,
          timeoutMs,
          elapsedMs,
          lastError: normalizeError(lastError)
        });
        reject(timeoutError);
        return;
      }
      if (LOG_VERBOSE_EVENTS) {
        log("debug", "main", "backend.wait.retry", {
          attempts,
          elapsedMs,
          retryInMs: 300,
          lastError: normalizeError(error)
        });
      }
      setTimeout(attempt, 300);
    };

    attempt();
  });
}

function startBackend() {
  const cwd = path.resolve(__dirname, "..");
  const pythonExec = process.platform === "win32" ? "python" : "python3";
  const args = ["-m", "uvicorn", "app_api:app", "--host", HOST, "--port", String(PORT)];

  log("info", "main", "backend.spawn.start", { command: pythonExec, args, cwd });

  backendProcess = spawn(pythonExec, args, {
    cwd,
    stdio: ["ignore", "pipe", "pipe"]
  });

  log("info", "main", "backend.spawned", { pid: backendProcess.pid });

  parseStreamLines(backendProcess.stdout, "backend", "stdout", "info");
  parseStreamLines(backendProcess.stderr, "backend", "stderr", "warn");

  backendProcess.on("spawn", () => {
    log("info", "main", "backend.process.spawn", { pid: backendProcess.pid });
  });

  backendProcess.on("error", (error) => {
    log("error", "main", "backend.process.error", {
      code: "E_BACKEND_SPAWN",
      error: normalizeError(error)
    });
  });

  backendProcess.on("exit", (code, signal) => {
    const level = code === 0 ? "info" : "error";
    log(level, "main", "backend.process.exit", { code, signal });
    
    // Auto-restart backend if it crashed unexpectedly (non-zero exit)
    if (code !== 0 && !backendProcess.killed) {
      log("warn", "main", "backend.process.restart", { 
        detail: "Backend crashed, attempting restart in 2 seconds",
        code, 
        signal 
      });
      setTimeout(() => {
        startBackend();
      }, 2000);
    }
  });

  backendProcess.on("close", (code, signal) => {
    const level = code === 0 ? "info" : "warn";
    log(level, "main", "backend.process.close", { code, signal });
  });
}

function stopBackend(reason) {
  if (!backendProcess) {
    return;
  }

  if (backendProcess.killed) {
    log("debug", "main", "backend.stop.skip", { reason, detail: "already-killed" });
    return;
  }

  log("info", "main", "backend.stop.requested", { reason, pid: backendProcess.pid });
  backendProcess.kill();
}

function attachWindowLogging(win) {
  win.on("ready-to-show", () => {
    log("info", "main", "window.ready-to-show", { windowId: win.id });
  });

  win.on("focus", () => {
    if (LOG_VERBOSE_EVENTS) log("debug", "main", "window.focus", { windowId: win.id });
  });

  win.on("blur", () => {
    if (LOG_VERBOSE_EVENTS) log("debug", "main", "window.blur", { windowId: win.id });
  });

  win.on("unresponsive", () => {
    log("warn", "main", "window.unresponsive", { windowId: win.id });
  });

  win.on("responsive", () => {
    log("info", "main", "window.responsive", { windowId: win.id });
  });

  win.on("closed", () => {
    log("info", "main", "window.closed", { windowId: win.id });
  });

  const { webContents } = win;

  webContents.on("did-start-loading", () => {
    if (LOG_VERBOSE_EVENTS) {
      log("debug", "renderer", "did-start-loading", {
        windowId: win.id,
        url: webContents.getURL()
      });
    }
  });

  webContents.on("did-stop-loading", () => {
    if (LOG_VERBOSE_EVENTS) {
      log("debug", "renderer", "did-stop-loading", {
        windowId: win.id,
        url: webContents.getURL()
      });
    }
  });

  webContents.on("did-finish-load", () => {
    log("info", "renderer", "did-finish-load", {
      windowId: win.id,
      url: webContents.getURL(),
      title: webContents.getTitle()
    });
  });

  webContents.on("did-fail-load", (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    log("error", "renderer", "did-fail-load", {
      code: "E_DID_FAIL_LOAD",
      windowId: win.id,
      errorCode,
      errorDescription,
      validatedURL,
      isMainFrame
    });
  });

  webContents.on("render-process-gone", (event, details) => {
    log("error", "renderer", "render-process-gone", {
      code: "E_RENDERER_GONE",
      windowId: win.id,
      details
    });
  });

  webContents.on("console-message", (event, level, message, line, sourceId) => {
    const rendererLevelMap = {
      0: "info",
      1: "warn",
      2: "error",
      3: "info",
      4: "debug"
    };
    const mappedLevel = rendererLevelMap[level] || "info";
    if (mappedLevel === "debug" && !LOG_VERBOSE_EVENTS) {
      return;
    }
    log(mappedLevel, "renderer", "console", {
      windowId: win.id,
      level,
      message,
      line,
      sourceId
    });
  });
}

function sanitizeUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch (_) {
    return rawUrl;
  }
}

function installHttpLogging() {
  if (httpLoggingInitialized || !LOG_HTTP) {
    return;
  }

  const requestTimings = new Map();

  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (!details.url.startsWith(BASE_URL)) {
      callback({ cancel: false });
      return;
    }

    requestTimings.set(details.id, Date.now());
    log("info", "renderer", "http.request", {
      requestId: details.id,
      method: details.method,
      url: sanitizeUrl(details.url),
      resourceType: details.resourceType
    });
    callback({ cancel: false });
  });

  session.defaultSession.webRequest.onCompleted((details) => {
    if (!details.url.startsWith(BASE_URL)) {
      return;
    }

    const startedAt = requestTimings.get(details.id);
    requestTimings.delete(details.id);
    log("info", "renderer", "http.response", {
      requestId: details.id,
      method: details.method,
      url: sanitizeUrl(details.url),
      statusCode: details.statusCode,
      fromCache: details.fromCache,
      durationMs: startedAt ? Date.now() - startedAt : undefined
    });
  });

  session.defaultSession.webRequest.onErrorOccurred((details) => {
    if (!details.url.startsWith(BASE_URL)) {
      return;
    }

    const startedAt = requestTimings.get(details.id);
    requestTimings.delete(details.id);
    log("error", "renderer", "http.error", {
      code: "E_HTTP_REQUEST",
      requestId: details.id,
      method: details.method,
      url: sanitizeUrl(details.url),
      error: details.error,
      durationMs: startedAt ? Date.now() - startedAt : undefined
    });
  });

  httpLoggingInitialized = true;
  log("info", "main", "http.logging.installed", { baseUrl: BASE_URL });
}

function installProcessLogging() {
  process.on("uncaughtException", (error) => {
    log("error", "main", "process.uncaughtException", {
      code: "E_UNCAUGHT_EXCEPTION",
      error: normalizeError(error)
    });
  });

  process.on("unhandledRejection", (reason) => {
    log("error", "main", "process.unhandledRejection", {
      code: "E_UNHANDLED_REJECTION",
      reason: reason instanceof Error ? normalizeError(reason) : reason
    });
  });

  process.on("warning", (warning) => {
    log("warn", "main", "process.warning", {
      warning: normalizeError(warning)
    });
  });

  process.on("beforeExit", (code) => {
    log("info", "main", "process.beforeExit", { code });
  });

  process.on("exit", (code) => {
    log("info", "main", "process.exit", { code });
  });
}

async function createWindow() {
  startBackend();

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    icon: ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true
    }
  });

  log("info", "main", "window.created", {
    windowId: win.id,
    width: 1400,
    height: 900
  });

  attachWindowLogging(win);
  installHttpLogging();

  const loadingHTML = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body {
          background: #0a1a15;
          color: #f5f5e9;
          font-family: 'Space Mono', monospace;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 100vh;
          margin: 0;
        }
        .loading-container {
          text-align: center;
        }
        .spinner {
          width: 48px;
          height: 48px;
          border: 3px solid rgba(181, 164, 139, 0.2);
          border-top-color: #b5a48b;
          border-radius: 50%;
          animation: spin 1s linear infinite;
          margin: 0 auto 24px;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        h1 {
          font-family: 'Syne', sans-serif;
          text-transform: uppercase;
          font-size: 32px;
          margin: 0 0 8px;
          background: linear-gradient(135deg, #f5f5e9 0%, #b5a48b 50%, #f5f5e9 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        p {
          opacity: 0.6;
          font-size: 12px;
          letter-spacing: 0.2em;
          text-transform: uppercase;
        }
      </style>
    </head>
    <body>
      <div class="loading-container">
        <div class="spinner"></div>
        <h1>YAP-A-TrON</h1>
        <p>Initializing System...</p>
      </div>
    </body>
    </html>
  `;

  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loadingHTML)}`);

  try {
    await waitForBackend(BASE_URL, 30000);
    log("info", "main", "frontend.load.start", { url: BASE_URL });
    await win.loadURL(BASE_URL);
    log("info", "main", "frontend.load.success", { url: BASE_URL });
  } catch (error) {
    log("error", "main", "frontend.load.failed", {
      code: "E_FRONTEND_LOAD",
      error: normalizeError(error)
    });

    const errorHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body {
            background: #0a1a15;
            color: #f5f5e9;
            font-family: 'Space Mono', monospace;
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100vh;
            margin: 0;
          }
          .error-container {
            text-align: center;
            padding: 48px;
          }
          h1 {
            font-family: 'Syne', sans-serif;
            color: #ef4444;
            font-size: 24px;
          }
          p {
            opacity: 0.6;
            font-size: 12px;
            margin-top: 16px;
          }
        </style>
      </head>
      <body>
        <div class="error-container">
          <h1>SYSTEM ERROR</h1>
          <p>Failed to connect to backend server</p>
          <p style="font-size: 10px; margin-top: 24px;">${error.message}</p>
        </div>
      </body>
      </html>
    `;

    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorHTML)}`);
  }
}

installProcessLogging();

app.whenReady().then(() => {
  logSystemInfo();
  log("info", "main", "app.whenReady", { pid: process.pid });
  createWindow().catch((error) => {
    log("error", "main", "window.create.failed", {
      code: "E_CREATE_WINDOW",
      error: normalizeError(error)
    });
    app.quit();
  });
});

app.on("activate", () => {
  log("info", "main", "app.activate", { windowCount: BrowserWindow.getAllWindows().length });
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().catch((error) => {
      log("error", "main", "window.recreate.failed", {
        code: "E_RECREATE_WINDOW",
        error: normalizeError(error)
      });
    });
  }
});

app.on("window-all-closed", () => {
  log("info", "main", "app.window-all-closed", { platform: process.platform });
  stopBackend("window-all-closed");
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  log("info", "main", "app.before-quit", {});
  stopBackend("before-quit");
});

app.on("quit", (event, exitCode) => {
  log("info", "main", "app.quit", { exitCode });
});
