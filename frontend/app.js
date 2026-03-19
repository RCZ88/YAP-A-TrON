// ============================================
// app.js - Voice Workspace Application v1.2.5
// Refactored with Module Pattern
// ============================================

// ============================================
// GLOBAL HELPER FUNCTIONS (Must be defined first)
// ============================================

function resolveProcessStages(inputType, outputType, useAI) {
  // inputType: "voice" | "text"
  // outputType: "summary" | "todos" | "ideas" | "key_points" |
  //             "transcript" | "raw"
  // useAI: true | false

  const STAGES = {
    TRANSCRIBE:  { id: "transcribe",  label: "TRANSCRIBING AUDIO",   icon: "mic" },
    AI_PROCESS:  { id: "ai_process",  label: "AI PROCESSING",        icon: "auto_awesome" },
    FORMAT:      { id: "format",      label: "FORMATTING OUTPUT",     icon: "article" },
    SAVE:        { id: "save",        label: "SAVING TO DATABASE",    icon: "save" },
  };

  const stages = [];

  // Step 1: transcription only happens for voice input
  if (inputType === "voice") {
    stages.push(STAGES.TRANSCRIBE);
  }

  // Step 2: AI processing only if useAI is true AND outputType
  // is not "raw" or "transcript" (those don't need AI)
  const noAIOutputs = ["raw", "transcript"];
  if (useAI && !noAIOutputs.includes(outputType)) {
    stages.push(STAGES.AI_PROCESS);
    stages.push(STAGES.FORMAT);
  }

  // Step 3: saving always happens last
  stages.push(STAGES.SAVE);

  return stages;
}

function mapPromptToOutputType(promptId) {
    if (promptId === "extract_todos") return "todos";
    if (promptId === "extract_ideas") return "ideas";
    if (promptId === "create_summary") return "summary";
    if (promptId === "key_points") return "key_points";
    if (promptId === "tidy_transcript") return "transcript";
    if (promptId === "raw") return "raw";
    return "summary"; // default
}

const ProcessManager = {
    jobs: new Map(),  // jobId → job object
    activeJobId: null,
    _nextId: 1,

    createJob(inputType, outputType, useAI, label) {
      const jobId = `job_${this._nextId++}`;
      const stages = resolveProcessStages(inputType, outputType, useAI);
      const job = {
        id: jobId,
        label: label || `${inputType.toUpperCase()} → ${outputType.toUpperCase()}`,
        inputType,
        outputType,
        useAI,
        stages: stages.map(s => ({ ...s, status: "pending" })),
        currentStageIndex: 0,
        status: "running",  // "running" | "done" | "error"
        progress: 0,        // 0-100
        result: null,
        error: null,
        startedAt: Date.now(),
        logEntries: [],     // Detailed process log
      };
      this.jobs.set(jobId, job);
      this.activeJobId = jobId;
      if (typeof ProcessManagerUI !== 'undefined' && ProcessManagerUI.render) {
        ProcessManagerUI.render();
        ProcessManagerUI.setActive(jobId);
      }
      UI.appendSystemLog("JOB_START", job.label);
      return jobId;
    },

    advanceStage(jobId) {
      const job = this.jobs.get(jobId);
      if (!job) return;
      if (job.stages[job.currentStageIndex]) {
        job.stages[job.currentStageIndex].status = "done";
      }
      job.currentStageIndex++;
      if (job.stages[job.currentStageIndex]) {
        job.stages[job.currentStageIndex].status = "active";
        UI.appendSystemLog("STAGE", job.stages[job.currentStageIndex].label);
      }
      job.progress = Math.round(
        (job.currentStageIndex / job.stages.length) * 100
      );
      if (typeof ProcessManagerUI !== 'undefined' && ProcessManagerUI.updateJob) {
        ProcessManagerUI.updateJob(jobId);
      }
    },

    completeJob(jobId, result) {
      const job = this.jobs.get(jobId);
      if (!job) {
        console.error("[completeJob] Job not found:", jobId);
        return;
      }
      console.log("[completeJob] Completing job:", jobId, "with result:", result);
      job.stages.forEach(s => s.status = "done");
      job.status = "done";
      job.progress = 100;
      job.result = result;
      console.log("[completeJob] Job.result set to:", job.result);
      if (typeof ProcessManagerUI !== 'undefined' && ProcessManagerUI.updateJob) {
        ProcessManagerUI.updateJob(jobId);
      }
      UI.appendSystemLog("JOB_DONE", job.label);
    },

    failJob(jobId, error) {
      const job = this.jobs.get(jobId);
      if (!job) return;
      if (job.stages[job.currentStageIndex]) {
        job.stages[job.currentStageIndex].status = "error";
      }
      job.status = "error";
      job.error = error;
      if (typeof ProcessManagerUI !== 'undefined' && ProcessManagerUI.updateJob) {
        ProcessManagerUI.updateJob(jobId);
      }
      UI.appendSystemLog("JOB_ERR", `${job.label}: ${error}`);
    },

    removeJob(jobId) {
      const job = this.jobs.get(jobId);
      if (!job) return;
      UI.appendSystemLog("JOB_REMOVE", `Removed: ${job.label}`);
      this.jobs.delete(jobId);
      // If removed job was active, switch to another job or clear
      if (this.activeJobId === jobId) {
        const remainingJobs = Array.from(this.jobs.values());
        this.activeJobId = remainingJobs.length > 0 ? remainingJobs[0].id : null;
      }
      // If no jobs left, hide terminal
      if (this.jobs.size === 0 && typeof ProcessManagerUI !== 'undefined' && ProcessManagerUI.render) {
        ProcessManagerUI.render();
      }
    },

    getJob(jobId) { return this.jobs.get(jobId); },
    getAllJobs() { return Array.from(this.jobs.values()); },
  };

  const ProcessManagerUI = {
    panelEl: null,
    isCollapsed: false,
    timerInterval: null,

    init() {
      this.panelEl = document.getElementById('process-terminal');
      if (this.panelEl) {
        const minBtn = document.getElementById('process-terminal-minimize');
        if (minBtn) {
            minBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.isCollapsed = !this.isCollapsed;
                this.panelEl.classList.toggle('collapsed', this.isCollapsed);
                document.body.classList.toggle('process-terminal-collapsed', this.isCollapsed);
                const icon = minBtn.querySelector('.material-symbols-outlined');
                if (icon) {
                    icon.textContent = this.isCollapsed ? 'keyboard_arrow_up' : 'keyboard_arrow_down';
                }
            });
        }
        const terminalHeader = document.getElementById('process-terminal-header');
        if (terminalHeader) {
          terminalHeader.addEventListener('click', (e) => {
            if (this.isCollapsed) {
              this.isCollapsed = false;
              this.panelEl.classList.remove('collapsed');
              document.body.classList.remove('process-terminal-collapsed');
              const minBtn = document.getElementById('process-terminal-minimize');
              if (minBtn) {
                  const icon = minBtn.querySelector('.material-symbols-outlined');
                  if (icon) icon.textContent = 'keyboard_arrow_down';
              }
            }
          });
        }
        // Event delegation for VIEW RESULT button
        const processDetail = document.getElementById('process-detail');
        if (processDetail) {
          processDetail.addEventListener('click', (e) => {
            const btn = e.target.closest('#process-view-result-btn');
            if (!btn) return;
            const jobId = btn.dataset.jobId;
            const job = ProcessManager.getJob(jobId);
            console.log("[process-view-result-btn] Clicked, jobId:", jobId);
            console.log("[process-view-result-btn] Job object:", job);
            console.log("[process-view-result-btn] Job.result:", job?.result);
            console.log("[process-view-result-btn] showPromptResult exists:", typeof showPromptResult === 'function');
            if (job?.result && typeof showPromptResult === 'function') {
              console.log("[process-view-result-btn] Calling showPromptResult with:", job.result);
              showPromptResult(job.result);
            } else {
              console.warn("[process-view-result-btn] Cannot show result:", { 
                hasJob: !!job, 
                hasResult: !!job?.result, 
                hasShowPromptResult: typeof showPromptResult === 'function',
                jobKeys: job ? Object.keys(job) : 'N/A'
              });
            }
          });
        }
        // Sync terminal visibility with current job state
        this.render();
      }
    },

    startLiveTimer() {
      // Clear any existing interval
      if (this.timerInterval) {
        clearInterval(this.timerInterval);
      }
      
      // Update elapsed time every second
      this.timerInterval = setInterval(() => {
        const job = ProcessManager.getJob(ProcessManager.activeJobId);
        if (job && job.status === 'running') {
          const elapsedEl = this.panelEl.querySelector('.process-elapsed');
          if (elapsedEl) {
            elapsedEl.textContent = this._elapsed(job.startedAt);
          }
        }
      }, 1000);
    },

    stopLiveTimer() {
      if (this.timerInterval) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }
    },

    render() {
      if (!this.panelEl) return;
      const jobs = ProcessManager.getAllJobs();

      // Debug logging
      console.log('[ProcessManagerUI.render] Panel element:', this.panelEl);
      console.log('[ProcessManagerUI.render] Jobs count:', jobs.length);
      console.log('[ProcessManagerUI.render] Has hidden class:', this.panelEl.classList.contains('hidden'));

      if (jobs.length === 0) {
        this.panelEl.classList.add('hidden');
        document.body.classList.remove('process-terminal-visible', 'process-terminal-collapsed');
        console.log('[ProcessManagerUI.render] Added hidden class');
        return;
      } else {
        this.panelEl.classList.remove('hidden');
        document.body.classList.add('process-terminal-visible');
        // Preserve collapsed state
        if (this.isCollapsed) {
          document.body.classList.add('process-terminal-collapsed');
        }
        console.log('[ProcessManagerUI.render] Removed hidden class');
      }

      // Update count
      const countEl = document.getElementById('process-terminal-count');
      if (countEl) {
          const running = jobs.filter(j => j.status === 'running').length;
          countEl.textContent = `[ ${running} ACTIVE / ${jobs.length} TOTAL ]`;
      }

      // Render job tab strip
      const tabStrip = this.panelEl.querySelector('#process-tabs');
      if (tabStrip) {
        tabStrip.innerHTML = jobs.map(job => `
            <div class="process-tab ${job.id === ProcessManager.activeJobId ? 'active' : ''} ${job.status === 'done' ? 'completed' : ''}" data-job-id="${job.id}">
              <span class="process-tab-status"></span>
              <span class="process-tab-label">${job.label}</span>
              <span class="process-tab-percent">${job.progress}%</span>
              <button class="process-tab-close" data-job-id="${job.id}" title="Close">
                <span class="material-symbols-outlined">close</span>
              </button>
            </div>
        `).join('');

        // Wire tab click events
        tabStrip.querySelectorAll('.process-tab').forEach(btn => {
            btn.addEventListener('click', (e) => {
            // Don't switch tabs if close button was clicked
            if (e.target.closest('.process-tab-close')) return;
            ProcessManager.activeJobId = btn.dataset.jobId;
            this.setActive(btn.dataset.jobId);
            });
        });
        
        // Wire close button click events
        tabStrip.querySelectorAll('.process-tab-close').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const jobId = btn.dataset.jobId;
            ProcessManager.removeJob(jobId);
            this.render();
          });
        });
      }

      this.renderActiveJob();
    },

    setActive(jobId) {
      ProcessManager.activeJobId = jobId;
      this.render();
    },

    updateJob(jobId) {
      this.render();
    },

    renderActiveJob() {
      const job = ProcessManager.getJob(ProcessManager.activeJobId);
      if (!job) return;
      const detail = this.panelEl.querySelector('#process-detail');
      if (!detail) return;

      // Map status to display text
      const statusDisplay = {
        'pending': 'PENDING',
        'active': 'IN PROGRESS...',
        'done': 'DONE',
        'complete': 'DONE',
        'error': 'FAILED'
      };

      detail.innerHTML = `
        <div class="process-stages-container">
          ${job.stages.map(stage => `
            <div class="process-stage-row ${stage.status}">
              <div class="process-stage-icon">
                <span class="material-symbols-outlined">${stage.icon}</span>
              </div>
              <span class="process-stage-label">${stage.label}</span>
              <span class="process-stage-status">${statusDisplay[stage.status] || stage.status.toUpperCase()}</span>
            </div>
          `).join('')}
        </div>
        ${job.status === 'done' ? `
          <div class="process-actions">
            <button id="process-view-result-btn" class="view-result-btn" data-job-id="${job.id}">
              <span class="material-symbols-outlined">visibility</span>
              VIEW RESULT <span class="arrow-right">›</span>
            </button>
          </div>
        ` : ''}
      `;
    },

    _elapsed(startedAt) {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      return s < 60 ? `${s}s` : `${Math.floor(s/60)}m ${s%60}s`;
    },
  };

// Process Confirmation Modal functions (global scope)
window.showProcessConfirmationModal = function() {
    const modal = document.getElementById("process-confirmation-modal");
    if (modal) {
        modal.classList.remove("hidden");
        document.body.classList.add("popup-active");
    }
};

window.hideProcessConfirmationModal = function() {
    const modal = document.getElementById("process-confirmation-modal");
    if (modal) {
        modal.classList.add("hidden");
        document.body.classList.remove("popup-active");
    }
};

// Save raw transcript directly without AI processing (global scope)
window.saveRawTranscriptDirectly = async function(projectId, retryCount = 0) {
    const chunks = State.getAudioChunks();
    if (!chunks || chunks.length === 0) {
        UI.setStatus("No recording available", true);
        return;
    }

    const jobId = ProcessManager.createJob("voice", "transcript", false, "SAVE RAW TRANSCRIPT");

    try {
        UI.setStatus("Saving raw transcript...", false);
        ProcessManager.advanceStage(jobId); // Transcribing stage

        const formData = new FormData();
        formData.append("file", new Blob(chunks, { type: "audio/wav" }), "rec.wav");
        formData.append("project_id", projectId || "");
        formData.append("capture_mode", State.get("activeCaptureMode") || "session_summary");
        formData.append("skip_ai_processing", "true");

        // Use the process endpoint but it will just save transcript
        const resp = await fetch(`${Config.API_URL}/api/v1/process`, {
            method: "POST",
            body: formData
        });

        const result = await resp.json();

        if (result.transcript_id) {
            UI.setStatus("✓ Raw transcript saved! View in Transcripts tab.", false);
            State.clearAudioChunks();
            ProcessManager.completeJob(jobId, result);
        } else if (result.status === "failed" && result.raw_transcript) {
            // Processing failed but transcript was saved
            UI.setStatus("✓ Transcript saved (AI processing unavailable).", true);
            State.clearAudioChunks();
            ProcessManager.completeJob(jobId, result);
        } else if (result.error) {
            throw new Error(result.error);
        } else {
            throw new Error("Failed to save transcript");
        }
    } catch (e) {
        // Retry logic - try up to 3 times on network errors
        if (retryCount < 3 && (e.message.includes("Network") || e.message.includes("fetch") || e.message.includes("Failed to save"))) {
            UI.setStatus(`Save failed, retrying... (${retryCount + 1}/3)`, true);
            await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1))); // Exponential backoff
            return window.saveRawTranscriptDirectly(projectId, retryCount + 1);
        }
        UI.setStatus("Failed to save: " + e.message, true);
        ProcessManager.failJob(jobId, e.message);
    }
};

// Save manual text directly without AI processing (global scope)
window.saveRawTextDirectly = async function(projectId, retryCount = 0) {
    const text = State.get("pendingManualText");
    if (!text || !text.trim()) {
        UI.setStatus("No text available", true);
        return;
    }

    const jobId = ProcessManager.createJob("text", "transcript", false, "SAVE RAW TEXT");

    try {
        UI.setStatus("Saving raw text transcript...", false);
        ProcessManager.advanceStage(jobId); // Formatting stage

        const formData = new FormData();
        formData.append("text", text);
        formData.append("prompt_id", "tidy_transcript");
        formData.append("project_id", projectId || "");
        formData.append("capture_mode", State.get("activeCaptureMode") || "session_summary");
        formData.append("destination_mode", State.get("promptDestinationMode") || "existing_project");
        formData.append("destination_project_id", projectId || "");
        formData.append("skip_ai_processing", "true");
        formData.append("llm_provider", State.get("llmProvider") || "openrouter");

        const resp = await fetch(`${Config.API_URL}/api/v1/process_text`, {
            method: "POST",
            body: formData
        });

        const result = await resp.json();

        if (result.status === "success" && result.transcript_id) {
            UI.setStatus("Transcript saved from text input.", false);
            State.set("pendingManualText", null);
            if (UI.els.manualTextInput) {
                UI.els.manualTextInput.value = "";
            }
            if (UI.els.manualWordCount) {
                UI.els.manualWordCount.textContent = "0";
            }
            ProcessManager.completeJob(jobId, result);
        } else {
            throw new Error(result.error || "Failed to save text transcript");
        }
    } catch (e) {
        if (retryCount < 3 && (e.message.includes("Network") || e.message.includes("fetch") || e.message.includes("Failed to save"))) {
            UI.setStatus(`Save failed, retrying... (${retryCount + 1}/3)`, true);
            await new Promise(resolve => setTimeout(resolve, 1000 * (retryCount + 1)));
            return window.saveRawTextDirectly(projectId, retryCount + 1);
        }
        UI.setStatus("Failed to save text: " + e.message, true);
        ProcessManager.failJob(jobId, e.message);
    }
};

// ============================================
// STATE MODULE - Centralized state management
// ============================================
const State = (() => {
    const _state = {
        currentView: "record",
        selectedProjectId: null,
        selectedProjectDetailId: null,
        selectedProjectDetailTab: "overview",
        lastSessionBackView: "transcripts",
        lastSessionProjectDetailId: null,
        currentSessionId: null,
        reprocessingSessionId: null,
        activeCaptureMode: "session_summary",
        pendingSessionIdForAssign: null,
        pendingInputResolver: null,
        pendingConfirmResolver: null,
        pendingTodoPreviewResolver: null,
        pendingAudioChunks: null,
        modalClosedWithoutProcessing: false,
        shouldPreserveChunks: true,
        promptDestinationProjectId: null,
        promptDestinationMode: "no_project",
        pendingPromptData: null,
        editingPromptId: null,
        testingPromptId: null,
        minimizedPromptModal: false,
        selectedDestinations: [], // Multi-destination: stores ['prompt', 'ideas', 'todos', 'project']
        selectedPromptIds: [],
        minimizedPromptResult: false,
        processingPollingController: null, // For canceling polling
        inputMode: "voice",
        pendingManualText: null,
        isProjectSelectorOpen: false,
        manualTextFontSize: parseInt(localStorage.getItem("manualTextFontSize")) || 3, // Default to level 3 (text-xl)
        hidePromptOptions: false, // Hide prompt list for quick actions
        quickSaveMode: false, // Skip AI processing mode
        llmProvider: localStorage.getItem("llmProvider") || "openrouter"
    };

    return {
        get: (key) => _state[key],
        set: (key, value) => { _state[key] = value; },
        getAll: () => ({ ..._state }),
        preserveAudioChunks: (chunks) => { _state.pendingAudioChunks = chunks; },
        getAudioChunks: () => _state.pendingAudioChunks,
        clearAudioChunks: () => { _state.pendingAudioChunks = null; },
        setModalClosedWithoutProcessing: (closed) => { _state.modalClosedWithoutProcessing = closed; },
        getModalClosedWithoutProcessing: () => _state.modalClosedWithoutProcessing,
        setShouldPreserveChunks: (preserve) => { _state.shouldPreserveChunks = preserve; },
        getShouldPreserveChunks: () => _state.shouldPreserveChunks,
        resetModalState: () => {
            _state.modalClosedWithoutProcessing = false;
            _state.shouldPreserveChunks = true;
            _state.promptDestinationMode = "no_project";
        }
    };
})();

// ============================================
// CONFIG MODULE
// ============================================
const Config = (() => {
    return {
        API_URL: window.location.origin === "null" ? "http://localhost:8000" : window.location.origin,
        DEBUG: localStorage.getItem("debug") === "1"
    };
})();

// ============================================
// QUICK ACTIONS CONFIG MODULE
// ============================================
const QuickActionsConfig = (() => {
    const STORAGE_KEY = "quickActionsConfig";

    const defaultActions = [
        { id: "record", label: "Record", ref: "000_REC", icon: "mic", enabled: true },
        { id: "idea", label: "Ideas", ref: "001_IDE", icon: "lightbulb", enabled: true },
        { id: "todo", label: "Todos", ref: "002_TDO", icon: "check_circle", enabled: true },
        { id: "project_note", label: "Projects", ref: "003_NTE", icon: "folder", enabled: true },
        { id: "attachments", label: "Attachments", ref: "005_ATT", icon: "attach_file", enabled: true },
        { id: "transcripts", label: "Transcripts", ref: "006_TRN", icon: "transcript", enabled: true },
        { id: "prompts", label: "Prompts", ref: "007_PRM", icon: "auto_awesome", enabled: true }
    ];

    function load() {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                // Merge with defaults to ensure all fields exist
                // Start with a copy of all default actions
                const merged = defaultActions.map(defaultItem => {
                    const storedItem = parsed.find(s => s.id === defaultItem.id);
                    if (storedItem) {
                        // Use stored settings for existing items
                        return {
                            ...defaultItem,
                            ...storedItem,
                            enabled: storedItem.enabled !== undefined ? storedItem.enabled : true
                        };
                    }
                    // Return default for new items not in stored config
                    return { ...defaultItem };
                });
                return merged;
            }
        } catch (e) {
            console.error("[QuickActionsConfig] Error loading config:", e);
        }
        // Return fresh copy of defaults if no stored config or error
        return [...defaultActions];
    }

    function save(config) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
            return true;
        } catch (e) {
            console.error("[QuickActionsConfig] Error saving config:", e);
            return false;
        }
    }

    function toggle(id) {
        const config = load();
        const item = config.find(a => a.id === id);
        if (item) {
            item.enabled = !item.enabled;
            save(config);
        }
        return config;
    }

    function moveUp(index) {
        if (index <= 0) return load();
        const config = load();
        [config[index - 1], config[index]] = [config[index], config[index - 1]];
        save(config);
        return config;
    }

    function moveDown(index) {
        const config = load();
        if (index >= config.length - 1) return config;
        [config[index], config[index + 1]] = [config[index + 1], config[index]];
        save(config);
        return config;
    }

    function reset() {
        localStorage.removeItem(STORAGE_KEY);
        return [...defaultActions];
    }

    function getEnabled() {
        return load().filter(a => a.enabled);
    }

    return { load, save, toggle, moveUp, moveDown, reset, getEnabled };
})();

// ============================================
// QUICK ACTIONS SETTINGS MODULE
// ============================================
const QuickActionsSettings = (() => {
    const modal = document.getElementById("quick-actions-settings-modal");
    const listEl = document.getElementById("quick-actions-settings-list");

    function open() {
        if (modal) {
            modal.classList.remove("hidden");
            document.body.classList.add("popup-active");
            render();
        }
    }

    function close() {
        if (modal) {
            modal.classList.add("hidden");
            document.body.classList.remove("popup-active");
        }
    }

    function render() {
        if (!listEl) return;

        const config = QuickActionsConfig.load();

        listEl.innerHTML = config.map((action, index) => `
            <div class="quick-action-setting-item ${!action.enabled ? 'disabled' : ''}" data-index="${index}" data-id="${action.id}">
                <span class="material-symbols-outlined quick-action-drag-handle" title="Drag to reorder">drag_indicator</span>

                <div class="quick-action-setting-info">
                    <div class="quick-action-setting-icon">
                        <span class="material-symbols-outlined">${action.icon}</span>
                    </div>
                    <div class="quick-action-setting-name">
                        <span class="quick-action-setting-title">${action.label}</span>
                        <span class="quick-action-setting-ref">${action.ref}</span>
                    </div>
                </div>

                <div class="quick-action-setting-controls">
                    <button class="quick-action-reorder-btn" data-index="${index}" data-direction="up" ${index === 0 ? 'disabled' : ''} title="Move up">
                        <span class="material-symbols-outlined text-sm">keyboard_arrow_up</span>
                    </button>
                    <button class="quick-action-reorder-btn" data-index="${index}" data-direction="down" ${index === config.length - 1 ? 'disabled' : ''} title="Move down">
                        <span class="material-symbols-outlined text-sm">keyboard_arrow_down</span>
                    </button>
                    <div class="toggle-switch ${action.enabled ? 'toggle-active' : ''}" data-index="${index}">
                        <div class="toggle-knob"></div>
                    </div>
                </div>
            </div>
        `).join("");

        // Attach event handlers for reorder buttons
        listEl.querySelectorAll('.quick-action-reorder-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.currentTarget.dataset.index);
                const direction = e.currentTarget.dataset.direction;
                moveItem(index, direction);
            });
        });

        // Attach event handlers for toggle switches
        listEl.querySelectorAll('.toggle-switch').forEach(toggle => {
            toggle.addEventListener('click', (e) => {
                const index = parseInt(e.currentTarget.dataset.index);
                toggleItem(index);
            });
        });
    }

    function moveItem(index, direction) {
        let newConfig;
        if (direction === 'up') {
            newConfig = QuickActionsConfig.moveUp(index);
        } else {
            newConfig = QuickActionsConfig.moveDown(index);
        }
        render();
        return newConfig;
    }

    function toggleItem(index) {
        const config = QuickActionsConfig.load();
        const action = config[index];
        if (action) {
            action.enabled = !action.enabled;
            QuickActionsConfig.save(config);
            render();
        }
    }

    function save() {
        const config = QuickActionsConfig.load();
        QuickActionsConfig.save(config);
        renderDashboard();
        close();
    }

    function reset() {
        QuickActionsConfig.reset();
        render();
    }

    return { open, close, render, moveItem, toggleItem, save, reset };
})();

// ============================================
// UTILS MODULE
// ============================================
const Utils = (() => {
    const { DEBUG } = Config;
    function debugLog(event, payload = {}) {
        if (DEBUG) console.log("[voice-workspace]", event, payload);
    }
    function escapeHtml(value) {
        return (value || "").toString()
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;");
    }
    function isValidUrl(string) {
        try {
            new URL(string);
            return true;
        } catch (_) {
            return false;
        }
    }
    function getLinkMetadata(url) {
        let type = 'link';
        let thumbnail = null;
        let icon = 'link';

        if (url.includes('youtube.com') || url.includes('youtu.be')) {
            type = 'youtube';
            icon = 'play_circle';
            const videoId = url.includes('v=') ? url.split('v=')[1].split('&')[0] : (url.includes('youtu.be/') ? url.split('youtu.be/')[1].split('?')[0] : null);
            if (videoId) thumbnail = `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
        } else if (url.includes('tiktok.com')) {
            type = 'tiktok';
            icon = 'movie';
        } else if (url.includes('instagram.com')) {
            type = 'instagram';
            icon = 'photo_camera';
        } else if (url.includes('github.com')) {
            type = 'github';
            icon = 'code';
        }

        return { type, thumbnail, icon };
    }
    function renderMarkdown(text) {
        if (!text) return '';
        if (typeof marked === 'undefined' || typeof DOMPurify === 'undefined') {
            console.warn('[renderMarkdown] marked.js or DOMPurify not loaded, returning plain text');
            return escapeHtml(text).replace(/\n/g, '<br>');
        }
        const rawHtml = marked.parse(text);
        return DOMPurify.sanitize(rawHtml);
    }
    return { debugLog, escapeHtml, isValidUrl, getLinkMetadata, countWords: (text) => text ? text.trim().split(/\s+/).filter(w => w.length > 0).length : 0, renderMarkdown };
})();

// Helper function to insert text at cursor position in textarea
function insertPlaceholderAtCursor(textarea, placeholder) {
    if (!textarea) return;

    const startPos = textarea.selectionStart;
    const endPos = textarea.selectionEnd;
    const currentValue = textarea.value;

    // Insert placeholder at cursor position
    textarea.value = currentValue.substring(0, startPos) + placeholder + currentValue.substring(endPos);

    // Move cursor after the inserted placeholder
    const newPos = startPos + placeholder.length;
    textarea.selectionStart = newPos;
    textarea.selectionEnd = newPos;
    textarea.focus();
}

// ============================================
// SHARED HELPER FUNCTIONS
// ============================================

/**
 * Add prompt results (todos, ideas, key points) to a project
 * @param {string} projectId - The project ID to add items to
 * @param {object} promptData - The prompt result data containing generated_todos, extracted_ideas, key_points
 */

// Track pending additions to prevent race condition duplicates
const _pendingAdditions = {
    todos: new Set(),
    ideas: new Set()
};

async function addPromptResultsToProject(projectId, promptData) {
    const todos = promptData.generated_todos || [];
    const ideas = promptData.extracted_ideas || [];
    const keyPoints = promptData.key_points || [];
    const rawTranscript = promptData.raw_transcript || promptData.transcript || "";

    // Check if we have any structured data to add
    const hasStructuredData = todos.length > 0 || ideas.length > 0 || keyPoints.length > 0;

    // If no structured data but we have transcript, the transcript is already saved as a session
    if (!hasStructuredData && rawTranscript) {
        UI.setStatus("✓ Transcript already saved to session! View it in the Transcripts tab.", false);
        return 0;
    }

    if (!hasStructuredData) {
        UI.setStatus("Nothing to add - no todos or ideas extracted", true);
        return 0;
    }

    // Show loading state on add button if it exists
    const addBtn = document.getElementById("prompt-add-btn");
    const originalBtnText = addBtn?.textContent;
    if (addBtn) {
        addBtn.disabled = true;
        addBtn.innerHTML = `<span class="material-symbols-outlined animate-spin text-xs">progress_activity</span> Adding...`;
    }

    try {
        // Fetch existing items to prevent duplicates (only if projectId is provided)
        let existingTodos = new Set();
        let existingIdeas = new Set();
        
        if (projectId) {
            const [existingTodosResp, existingIdeasResp] = await Promise.all([
                API.getTodos(projectId),
                API.getIdeas(false, projectId)
            ]);
            existingTodos = new Set((existingTodosResp.data || []).map(t => t.content?.toLowerCase().trim()));
            existingIdeas = new Set((existingIdeasResp.data || []).map(i => i.content?.toLowerCase().trim()));
        }

        let addedCount = 0;

        // Add todos (skip duplicates - check both existing and pending)
        for (const todoText of todos) {
            if (!todoText.trim()) continue;
            const normalizedText = todoText.toLowerCase().trim();
            const hash = `${projectId || 'global'}:${normalizedText}`;

            if (projectId && existingTodos.has(normalizedText)) {
                console.log("Skipping duplicate todo:", todoText);
                continue;
            }

            // Mark as pending
            _pendingAdditions.todos.add(hash);

            try {
                await API.createTodo({
                    content: todoText,
                    project_id: projectId || null,  // null for global todos
                    priority: "medium"
                });
                addedCount++;
            } catch (e) {
                console.error("Failed to create todo:", e);
            } finally {
                // Remove from pending
                _pendingAdditions.todos.delete(hash);
            }
        }

        // Add ideas (skip duplicates - check both existing and pending)
        for (const ideaText of ideas) {
            if (!ideaText.trim()) continue;
            const normalizedText = ideaText.toLowerCase().trim();
            const hash = `${projectId || 'global'}:${normalizedText}`;

            if (projectId && existingIdeas.has(normalizedText)) {
                console.log("Skipping duplicate idea:", ideaText);
                continue;
            }

            // Mark as pending
            _pendingAdditions.ideas.add(hash);

            try {
                await API.createIdea({
                    content: ideaText,
                    project_id: projectId || null  // null for global ideas
                });
                addedCount++;
            } catch (e) {
                console.error("Failed to create idea:", e);
            } finally {
                // Remove from pending
                _pendingAdditions.ideas.delete(hash);
            }
        }

        // Add key points as ideas if there are no extracted ideas
        if (ideas.length === 0 && keyPoints.length > 0) {
            for (const point of keyPoints) {
                if (!point.trim()) continue;
                const normalizedText = `[Key Point] ${point}`.toLowerCase().trim();
                const hash = `${projectId}:${normalizedText}`;

                if (existingIdeas.has(normalizedText) || _pendingAdditions.ideas.has(hash)) {
                    console.log("Skipping duplicate key point:", point);
                    continue;
                }
                
                // Mark as pending
                _pendingAdditions.ideas.add(hash);
                
                try {
                    await API.createIdea({
                        content: `[Key Point] ${point}`,
                        project_id: projectId
                    });
                    addedCount++;
                } catch (e) {
                    console.error("Failed to create idea from key point:", e);
                } finally {
                    // Remove from pending
                    _pendingAdditions.ideas.delete(hash);
                }
            }
        }

        UI.setStatus(`Added ${addedCount} items to project`);

        // Refresh the current view if we're in project detail
        const currentProjectId = State.get("selectedProjectDetailId");
        if (currentProjectId === projectId) {
            // Refresh todos and ideas in project detail view
            Projects.loadTodos(currentProjectId);
            Projects.loadIdeas(currentProjectId);
        }

        // Also refresh the main todos/ideas views if they're open
        if (!UI.els.todosView?.classList.contains("hidden")) {
            Todos.load();
        }
        if (!UI.els.ideasView?.classList.contains("hidden")) {
            Ideas.load();
        }

        return addedCount;

    } catch (e) {
        console.error("Error adding prompt results:", e);
        UI.setStatus("Failed to add items to project", true);
        return 0;
    } finally {
        // Restore button state
        if (addBtn) {
            addBtn.disabled = false;
            addBtn.textContent = originalBtnText || "Add to Project";
        }
    }
}

// ============================================
// COVER FLOW MODULE
// ============================================
const CoverFlow = (() => {
    let selectedIndex = 0;
    let projects = [];

    function getCardHtml(project, index) {
        const projectId = project.id || project._id;
        const refId = projectId ? `PRJ_REF_${String(projectId).padStart(4, '0')}` : "SYS_REF_DIRECT";
        const projectColor = project.color || "#6366f1";
        const description = project.description || "";
        const hasDeleteButton = projectId !== null && projectId !== undefined;

        return `
            <div class="card-reader-inner">
                <div class="card-slot">
                    <div class="slot-header">
                        <div class="slot-indicator" style="background: ${projectColor}; box-shadow: 0 0 8px ${projectColor};"></div>
                        <span class="mono-font text-[7px] uppercase tracking-widest opacity-40">System Ready</span>
                        ${hasDeleteButton ? `<button class="project-delete-btn" title="Delete Project" style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.1);" onclick="event.stopPropagation(); Projects.deleteProject('${projectId}')" onmouseenter="this.style.background='rgba(239,68,68,0.5)'; this.style.borderColor='#ff4444'; this.style.boxShadow='0 0 15px rgba(239,68,68,1)'; this.querySelector('span').style.color='#ff5555'; this.querySelector('span').style.textShadow='0 0 8px rgba(239,68,68,1)'" onmouseleave="this.style.background='rgba(255,255,255,0.08)'; this.style.borderColor='rgba(255,255,255,0.1)'; this.style.boxShadow='none'; this.querySelector('span').style.color=''; this.querySelector('span').style.textShadow=''"><span class="material-symbols-outlined text-xs" style="color: rgba(245,245,233,0.4);">close</span></button>` : ''}
                    </div>
                    <div class="slot-content">
                        <div class="project-ref" style="color: ${projectColor};">${refId}</div>
                        <div class="project-name-display" style="color: ${projectColor}; text-shadow: 0 0 12px ${projectColor}40;">${Utils.escapeHtml(project.name)}</div>
                        ${description ? `<div class="project-description">${Utils.escapeHtml(description)}</div>` : ''}
                    </div>
                </div>
                <div class="reader-label">Card Reader ${String(index).padStart(2, '0')}</div>
            </div>
        `;
    }

    function render(projectsData) {
        projects = [{ id: null, name: "No Project", description: "Direct storage mode" }, ...projectsData];
        const track = document.getElementById("coverflow-track");
        if (!track) return;

        track.innerHTML = "";
        projects.forEach((project, index) => {
            const card = document.createElement("div");
            card.className = "coverflow-card";
            card.dataset.position = index - selectedIndex;
            const projectId = project.id || project._id || "";
            card.dataset.projectId = projectId;
            card.innerHTML = getCardHtml(project, index);
            card.onclick = (e) => {
                e.stopPropagation();
                if (index === selectedIndex) UI.closeProjectSelector();
                else selectProject(index);
            };
            track.appendChild(card);
        });

        const currentId = State.get("selectedProjectId");
        const initialIdx = projects.findIndex(p => (p.id || p._id) === currentId);
        if (initialIdx !== -1) {
            selectedIndex = initialIdx;
            updatePositions();
            UI.updateMagneticStorage(projects[selectedIndex]);
        } else if (projects.length > 0) {
            UI.updateMagneticStorage(projects[0]);
        }
    }

    function selectProject(index) {
        if (index < 0 || index >= projects.length) return;
        selectedIndex = index;
        updatePositions();
        const project = projects[selectedIndex];
        const newId = project?.id || project?._id || null;
        State.set("selectedProjectId", newId);
        UI.updateMagneticStorage(project);

        // Sync ALL project dropdowns
        if (UI.els.todoProjectFilter) UI.els.todoProjectFilter.value = newId || "";
        if (UI.els.attachmentProjectFilter) UI.els.attachmentProjectFilter.value = newId || "";
        
        const select = document.getElementById("project-select");
        if (select) select.value = newId || "";
        
        // Update prompt destination select if it exists
        const destinationSelect = document.getElementById("prompt-destination-project-select");
        if (destinationSelect) destinationSelect.value = newId || "";
        
        // Update prompt result project selector if it exists
        const resultSelect = document.getElementById("prompt-result-project-select");
        if (resultSelect) resultSelect.value = newId || "";

        // Auto-refresh active views if they are project-dependent
        const currentView = State.get("currentView");
        if (currentView === "ideas") Ideas.load(newId);
        else if (currentView === "todos") Todos.load();
        else if (currentView === "attachments") Attachments.load();

        Utils.debugLog("coverflow_selection", { index, projectId: newId });
    }

    function updatePositions() {
        document.querySelectorAll(".coverflow-card").forEach((card, index) => {
            const pos = index - selectedIndex;
            card.dataset.position = pos;
            card.style.display = Math.abs(pos) > 2 ? "none" : "block";
        });
    }

    return {
        render,
        getCardHtml,
        prev: () => { if (selectedIndex > 0) selectProject(selectedIndex - 1); },
        next: () => { if (selectedIndex < projects.length - 1) selectProject(selectedIndex + 1); },
        selectProject,
        selectProjectById: (id) => {
            const idx = projects.findIndex(p => String(p.id || p._id) === String(id));
            if (idx !== -1) selectProject(idx);
        },
        getSelectedIndex: () => selectedIndex
    };
})();

// ============================================
// UI MODULE
// ============================================
const UI = (() => {
    const els = {
        viewSelector: document.getElementById("view-selector"),
        recordView: document.getElementById("record-view"),
        ideasView: document.getElementById("ideas-view"),
        todosView: document.getElementById("todos-view"),
        projectsView: document.getElementById("projects-view"),
        transcriptsView: document.getElementById("transcripts-view"),
        promptsView: document.getElementById("prompts-view"),
        projectDetailView: document.getElementById("project-detail-view"),
        sessionDetailView: document.getElementById("session-detail-view"),
        projectSelectorContainer: document.getElementById("project-selector-container"),
        projectSelectorOverlay: document.getElementById("project-selector-overlay"),
        magneticStorageUnit: document.getElementById("magnetic-storage-unit"),
        loadedProjectId: document.getElementById("loaded-project-id"),
        loadedProjectName: document.getElementById("loaded-project-name"),
        recordBtn: document.getElementById("record-btn"),
        recordIcon: document.getElementById("record-icon"),
        pauseResumeBtn: document.getElementById("pause-resume-btn"),
        pauseIcon: document.getElementById("pause-icon"),
        pausedIndicator: document.getElementById("paused-indicator"),
        durationDisplay: document.getElementById("duration-display"),
        waveContainer: document.getElementById("wave-container"),
        waveformBars: Array.from(document.querySelectorAll("#wave-container .sound-bar")),
        captureModeCards: Array.from(document.querySelectorAll(".capture-mode-card")),
        statusMessage: document.getElementById("status-message"),
        processingStages: document.getElementById("processing-stages"),
        voiceInputContainer: document.getElementById("voice-input-container"),
        manualInputContainer: document.getElementById("manual-input-container"),
        toggleVoiceMode: document.getElementById("toggle-voice-mode"),
        toggleManualMode: document.getElementById("toggle-manual-mode"),
        voiceToggleSwitch: document.getElementById("voice-toggle-switch"),
        manualToggleSwitch: document.getElementById("manual-toggle-switch"),
        promptModal: document.getElementById("prompt-modal"),
        promptModalBackBtn: document.getElementById("prompt-modal-back-btn"),
        promptModalMinimize: document.getElementById("prompt-modal-minimize"),
        promptModalTitle: document.getElementById("prompt-modal-title"),
        promptModalDescription: document.getElementById("prompt-modal-description"),
        promptOptionsContainer: document.getElementById("prompt-options"),
        promptDestinationProjectSelect: document.getElementById("prompt-destination-project-select"),
        llmProviderSelect: document.getElementById("llm-provider-select"),
        ollamaToggleBtn: document.getElementById("ollama-toggle-btn"),
        ollamaStatusText: document.getElementById("ollama-status-text"),
        ollamaStatusDot: document.getElementById("ollama-status-dot"),
        promptsSettingsList: document.getElementById("prompts-settings-list"),
        promptResultView: document.getElementById("prompt-result-view"),
        promptResultMinimize: document.getElementById("prompt-result-minimize"),
        promptResultTextarea: document.getElementById("prompt-result-textarea"),
        promptCopyBtn: document.getElementById("prompt-copy-btn"),
        promptRestoreBtn: document.getElementById("prompt-restore-btn"),
        processingCancelBtn: document.getElementById("processing-cancel-btn"),
        homeNavigator: document.getElementById("home-navigator"),
        inputModal: document.getElementById("input-modal"),
        inputModalTitle: document.getElementById("input-modal-title"),
        inputModalSubtitle: document.getElementById("input-modal-subtitle"),
        inputModalField: document.getElementById("input-modal-field"),
        inputModalTextarea: document.getElementById("input-modal-textarea"),
        inputModalConfirm: document.getElementById("input-modal-confirm"),
        inputModalCancel: document.getElementById("input-modal-cancel"),
        confirmModal: document.getElementById("confirm-modal"),
        confirmModalTitle: document.getElementById("confirm-modal-title"),
        confirmModalMessage: document.getElementById("confirm-modal-message"),
        confirmModalWarning: document.getElementById("confirm-modal-warning"),
        confirmModalCancel: document.getElementById("confirm-modal-cancel"),
        confirmModalConfirm: document.getElementById("confirm-modal-confirm"),
        todoPreviewModal: document.getElementById("todo-preview-modal"),
        todoPreviewList: document.getElementById("todo-preview-list"),
        todoPreviewConfirmBtn: document.getElementById("todo-preview-confirm-btn"),
        todoPreviewCancelBtn: document.getElementById("todo-preview-cancel-btn"),
        ideasList: document.getElementById("ideas-list"),
        addIdeaBtn: document.getElementById("add-idea-btn"),
        todosList: document.getElementById("todos-list"),
        addTodoBtn: document.getElementById("add-todo-btn"),
        todoProjectFilter: document.getElementById("todo-project-filter"),
        todoStatusFilter: document.getElementById("todo-status-filter"),
        projectsList: document.getElementById("projects-list"),
        addProjectNavBtn: document.getElementById("add-project-nav-btn"),
        transcriptsList: document.getElementById("transcripts-list"),
        projectDetailTitle: document.getElementById("project-detail-title"),
        projectDetailDescription: document.getElementById("project-detail-description"),
        projectDetailStats: document.getElementById("project-detail-stats"),
        projectDetailBackBtn: document.getElementById("project-detail-back-btn"),
        projectDetailRefreshBtn: document.getElementById("project-detail-refresh-btn"),
        projectDetailEditBtn: document.getElementById("project-detail-edit-btn"),
        projectDetailSaveBtn: document.getElementById("project-detail-save-btn"),
        projectDetailCancelBtn: document.getElementById("project-detail-cancel-btn"),
        projectAddIdeaBtn: document.getElementById("project-add-idea-btn"),
        projectAddTodoBtn: document.getElementById("project-add-todo-btn"),
        projectAddAttachmentBtn: document.getElementById("project-add-attachment-btn"),
        projectTabButtons: Array.from(document.querySelectorAll(".project-tab-btn")),
        projectTabOverview: document.getElementById("project-tab-overview"),
        projectTabIdeas: document.getElementById("project-tab-ideas"),
        projectTabTodos: document.getElementById("project-tab-todos"),
        projectTabSessions: document.getElementById("project-tab-sessions"),
        projectTabResults: document.getElementById("project-tab-results"),
        projectTabAttachments: document.getElementById("project-tab-attachments"),
        addLinkBtn: document.getElementById("add-link-btn"),
        sessionDetailDate: document.getElementById("session-detail-date"),
        sessionDetailBackBtn: document.getElementById("session-detail-back-btn"),
        reprocessSessionBtn: document.getElementById("reprocess-session-btn"),

        sessionDetailSummary: document.getElementById("session-detail-summary"),
        sessionDetailKeypoints: document.getElementById("session-detail-keypoints"),
        sessionDetailTodos: document.getElementById("session-detail-todos"),
        sessionDetailIdeas: document.getElementById("session-detail-ideas"),
        sessionDetailTranscript: document.getElementById("session-detail-transcript"),
        sessionDetailWordCount: document.getElementById("session-detail-word-count"),
        sessionAddAllTodos: document.getElementById("session-add-all-todos"),
        sessionAddAllIdeas: document.getElementById("session-add-all-ideas"),
        // System Log Panel elements
        systemLogPanel: document.getElementById("system-log-panel"),
        systemLogEntries: document.getElementById("system-log-entries"),
        systemLogHeader: document.getElementById("system-log-header"),
        systemLogFooter: document.getElementById("system-log-footer"),
        logPanelToggle: document.getElementById("log-panel-toggle"),        logCpu: document.getElementById("log-cpu"),
        logMem: document.getElementById("log-mem"),
        manualTextInput: document.getElementById("manual-text-input"),
        manualCopyBtn: document.getElementById("manual-copy-btn"),
        manualWordCount: document.getElementById("manual-word-count"),
        manualClearBtn: document.getElementById("manual-clear-btn"),
        manualConfirmBtn: document.getElementById("manual-confirm-btn"),
        manualTextScrollContainer: document.getElementById("manual-text-scroll-container"),
        fontSizeIncreaseBtn: document.getElementById("font-size-increase-btn"),
        fontSizeDecreaseBtn: document.getElementById("font-size-decrease-btn"),
        voiceLabel: document.getElementById("voice-label"),
        manualLabel: document.getElementById("manual-label"),
        // Header elements
        headerHideBtn: document.getElementById("header-hide-btn"),
        headerShowBtn: document.getElementById("header-show-btn"),
        mainHeader: document.getElementById("main-header"),
        // Prompt page elements
        promptsOpenCreateBtn: document.getElementById("prompts-open-create-btn"),
        promptsGrid: document.getElementById("prompts-grid"),
        promptsEmptyState: document.getElementById("prompts-empty-state"),
        promptTestModal: document.getElementById("prompt-test-modal"),
        promptTestInput: document.getElementById("prompt-test-input"),
        promptTestOutput: document.getElementById("prompt-test-output"),
        customPromptModal: document.getElementById("custom-prompt-modal"),
        customPromptModalClose: document.getElementById("custom-prompt-modal-close"),
        customPromptModalOverlay: document.getElementById("custom-prompt-modal-overlay"),
        promptTestModalClose: document.getElementById("prompt-test-modal-close"),
        promptTestModalOverlay: document.getElementById("prompt-test-modal-overlay"),
        promptTestCancelBtn: document.getElementById("prompt-test-cancel-btn"),
        promptTestRunBtn: document.getElementById("prompt-test-run-btn"),
        saveCustomPromptBtn: document.getElementById("save-custom-prompt-btn"),
        cancelCustomPromptBtn: document.getElementById("cancel-custom-prompt-btn"),
        customPromptName: document.getElementById("custom-prompt-name"),
        customPromptDescription: document.getElementById("custom-prompt-description"),
        customPromptInstruction: document.getElementById("custom-prompt-instruction"),
        customPromptSchema: document.getElementById("custom-prompt-schema"),
        customPromptTemperature: document.getElementById("custom-prompt-temperature"),
        customPromptMaxTokens: document.getElementById("custom-prompt-max-tokens"),
        promptExamplesList: document.getElementById("prompt-examples-list"),
        addPromptExampleBtn: document.getElementById("add-prompt-example-btn"),
        promptSchemaSection: document.getElementById("prompt-schema-section"),
        promptParamsSection: document.getElementById("prompt-params-section"),
        promptExamplesSection: document.getElementById("prompt-examples-section"),
        schemaValidationResult: document.getElementById("schema-validation-result"),
        // Attachments page elements
        attachmentsView: document.getElementById("attachments-view"),
        attachmentsGrid: document.getElementById("attachments-grid"),
        attachmentsEmptyState: document.getElementById("attachments-empty-state"),
        addAttachmentBtn: document.getElementById("add-attachment-btn"),
        attachmentProjectFilter: document.getElementById("attachment-project-filter"),
        attachmentTypeFilter: document.getElementById("attachment-type-filter"),
        attachmentModal: document.getElementById("attachment-modal"),
        attachmentModalClose: document.getElementById("attachment-modal-close"),
        attachmentModalOverlay: document.getElementById("attachment-modal-overlay"),
        attachmentModalCancel: document.getElementById("attachment-modal-cancel"),
        attachmentModalConfirm: document.getElementById("attachment-modal-confirm"),
        attachmentUrl: document.getElementById("attachment-url"),
        attachmentTitle: document.getElementById("attachment-title"),
        attachmentType: document.getElementById("attachment-type"),
        attachmentProjectSelect: document.getElementById("attachment-project-select"),
        attachmentNotes: document.getElementById("attachment-notes"),
        // Create Project Modal elements
        createProjectModal: document.getElementById("create-project-modal"),
        createProjectModalClose: document.getElementById("create-project-modal-close"),
        createProjectModalOverlay: document.getElementById("create-project-modal-overlay"),
        createProjectModalCancel: document.getElementById("create-project-modal-cancel"),
        createProjectModalConfirm: document.getElementById("create-project-modal-confirm"),
        newProjectName: document.getElementById("new-project-name"),
        newProjectDescription: document.getElementById("new-project-description"),
        newProjectColor: document.getElementById("new-project-color"),
        newProjectColorPicker: document.getElementById("new-project-color-picker"),
        newProjectRefId: document.getElementById("new-project-ref-id"),
        // Transcript Add to Session Modal elements
        transcriptAddSessionModal: document.getElementById("transcript-add-session-modal"),
        transcriptAddSessionModalClose: document.getElementById("transcript-add-session-modal-close"),
        transcriptAddSessionModalOverlay: document.getElementById("transcript-add-session-modal-overlay"),
        transcriptAddSessionModalCancel: document.getElementById("transcript-add-session-modal-cancel"),
        transcriptAddSessionModalConfirm: document.getElementById("transcript-add-session-modal-confirm"),
        transcriptSessionProjectSelect: document.getElementById("transcript-session-project-select"),
        transcriptSessionPreview: document.getElementById("transcript-session-preview"),
        transcriptProjectFilter: document.getElementById("transcript-project-filter")
    };

    const { debugLog, escapeHtml } = Utils;

    function openProjectSelector() {
        els.projectSelectorContainer?.classList.remove("hidden");
        els.projectSelectorContainer?.classList.add("is-modal");
        State.set("isProjectSelectorOpen", true);
        Projects.load();
    }

    function closeProjectSelector() {
        els.projectSelectorContainer?.classList.add("hidden");
        els.projectSelectorContainer?.classList.remove("is-modal");
        State.set("isProjectSelectorOpen", false);
    }

    function updateMagneticStorage(project) {
        if (!project) return;
        const isDirect = project.id === null;
        const projectColor = project.color || "#6366f1";
        if (els.loadedProjectId) els.loadedProjectId.textContent = isDirect ? "SYS_DIRECT" : `PRJ_REF_${String(project.id).padStart(4, '0')}`;
        if (els.loadedProjectName) {
            els.loadedProjectName.textContent = project.name;
            els.loadedProjectName.style.color = projectColor;
            els.loadedProjectName.style.textShadow = `0 0 12px ${projectColor}40`;
        }
        if (els.magneticStorageUnit) {
            els.magneticStorageUnit.classList.toggle("has-project", !isDirect);
            els.magneticStorageUnit.classList.add("animate-pulse");
            setTimeout(() => els.magneticStorageUnit.classList.remove("animate-pulse"), 1000);
        }
    }

    function switchView(view) {
        State.set("currentView", view);

        // Hide all views explicitly by ID to avoid any undefined 'els' issues
        const views = [
            'record-view', 'ideas-view', 'todos-view', 'projects-view',
            'transcripts-view', 'prompts-view', 'project-detail-view',
            'session-detail-view', 'attachments-view', 'project-selector-container',
            'quick-actions-container'
        ];

        views.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.classList.add("hidden");
            }
        });
        
        // Highlight active capture card if it matches the current view
        if (els.captureModeCards) {
            els.captureModeCards.forEach(card => {
                const active = card.dataset.route === view;
                card.classList.toggle("active", active);
                card.classList.toggle("opacity-100", active);
                card.classList.toggle("opacity-60", !active);
            });
        }

        const map = {
            "record": () => {
                const el = document.getElementById('record-view');
                const qa = document.getElementById('quick-actions-container');
                if (el) {
                    el.classList.remove("hidden");
                }
                if (qa) {
                    qa.classList.remove("hidden");
                }
                Projects.load();
            },
            "ideas": () => {
                els.ideasView?.classList.remove("hidden");
                Ideas.load(State.get("selectedProjectId"));
            },
            "todos": () => {
                els.todosView?.classList.remove("hidden");
                if (els.todoProjectFilter) els.todoProjectFilter.value = State.get("selectedProjectId") || "";
                Todos.load();
            },
            "projects": () => { 
                els.projectsView?.classList.remove("hidden"); 
                Projects.load(); 
            },
            "transcripts": () => { els.transcriptsView?.classList.remove("hidden"); Transcripts.load(); },
            "prompts": () => { els.promptsView?.classList.remove("hidden"); PromptsSettings.load(); },
            "attachments": () => { 
                els.attachmentsView?.classList.remove("hidden"); 
                if (els.attachmentProjectFilter) els.attachmentProjectFilter.value = State.get("selectedProjectId") || "";
                Attachments.load(); 
            },
            "project-detail": () => els.projectDetailView?.classList.remove("hidden"),
            "session-detail": () => els.sessionDetailView?.classList.remove("hidden")
            };

        if (map[view]) map[view]();
        if (els.viewSelector) els.viewSelector.value = view;
    }

    function switchInputMode(mode) {
        State.set("inputMode", mode);
        const isVoice = mode === "voice";
        els.voiceInputContainer?.classList.toggle("hidden", !isVoice);
        els.manualInputContainer?.classList.toggle("hidden", isVoice);
        els.voiceToggleSwitch?.classList.toggle("toggle-active", isVoice);
        els.manualToggleSwitch?.classList.toggle("toggle-active", !isVoice);

        if (els.voiceLabel) {
            els.voiceLabel.classList.toggle("opacity-60", !isVoice);
            els.voiceLabel.classList.toggle("opacity-100", isVoice);
            els.voiceLabel.classList.toggle("text-[var(--brass)]", isVoice);
        }
        if (els.manualLabel) {
            els.manualLabel.classList.toggle("opacity-60", isVoice);
            els.manualLabel.classList.toggle("opacity-100", !isVoice);
            els.manualLabel.classList.toggle("text-[var(--brass)]", !isVoice);
        }
        
        // Apply saved font size when switching to manual mode
        if (!isVoice && els.manualTextInput) {
            const fontSizeLevels = ["14px", "16px", "20px", "24px", "28px"];
            const level = State.get("manualTextFontSize") || 3;
            els.manualTextInput.style.fontSize = fontSizeLevels[Math.max(1, Math.min(5, level)) - 1];
        }
    }

    function updateActiveCaptureMode(mode) {
        State.set("activeCaptureMode", mode);
        els.captureModeCards.forEach(card => {
            const active = card.dataset.mode === mode;
            card.classList.toggle("active", active);
            card.classList.toggle("opacity-100", active);
            card.classList.toggle("opacity-60", !active);
        });
    }

    return {
        els, switchView, openProjectSelector, closeProjectSelector, updateMagneticStorage,
        switchInputMode, updateActiveCaptureMode,
        
        // New append-only system log function
        appendSystemLog: (key, value) => {
            const entries = els.systemLogEntries;
            if (!entries) return;

            // Build timestamp
            const now = new Date();
            const ts = `${String(now.getHours()).padStart(2,'0')}:` +
                       `${String(now.getMinutes()).padStart(2,'0')}:` +
                       `${String(now.getSeconds()).padStart(2,'0')}`;

            // Build entry element
            const entry = document.createElement('div');
            entry.className = 'log-entry';
            entry.innerHTML = `
                <span class="log-entry-timestamp">${ts}</span>
                <div class="log-entry-body">
                    <span class="log-entry-key" data-key="${key}">${key}:</span>
                    <span class="log-entry-value">${value}</span>
                </div>
            `;

            // Append - never remove old entries
            entries.appendChild(entry);

            // Scroll anchor to bottom
            let anchor = document.getElementById('log-scroll-anchor');
            if (!anchor) {
                anchor = document.createElement('div');
                anchor.id = 'log-scroll-anchor';
                entries.appendChild(anchor);
            } else {
                entries.appendChild(anchor); // move anchor to end
            }
            anchor.scrollIntoView({ behavior: 'smooth', block: 'end' });

            // Also store in active job's logEntries for process terminal display
            const activeJob = ProcessManager.getJob(ProcessManager.activeJobId);
            if (activeJob) {
                activeJob.logEntries.push({ key, message: value, timestamp: ts });
                // Keep only last 50 entries to prevent memory issues
                if (activeJob.logEntries.length > 50) {
                    activeJob.logEntries.shift();
                }
                // Re-render process terminal to show new log entry
                if (typeof ProcessManagerUI !== 'undefined' && ProcessManagerUI.renderActiveJob) {
                    ProcessManagerUI.renderActiveJob();
                }
            }
        },
        
        // Legacy setStatus - now writes to system log
        setStatus: (msg, err) => {
            const key = err ? 'ERROR' : 'EVENT';
            UI.appendSystemLog(key, msg);
        },
        showProcessingStages: (inputType, outputType, useAI) => {
            // Auto-minimize the prompt modal when processing starts
            UI.hidePromptModal();

            els.processingStages?.classList.remove("hidden");

            // Use the resolver to determine which stages to show
            const stages = resolveProcessStages(inputType, outputType, useAI);
            State.set("activeStages", stages);

            // Dynamically create stage elements
            const grid = document.getElementById("processing-stages-grid");
            if (grid) {
                grid.innerHTML = "";
                grid.style.gridTemplateColumns = `repeat(${stages.length}, minmax(0, 1fr))`;
                
                stages.forEach(stage => {
                    const el = document.createElement("div");
                    el.id = `stage-${stage.id}`;
                    el.className = "stage-item group relative flex flex-col items-center p-4 rounded-xl transition-all duration-500";
                    el.dataset.stage = stage.id;
                    el.innerHTML = `
                        <div class="relative w-16 h-16 rounded-2xl flex items-center justify-center mb-3 transition-all duration-500" style="background: rgba(181,164,139,0.05); border: 1px solid rgba(181,164,139,0.1); box-shadow: inset 0 2px 8px rgba(0,0,0,0.2);">
                            <span class="material-symbols-outlined text-2xl opacity-60 stage-icon transition-all duration-300">${stage.icon}</span>
                            <span class="material-symbols-outlined text-2xl text-[var(--obsidian-green)] stage-check hidden" style="color: #22c55e; text-shadow: 0 0 10px rgba(34,197,94,0.5);">check_circle</span>
                            <!-- Active Ring -->
                            <div class="absolute inset-0 rounded-2xl border-2 border-transparent group-[.active]:border-[var(--brass)] group-[.active]:shadow-[0_0_20px_rgba(181,164,139,0.3)] transition-all duration-500"></div>
                        </div>
                        <span class="mono-font text-[9px] uppercase tracking-[0.2em] text-[var(--cream)]/90 font-medium stage-label">${stage.label}</span>
                        <span class="mono-font text-[7px] text-[var(--brass)]/50 mt-1 stage-status">Pending</span>
                    `;
                    grid.appendChild(el);
                });
            }

            if (stages.length > 0) {
                UI.updateProcessingStage(stages[0].id, "active", "Initializing...");
            }
        },
        hideProcessingStages: () => {
            els.processingStages?.classList.add("hidden");
        },
        updateProcessingStage: (stage, status, statusText) => {
            const stageEl = document.getElementById(`stage-${stage}`);
            if (!stageEl) return;

            const iconEl = stageEl.querySelector('.stage-icon');
            const checkEl = stageEl.querySelector('.stage-check');
            const statusTextEl = stageEl.querySelector('.stage-status');
            
            // Update status text
            if (statusTextEl && statusText) {
                statusTextEl.textContent = statusText;
            }

            // Handle stage states
            if (status === 'active') {
                // Set this stage as active, others as inactive
                document.querySelectorAll('.stage-item').forEach(el => {
                    el.classList.remove('active');
                    // Reset icons for other stages if needed
                });
                stageEl.classList.add('active');
                if (iconEl) iconEl.classList.remove('hidden');
                if (checkEl) checkEl.classList.add('hidden');
                
                // Update container class
                const container = document.getElementById('processing-stages');
                if (container) {
                    container.classList.add('processing-active');
                }
            } else if (status === 'complete') {
                stageEl.classList.remove('active');
                stageEl.classList.add('complete');
                if (iconEl) iconEl.classList.add('hidden');
                if (checkEl) checkEl.classList.remove('hidden');
                if (statusTextEl) {
                    statusTextEl.textContent = 'Complete';
                    statusTextEl.style.color = '#22c55e';
                }
            } else if (status === 'pending') {
                stageEl.classList.remove('active', 'complete');
                if (iconEl) {
                    iconEl.classList.remove('hidden');
                    iconEl.style.opacity = '0.5';
                }
                if (checkEl) checkEl.classList.add('hidden');
                if (statusTextEl) {
                    statusTextEl.textContent = 'Pending';
                    statusTextEl.style.color = '';
                }
            } else if (status === 'error') {
                stageEl.classList.remove('active', 'complete');
                stageEl.classList.add('error');
                if (statusTextEl) {
                    statusTextEl.textContent = 'Error';
                    statusTextEl.style.color = '#ef4444';
                }
            }

            // Update progress bar
            UI.updateProcessingProgress();
        },
        updateProcessingProgress: () => {
            const stages = State.get("activeStages") || [];
            if (stages.length === 0) return;

            let completedCount = 0;
            stages.forEach(stage => {
                const stageEl = document.getElementById(`stage-${stage.id}`);
                if (stageEl && stageEl.classList.contains('complete')) {
                    completedCount++;
                }
            });

            // Update linear progress bar
            const progressBar = document.getElementById("processing-progress-bar");
            const circularProgress = document.getElementById("processing-circular-progress");
            const centerIcon = document.getElementById("processing-center-icon");
            const subtitle = document.getElementById("processing-subtitle");
            const statusText = document.getElementById("processing-status-text");
            
            const progress = (completedCount / stages.length) * 100;
            
            if (progressBar) {
                progressBar.style.width = `${progress}%`;
            }
            
            if (circularProgress) {
                circularProgress.style.strokeDashoffset = `${100 - progress}`;
            }
            
            // Update center icon based on progress
            if (centerIcon) {
                if (progress >= 100) {
                    centerIcon.textContent = 'check_circle';
                    centerIcon.classList.remove('animate-pulse');
                    centerIcon.style.color = '#22c55e';
                }
            }
            
            // Update subtitle
            if (subtitle) {
                if (progress >= 100) {
                    subtitle.textContent = 'Processing complete!';
                } else if (progress > 0) {
                    subtitle.textContent = `Processing: ${Math.round(progress)}%`;
                }
            }
            
            // Update status text
            if (statusText) {
                const messages = [
                    'Initializing processing pipeline...',
                    'Converting audio to text...',
                    'Running AI analysis...',
                    'Structuring data...',
                    'Processing complete!'
                ];
                const msgIndex = Math.min(Math.floor(progress / 25), messages.length - 1);
                statusText.textContent = messages[msgIndex];
            }
        },
        showPromptModal: (opts = {}) => {
            State.resetModalState();
            if (opts.title) els.promptModalTitle.textContent = opts.title;
            if (opts.description) els.promptModalDescription.textContent = opts.description;
            if (els.llmProviderSelect) {
                els.llmProviderSelect.value = State.get("llmProvider") || "ollama";
            }
            const canReturnToConfirmation =
                (
                    State.get("inputMode") === "voice" &&
                    Array.isArray(State.getAudioChunks()) &&
                    State.getAudioChunks().length > 0
                ) ||
                (
                    State.get("inputMode") === "manual" &&
                    typeof State.get("pendingManualText") === "string" &&
                    State.get("pendingManualText").trim().length > 0
                );
            if (els.promptModalBackBtn) {
                els.promptModalBackBtn.classList.toggle("hidden", !canReturnToConfirmation);
            }
            els.promptModal?.classList.remove("hidden");
        },
        hidePromptModal: () => {
            els.promptModal?.classList.add("hidden");
            // Reset hidePromptOptions for next time (voice recording should show prompts)
            State.set("hidePromptOptions", false);
        },
        openConfirmModal: (opts = {}) => {
            if (els.confirmModalTitle) els.confirmModalTitle.textContent = opts.title || "Confirm";
            if (els.confirmModalMessage) els.confirmModalMessage.textContent = opts.message || "Are you sure?";
            if (els.confirmModalWarning) {
                if (opts.warning) {
                    els.confirmModalWarning.textContent = opts.warning;
                    els.confirmModalWarning.classList.remove("hidden");
                } else {
                    els.confirmModalWarning.classList.add("hidden");
                }
            }
            els.confirmModal?.classList.remove("hidden");
            return new Promise(r => State.set("pendingConfirmResolver", r));
        },
        closeConfirmModal: (val) => { els.confirmModal?.classList.add("hidden"); State.get("pendingConfirmResolver")?.(val); },
        openTodoPreviewModal: (todos) => {
            els.todoPreviewList.innerHTML = todos.map((t, i) => `<label class="flex items-start gap-3 p-2 todo-item"><input type="checkbox" data-idx="${i}" checked class="laboratory-checkbox mt-1"><span>${escapeHtml(t)}</span></label>`).join("");
            els.todoPreviewModal?.classList.remove("hidden");
            return new Promise(r => State.set("pendingTodoPreviewResolver", r));
        },
        closeTodoPreviewModal: (sel) => { els.todoPreviewModal?.classList.add("hidden"); State.get("pendingTodoPreviewResolver")?.(sel); },
        setProcessingStage: (s, stat) => {
            const disk = els.processingStages?.querySelector(`[data-stage="${s}"]`);
            if (disk) disk.dataset.status = stat;
        },
        updateDurationDisplay: (s) => { if (els.durationDisplay) els.durationDisplay.textContent = `${Math.floor(s/60).toString().padStart(2,"0")}:${(s%60).toString().padStart(2,"0")}`; },
        // Prompt modal functions
        renderPromptExamples: (examples = []) => {
            if (!els.promptExamplesList) return;
            
            if (examples.length === 0) {
                // Add one empty example by default
                examples = [{ input: "", output: "" }];
            }
            
            els.promptExamplesList.innerHTML = examples.map((ex, i) => `
                <div class="prompt-example-item border border-[var(--brass)]/10 p-4 bg-black/10 relative group" data-index="${i}">
                    <button type="button" class="remove-example-btn absolute -top-2 -right-2 w-6 h-6 bg-red-900 border border-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" onclick="window.UI.removePromptExample(${i})">
                        <span class="material-symbols-outlined text-xs">close</span>
                    </button>
                    <div class="flex flex-col gap-3">
                        <div>
                            <label class="block mono-font text-[7px] uppercase tracking-[0.2em] opacity-40 mb-1">Input</label>
                            <textarea class="example-input w-full mono-font text-[11px] px-2 py-1.5 border border-[var(--brass)]/20 text-[var(--cream)] bg-transparent resize-y min-h-[60px]" placeholder="Sample input text...">${Utils.escapeHtml(ex.input || ex.text || "")}</textarea>
                        </div>
                        <div>
                            <label class="block mono-font text-[7px] uppercase tracking-[0.2em] opacity-40 mb-1">Output</label>
                            <textarea class="example-output w-full mono-font text-[11px] px-2 py-1.5 border border-[var(--brass)]/20 text-[var(--cream)] bg-transparent resize-y min-h-[60px]" placeholder="Expected output format...">${Utils.escapeHtml(ex.output || ex.response || "")}</textarea>
                        </div>
                    </div>
                </div>
            `).join("");
        },
        addPromptExample: () => {
            const examples = UI.getPromptExamples();
            examples.push({ input: "", output: "" });
            UI.renderPromptExamples(examples);
        },
        removePromptExample: (index) => {
            const examples = UI.getPromptExamples();
            examples.splice(index, 1);
            UI.renderPromptExamples(examples);
        },
        addSchemaField: () => {
            const fields = UI.getSchemaFields();
            fields.push({ key: "new_field", type: "string", description: "" });
            UI.renderSchemaFields({ properties: fields.reduce((acc, f) => ({ ...acc, [f.key]: { type: f.type, description: f.description } }), {}) });
        },
        removeSchemaField: (index) => {
            const fields = UI.getSchemaFields();
            fields.splice(index, 1);
            UI.renderSchemaFields({ properties: fields.reduce((acc, f) => ({ ...acc, [f.key]: { type: f.type, description: f.description } }), {}) });
        },
        getPromptExamples: () => {
            const items = document.querySelectorAll(".prompt-example-item");
            const examples = [];
            items.forEach(item => {
                const input = item.querySelector(".example-input").value.trim();
                const output = item.querySelector(".example-output").value.trim();
                if (input || output) {
                    examples.push({ input, output });
                }
            });
            return examples;
        },
        renderSchemaFields: (schemaJson) => {
            const container = document.getElementById("schema-fields-list");
            if (!container) return;

            let schema = {};
            try {
                if (typeof schemaJson === 'string' && schemaJson.trim()) {
                    schema = JSON.parse(schemaJson);
                } else {
                    schema = schemaJson || {};
                }
            } catch (e) {
                console.error("Failed to parse schema for field builder", e);
            }

            // If it's a standard schema with properties, extract them
            const properties = schema.properties || {};
            const fields = Object.entries(properties).map(([key, value]) => ({
                key,
                type: value.type || "string",
                description: value.description || ""
            }));

            if (fields.length === 0) {
                // Default fields if empty
                fields.push({ key: "main_goal", type: "string", description: "The primary intent" });
            }

            container.innerHTML = fields.map((field, i) => `
                <div class="schema-field-item flex gap-2 items-start group" data-index="${i}">
                    <div class="flex-1 grid grid-cols-3 gap-2 border border-[var(--brass)]/10 p-2 bg-black/5">
                        <div class="col-span-1">
                            <label class="block mono-font text-[7px] uppercase tracking-widest opacity-40 mb-1">Key Name</label>
                            <input class="field-key w-full mono-font text-[10px] px-2 py-1 border border-[var(--brass)]/20 text-[var(--cream)] bg-transparent" value="${Utils.escapeHtml(field.key)}" placeholder="e.g. status" />
                        </div>
                        <div class="col-span-1">
                            <label class="block mono-font text-[7px] uppercase tracking-widest opacity-40 mb-1">Type</label>
                            <select class="field-type w-full mono-font text-[10px] px-2 py-1 border border-[var(--brass)]/20 text-[var(--cream)] bg-transparent">
                                <option value="string" ${field.type === 'string' ? 'selected' : ''}>String</option>
                                <option value="number" ${field.type === 'number' ? 'selected' : ''}>Number</option>
                                <option value="boolean" ${field.type === 'boolean' ? 'selected' : ''}>Boolean</option>
                                <option value="array" ${field.type === 'array' ? 'selected' : ''}>Array</option>
                                <option value="object" ${field.type === 'object' ? 'selected' : ''}>Object</option>
                            </select>
                        </div>
                        <div class="col-span-1">
                            <label class="block mono-font text-[7px] uppercase tracking-widest opacity-40 mb-1">Description</label>
                            <input class="field-description w-full mono-font text-[10px] px-2 py-1 border border-[var(--brass)]/20 text-[var(--cream)] bg-transparent" value="${Utils.escapeHtml(field.description)}" placeholder="Context..." />
                        </div>
                    </div>
                    <button type="button" class="remove-field-btn mt-6 w-6 h-6 border border-red-500/30 text-red-500/50 hover:bg-red-500/10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" onclick="window.UI.removeSchemaField(${i})">
                        <span class="material-symbols-outlined text-xs">close</span>
                    </button>
                </div>
            `).join("");
        },
        addSchemaField: () => {
            const fields = UI.getSchemaFields();
            fields.push({ key: "new_field", type: "string", description: "" });
            UI.renderSchemaFields({ properties: fields.reduce((acc, f) => ({ ...acc, [f.key]: { type: f.type, description: f.description } }), {}) });
        },
        removeSchemaField: (index) => {
            const fields = UI.getSchemaFields();
            fields.splice(index, 1);
            UI.renderSchemaFields({ properties: fields.reduce((acc, f) => ({ ...acc, [f.key]: { type: f.type, description: f.description } }), {}) });
        },
        getSchemaFields: () => {
            const items = document.querySelectorAll(".schema-field-item");
            const fields = [];
            items.forEach(item => {
                const key = item.querySelector(".field-key").value.trim();
                const type = item.querySelector(".field-type").value;
                const description = item.querySelector(".field-description").value.trim();
                if (key) fields.push({ key, type, description });
            });
            return fields;
        },
        getSchemaFromFields: () => {
            const fields = UI.getSchemaFields();
            const properties = {};
            fields.forEach(f => {
                properties[f.key] = { type: f.type, description: f.description };
            });
            return {
                type: "object",
                properties: properties
            };
        },
        openCustomPromptModal: (prompt = null) => {
            // Clear all fields
            els.customPromptName.value = prompt?.name || "";
            els.customPromptDescription.value = prompt?.description || "";
            
            // Handle both legacy and new prompt text column
            els.customPromptInstruction.value = prompt?.prompt_text || (typeof prompt?.default_prompt === 'string' ? prompt?.default_prompt : "");
            
            const schemaJson = prompt?.schema_json ? (typeof prompt.schema_json === 'string' ? prompt.schema_json : JSON.stringify(prompt.schema_json, null, 2)) : "";
            els.customPromptSchema.value = schemaJson;
            UI.renderSchemaFields(schemaJson);
            
            // Hide advanced container by default
            document.getElementById("advanced-schema-container")?.classList.add("hidden");

            els.customPromptTemperature.value = prompt?.temperature || 0.7;
            els.customPromptMaxTokens.value = prompt?.max_tokens || 2000;
            
            // Handle examples
            const examples = prompt?.examples_json || [];
            UI.renderPromptExamples(examples);
            
            // Update temperature display
            document.getElementById("temperature-value").textContent = els.customPromptTemperature.value;
            
            // Collapse all optional sections
            els.promptSchemaSection?.classList.add("hidden");
            els.promptParamsSection?.classList.add("hidden");
            els.promptExamplesSection?.classList.add("hidden");
            
            // Reset collapse icons
            document.querySelectorAll(".material-symbols-outlined[id$='-toggle']").forEach(icon => icon.textContent = "keyboard_arrow_down");
            
            // Hide validation result
            if (els.schemaValidationResult) {
                els.schemaValidationResult.classList.add("hidden");
            }
            
            els.customPromptModal?.classList.remove("hidden");
        },
        closeCustomPromptModal: () => {
            els.customPromptModal?.classList.add("hidden");
        },
        openPromptTestModal: () => {
            els.promptTestModal?.classList.remove("hidden");
        },
        closePromptTestModal: () => {
            els.promptTestModal?.classList.add("hidden");
        },
        openInputModal: (opts = {}) => {
            if (els.inputModalTitle) els.inputModalTitle.textContent = opts.title || "Input";
            if (els.inputModalSubtitle) els.inputModalSubtitle.textContent = opts.subtitle || "";
            if (els.inputModalField) {
                els.inputModalField.value = opts.value || "";
                els.inputModalField.placeholder = opts.placeholder || "";
                els.inputModalField.classList.toggle("hidden", !!opts.useTextarea);
            }
            if (els.inputModalTextarea) {
                els.inputModalTextarea.value = opts.value || "";
                els.inputModalTextarea.placeholder = opts.placeholder || "";
                els.inputModalTextarea.classList.toggle("hidden", !opts.useTextarea);
            }
            els.inputModal?.classList.remove("hidden");
            if (opts.useTextarea) els.inputModalTextarea?.focus();
            else els.inputModalField?.focus();
            return new Promise(r => State.set("pendingInputResolver", r));
        },
        closeInputModal: (val) => {
            els.inputModal?.classList.add("hidden");
            const resolver = State.get("pendingInputResolver");
            if (resolver) {
                resolver(val);
                State.set("pendingInputResolver", null);
            }
        }
    };
})();
window.UI = UI;

// ============================================
// AUDIO MODULE
// ============================================
const AudioModule = (() => {
    let mediaRecorder = null, isRecording = false, isPaused = false, chunks = [];
    let recordingInterval = null;
    let recordingSeconds = 0;
    let audioContext = null;
    let analyser = null;
    let dataArray = null;
    let source = null;
    let rafId = null;

    function updateDurationDisplay(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        const displayMins = mins.toString().padStart(2, '0');
        const displaySecs = secs.toString().padStart(2, '0');
        if (UI.els.durationDisplay) {
            UI.els.durationDisplay.innerHTML = `${displayMins}:${displaySecs}<span class="text-4xl align-top opacity-30 ml-2">00</span>`;
        }
    }

    function animateWaveform() {
        if (!isRecording || !analyser || isPaused) return;

        analyser.getByteFrequencyData(dataArray);
        const bars = UI.els.waveformBars;
        if (!bars || bars.length === 0) return;

        const bufferLength = analyser.frequencyBinCount;
        const step = Math.floor(bufferLength / bars.length);

        bars.forEach((bar, index) => {
            let sum = 0;
            for (let i = 0; i < step; i++) {
                sum += dataArray[index * step + i];
            }
            const average = sum / step;

            // Map average (0-255) to height (12px to 140px) with smoothing
            const minHeight = 12;
            const maxHeight = 140;
            const targetHeight = (average / 255) * (maxHeight - minHeight) + minHeight;

            // Get current height and smooth transition
            const currentHeight = parseFloat(bar.style.height) || minHeight;
            const smoothedHeight = currentHeight + (targetHeight - currentHeight) * 0.3;

            bar.style.height = `${smoothedHeight}px`;
            bar.style.opacity = Math.min((average / 255) * 0.8 + 0.2, 1.0);
        });

        rafId = requestAnimationFrame(animateWaveform);
    }

    async function startRecording() {
        try {
            // Clear old chunks when starting new recording
            State.clearAudioChunks();
            chunks = [];
            isPaused = false;

            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

            // Initialize Web Audio API for visualizer
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            analyser = audioContext.createAnalyser();
            source = audioContext.createMediaStreamSource(stream);
            source.connect(analyser);

            analyser.fftSize = 64; // Small FFT for 12 bars
            const bufferLength = analyser.frequencyBinCount;
            dataArray = new Uint8Array(bufferLength);

            mediaRecorder = new MediaRecorder(stream);
            mediaRecorder.ondataavailable = e => chunks.push(e.data);
            mediaRecorder.onstop = () => {
                State.preserveAudioChunks(chunks);
                // Show confirmation modal instead of directly opening prompt modal
                window.showProcessConfirmationModal();
            };
            mediaRecorder.start();
            isRecording = true;
            document.getElementById('record-left-panel')?.classList.add('hidden');

            // Start stopwatch
            recordingSeconds = 0;
            updateDurationDisplay(0);
            recordingInterval = setInterval(() => {
                recordingSeconds++;
                updateDurationDisplay(recordingSeconds);
            }, 1000);

            // Start waveform animation
            UI.els.waveContainer?.classList.remove('hidden');
            rafId = requestAnimationFrame(animateWaveform);

            UI.els.recordIcon.textContent = "stop";
            UI.els.recordBtn.classList.add('recording');
            
            // Show pause button
            if (UI.els.pauseResumeBtn) {
                UI.els.pauseResumeBtn.classList.remove('hidden');
                UI.els.pauseIcon.textContent = "pause";
            }
            // Hide paused indicator
            if (UI.els.pausedIndicator) {
                UI.els.pausedIndicator.classList.add('hidden');
            }
        } catch (e) { UI.setStatus(e.message, true); }
    }

    function pauseRecording() {
        if (!mediaRecorder || mediaRecorder.state === "inactive" || !isRecording) return;
        
        mediaRecorder.pause();
        isPaused = true;
        
        // Stop stopwatch
        if (recordingInterval) {
            clearInterval(recordingInterval);
            recordingInterval = null;
        }
        
        // Stop waveform animation (but don't reset bars)
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        
        // Update UI
        if (UI.els.pauseIcon) {
            UI.els.pauseIcon.textContent = "play_arrow";
        }
        if (UI.els.pausedIndicator) {
            UI.els.pausedIndicator.classList.remove('hidden');
        }
        // Hide wave-container when paused (mutual exclusion)
        if (UI.els.waveContainer) {
            UI.els.waveContainer.classList.add('hidden');
        }
        
        UI.setStatus("Recording paused", false);
    }

    function resumeRecording() {
        if (!mediaRecorder || mediaRecorder.state === "inactive" || !isPaused) return;
        
        mediaRecorder.resume();
        isPaused = false;
        
        // Restart stopwatch
        recordingInterval = setInterval(() => {
            recordingSeconds++;
            updateDurationDisplay(recordingSeconds);
        }, 1000);
        
        // Restart waveform animation
        rafId = requestAnimationFrame(animateWaveform);
        
        // Update UI
        if (UI.els.pauseIcon) {
            UI.els.pauseIcon.textContent = "pause";
        }
        if (UI.els.pausedIndicator) {
            UI.els.pausedIndicator.classList.add('hidden');
        }
        // Show wave-container when resumed (mutual exclusion)
        if (UI.els.waveContainer) {
            UI.els.waveContainer.classList.remove('hidden');
        }
        
        UI.setStatus("Recording resumed", false);
    }

    function stopRecording() {
        if (mediaRecorder?.state !== "inactive") {
            mediaRecorder?.stop();
        }

        // Stop all tracks in the stream to release the microphone
        if (source && source.mediaStream) {
            source.mediaStream.getTracks().forEach(track => track.stop());
        }

        isRecording = false;
        isPaused = false;
        document.getElementById('record-left-panel')?.classList.remove('hidden');

        // Stop stopwatch
        if (recordingInterval) {
            clearInterval(recordingInterval);
            recordingInterval = null;
        }

        // Stop waveform animation
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }

        if (audioContext) {
            if (audioContext.state !== 'closed') {
                audioContext.close();
            }
            audioContext = null;
        }

        // Reset waveform bars
        UI.els.waveformBars.forEach(bar => {
            bar.style.height = '12px';
            bar.style.opacity = '0.25';
        });
        UI.els.waveContainer?.classList.add('hidden');

        UI.els.recordIcon.textContent = "graphic_eq";
        UI.els.recordBtn.classList.remove('recording');
        
        // Hide pause button
        if (UI.els.pauseResumeBtn) {
            UI.els.pauseResumeBtn.classList.add('hidden');
        }
        // Hide paused indicator
        if (UI.els.pausedIndicator) {
            UI.els.pausedIndicator.classList.add('hidden');
        }
    }

    function markProcessingComplete(jobId) {
        if (jobId) {
            ProcessManager.completeJob(jobId);
        }
        const activeStages = State.get("activeStages") || [];
        activeStages.forEach(stage => {
            UI.updateProcessingStage(stage.id, "complete", "Complete");
        });
    }

    function applyProcessStages(statusPayload, inputType, outputType, useAI, jobId) {
        const backendStages = statusPayload?.stages || {};
        const progressPercent = statusPayload?.progress_percent;
        const activeStages = State.get("activeStages") || [];

        // Mapping backend stage keys to our internal IDs
        const mapping = {
            "transcribing": "transcribe",
            "analyzing": "ai_process",
            "structuring": "format",
            "complete": "save"
        };

        activeStages.forEach(stage => {
            // Find which backend stage corresponds to this stage
            const backendKey = Object.keys(mapping).find(key => mapping[key] === stage.id);
            if (!backendKey) return;

            const status = backendStages[backendKey];
            const stageLabel = stage.label;

            if (status === "complete") {
                UI.updateProcessingStage(stage.id, "complete", "Done");
                UI.appendSystemLog("STAGE_DONE", `${stageLabel} completed`);

                // If this job is the active job in ProcessManager, we might want to advance stage
                // but the current implementation of ProcessManager.advanceStage is sequential.
                // For now we'll rely on backend keys for granular status.
                const job = ProcessManager.getJob(jobId);
                if (job) {
                    const jobStage = job.stages.find(s => s.id === stage.id);
                    if (jobStage && jobStage.status !== "done") {
                        jobStage.status = "done";
                        // Auto-advance logic if needed
                    }
                }
            } else if (status === "in-progress" || status === "in_progress") {
                UI.updateProcessingStage(stage.id, "active", "Processing...");
                UI.appendSystemLog("STAGE_ACTIVE", `${stageLabel} in progress`);
                const job = ProcessManager.getJob(jobId);
                if (job) {
                    const jobStage = job.stages.find(s => s.id === stage.id);
                    if (jobStage) jobStage.status = "active";
                }
            } else if (status === "failed") {
                UI.updateProcessingStage(stage.id, "error", "Failed");
                UI.appendSystemLog("STAGE_ERR", `${stageLabel} failed`);
                const job = ProcessManager.getJob(jobId);
                if (job) {
                    const jobStage = job.stages.find(s => s.id === stage.id);
                    if (jobStage) jobStage.status = "error";
                }
            }
        });

        if (jobId) {
            const job = ProcessManager.getJob(jobId);
            if (job && progressPercent !== undefined) {
                job.progress = Math.round(progressPercent);
                ProcessManagerUI.updateJob(jobId);
            }
        }

        // Update progress bar if provided
        if (progressPercent !== undefined && progressPercent !== null) {
            const progressBar = document.getElementById("processing-progress-bar");
            const subtitle = document.getElementById("processing-subtitle");
            if (progressBar) {
                progressBar.style.width = `${progressPercent}%`;
            }
            if (subtitle) {
                subtitle.textContent = `Processing: ${progressPercent.toFixed(0)}% complete`;
            }
        }
    }

    function extractErrorMessage(payload, fallback) {
        if (!payload) return fallback;
        return payload.message || payload.detail || payload.error || fallback;
    }

    async function processWithPromptRequest(endpoint, formData, inputType, outputType, jobId) {
        // Check if AI processing should be skipped
        const skipAI = formData.get("skip_ai_processing") === "true";
        UI.showProcessingStages(inputType, outputType, !skipAI);

        // Log processing start
        UI.appendSystemLog("PROCESS_START", `Starting ${inputType.toUpperCase()} → ${outputType.toUpperCase()}`);
        if (skipAI) {
            UI.appendSystemLog("PROCESS_MODE", "Quick Save Mode (AI processing skipped)");
        } else {
            UI.appendSystemLog("PROCESS_MODE", "Full AI Processing Enabled");
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 120000); // 2 minute timeout for processing

        try {
            const resp = await fetch(endpoint, {
                method: "POST",
                body: formData,
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            let data = null;
            try {
                data = await resp.json();
            } catch (parseError) {
                throw new Error("Unable to parse server response");
            }

            console.log("[processWithPromptRequest] Response:", data);

            if (!resp.ok) {
                const errorMsg = extractErrorMessage(data, `Processing request failed (${resp.status})`);
                UI.appendSystemLog("PROCESS_ERR", errorMsg);
                throw new Error(errorMsg);
            }

            // Check if response has process_id for async polling
            if (data.process_id && (data.status === "in_progress" || data.status === "queued")) {
                UI.appendSystemLog("PROCESS_ASYNC", `Async processing started: ${data.process_id}`);
                const polled = await pollProcessStatus(data.process_id, inputType, outputType, !skipAI, jobId);
                if (polled.status === "success") {
                    markProcessingComplete(jobId);
                    UI.appendSystemLog("PROCESS_DONE", "Processing completed successfully");
                    return { ...data, ...polled.data, status: "success" };
                }
                if (polled.status === "cancelled") {
                    UI.appendSystemLog("PROCESS_CANCEL", "Processing cancelled by user");
                    throw new Error("Processing cancelled");
                }
                const pollError = polled.error || "Processing did not complete";
                UI.appendSystemLog("PROCESS_FAIL", pollError);
                throw new Error(pollError);
            }

            // Synchronous response - apply stages from response data
            if (data.status === "success") {
                UI.appendSystemLog("PROCESS_SYNC", "Synchronous processing completed");
                if (data.stages) {
                    applyProcessStages(data, inputType, outputType, useAI, jobId);
                }
                markProcessingComplete(jobId);
                UI.appendSystemLog("PROCESS_DONE", "Processing completed successfully");
                return data;
            }

            // Handle failed synchronous response
            const errorMsg = extractErrorMessage(data, "Processing failed");
            UI.appendSystemLog("PROCESS_FAIL", errorMsg);
            throw new Error(errorMsg);
        } catch (error) {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                UI.appendSystemLog("PROCESS_TIMEOUT", "Processing timeout exceeded");
                throw new Error('Processing timeout - your audio/text took too long to process. Try a shorter recording.');
            }
            if (error.message.includes('Failed to fetch')) {
                UI.appendSystemLog("PROCESS_CONNECTION", "Connection lost to server");
                throw new Error('Connection lost - please check your internet connection and try again');
            }
            // Error already logged above
            throw error;
        } finally {
            State.set("processingPollingController", null);
            UI.hideProcessingStages();
        }
    }

    async function processAudioWithPrompt(id, opts = {}) {
        const chunks = State.getAudioChunks();
        if (!chunks || chunks.length === 0) {
            UI.setStatus("No recording available to process", true);
            return;
        }

        console.log("[processAudioWithPrompt] Starting with prompt_id:", id);

        const formData = new FormData();
        formData.append("file", new Blob(chunks, { type: "audio/wav" }), "rec.wav");
        formData.append("prompt_id", id);
        formData.append("project_id", State.get("selectedProjectId") || "");
        formData.append("capture_mode", State.get("activeCaptureMode") || "session_summary");
        formData.append("destination_mode", State.get("promptDestinationMode") || "existing_project");
        formData.append("destination_project_id", State.get("selectedProjectId") || "");
        formData.append("llm_provider", State.get("llmProvider") || "openrouter");

        const outputType = mapPromptToOutputType(id);
        const jobId = ProcessManager.createJob("voice", outputType, true, `VOICE → ${outputType.toUpperCase()}`);

        try {
            console.log("[processAudioWithPrompt] Calling processWithPromptRequest, jobId:", jobId);
            const data = await processWithPromptRequest(`${Config.API_URL}/api/v1/process`, formData, "voice", outputType, jobId);
            console.log("[processAudioWithPrompt] Received data:", data);

            // Even if processing failed, if we have a transcript, show it
            if (data.status === "failed" && data.raw_transcript) {
                UI.setStatus(`Processing failed: ${data.error || "Unknown error"}. Transcript saved.`, true);
                // Show the transcript anyway so user can still save it
                showPromptResult(data);
                ProcessManager.failJob(jobId, data.error || "Processing failed");
            } else {
                console.log("[processAudioWithPrompt] Calling showPromptResult and completeJob with data:", data);
                UI.setStatus("Success");
                State.clearAudioChunks();
                showPromptResult(data);
                ProcessManager.completeJob(jobId, data);
            }
        } catch (e) {
            if (e.message !== "Processing cancelled") {
                console.error("[processAudioWithPrompt] Error:", e);
                UI.setStatus(e.message || "Audio processing failed", true);
                ProcessManager.failJob(jobId, e.message);
            }
        }
    }

    async function processTextWithPrompt(id, opts = {}) {
        const text = State.get("pendingManualText");
        if (!text || !text.trim()) {
            UI.setStatus("No text available to process", true);
            return;
        }

        console.log("[processTextWithPrompt] Starting with prompt_id:", id, "text length:", text?.length);

        const formData = new FormData();
        formData.append("text", text);
        formData.append("prompt_id", id);
        formData.append("project_id", State.get("selectedProjectId") || "");
        formData.append("capture_mode", State.get("activeCaptureMode") || "session_summary");
        formData.append("destination_mode", State.get("promptDestinationMode") || "existing_project");
        formData.append("destination_project_id", State.get("selectedProjectId") || "");
        formData.append("llm_provider", State.get("llmProvider") || "openrouter");

        const outputType = mapPromptToOutputType(id);
        const jobId = ProcessManager.createJob("text", outputType, true, `TEXT → ${outputType.toUpperCase()}`);

        try {
            console.log("[processTextWithPrompt] Calling processWithPromptRequest, jobId:", jobId);
            const data = await processWithPromptRequest(`${Config.API_URL}/api/v1/process_text`, formData, "text", outputType, jobId);
            console.log("[processTextWithPrompt] Received data:", data);

            // Even if processing failed, if we have a transcript, show it
            if (data.status === "failed" && data.raw_transcript) {
                UI.setStatus(`Processing failed: ${data.error || "Unknown error"}. Transcript saved.`, true);
                // Show the transcript anyway so user can still save it
                showPromptResult(data);
                State.set("pendingManualText", null);
                ProcessManager.failJob(jobId, data.error || "Processing failed");
            } else {
                console.log("[processTextWithPrompt] Calling showPromptResult and completeJob with data:", data);
                UI.setStatus("Success");
                State.set("pendingManualText", null);
                showPromptResult(data);
                ProcessManager.completeJob(jobId, data);
            }
        } catch (e) {
            if (e.message !== "Processing cancelled") {
                console.error("[processTextWithPrompt] Error:", e);
                UI.setStatus(e.message || "Text processing failed", true);
                ProcessManager.failJob(jobId, e.message);
            }
        }
    }

    async function pollProcessStatus(processId, inputType, outputType, useAI, jobId) {
        const pollInterval = 500; // Check every 500ms
        const maxAttempts = 100; // Timeout after 50 seconds
        let attempts = 0;
        
        // Create abort controller for cancellation
        const controller = new AbortController();
        State.set("processingPollingController", controller);
        
        console.log("[pollProcessStatus] Starting polling for process_id:", processId);
        
        while (attempts < maxAttempts && !controller.signal.aborted) {
            try {
                const resp = await fetch(`${Config.API_URL}/api/v1/process/${processId}/status`, {
                    signal: controller.signal
                });
                if (!resp.ok) {
                    const errorPayload = await resp.json().catch(() => ({}));
                    const message = extractErrorMessage(errorPayload, `Polling failed (${resp.status})`);
                    return { status: "failed", error: message };
                }
                const result = await resp.json();

                console.log("[pollProcessStatus] Status update:", result);

                if (result.status === "success" && result.data) {
                    const status = result.data;
                    applyProcessStages(status, inputType, outputType, useAI, jobId);

                    if (status.status === "success" || (status.stages && status.stages.complete === "complete")) {
                        console.log("[pollProcessStatus] Processing complete!");
                        return { status: "success", data: status };
                    }

                    if (status.status === "failed") {
                        return { status: "failed", error: status.error || "Processing failed", data: status };
                    }
                }
            } catch (e) {
                if (e.name === 'AbortError') {
                    console.log("[pollProcessStatus] Polling cancelled by user");
                    return { status: "cancelled" };
                }
                console.error("[pollProcessStatus] Error polling process status:", e);
            }
            
            attempts++;
            await new Promise(resolve => setTimeout(resolve, pollInterval));
        }

        return { status: "failed", error: "Processing status polling timed out" };
    }

    function showPromptResult(data) {
        const resultView = document.getElementById("prompt-result-view");
        const projectSelect = document.getElementById("prompt-result-project-select");
        if (!resultView) return;

        // Store the result data for later actions
        State.set("pendingPromptData", data);

        // Check if processing failed but we have transcript
        const isFailed = data.status === "failed";
        const rawTranscript = data.raw_transcript || data.transcript || "";

        // Get input mode for display
        const inputMode = State.get("inputMode") || "voice";
        const promptId = data.prompt_id || "";

        // Update input type badge
        const inputBadge = document.getElementById("prompt-result-input-badge");
        if (inputBadge) {
            const icon = inputMode === "voice" ? "mic" : "keyboard";
            const text = inputMode === "voice" ? "Voice Recording" : "Manual Entry";
            inputBadge.innerHTML = `
                <span class="material-symbols-outlined text-xs">${icon}</span>
                <span class="badge-text">${text}</span>
            `;
        }

        // Update prompt name display
        const promptNameEl = document.getElementById("prompt-result-prompt-name");
        if (promptNameEl) {
            const builtinNames = {
                "tidy_transcript": "Tidy Transcript",
                "extract_todos": "Extract Todos",
                "extract_ideas": "Extract Ideas",
                "create_summary": "Create Summary"
            };
            // Use backend-returned prompt name if available,
            // else look up builtin, else use prompt_id itself
            const promptName = data.prompt_name
                || builtinNames[promptId]
                || promptId
                || "Processing Result";
            promptNameEl.innerHTML = `
                <span class="material-symbols-outlined text-sm">auto_awesome</span>
                <span class="prompt-name-text">${promptName}</span>
            `;
        }

        // Render content based on data type
        renderPromptResultContent(data, isFailed, rawTranscript);

        // Hide the prompt modal and show result view
        UI.hidePromptModal();

        // Add body class to disable background interactions
        document.body.classList.add("popup-active");
        const resultBackdrop = document.getElementById("result-backdrop");
        if (resultBackdrop) resultBackdrop.style.display = "block";
        document.body.style.overflow = "hidden";
        resultView.classList.remove("hidden");

        // Load projects into the selector
        loadProjectsToResultSelector();

        // Set up transform buttons to switch between content containers
        setupTransformButtons(data);

        // Set up action buttons
        setupResultActionButtons(resultView, projectSelect, data, rawTranscript);

        if (projectSelect) {
            projectSelect.onchange = (e) => {
                if (e.target.value === "__new__") {
                    Projects.openCreateModal();
                    projectSelect.value = "";
                }
            };
        }
    }

    /**
     * Render prompt result content based on data type
     */
    function renderPromptResultContent(data, isFailed, rawTranscript) {
        const todos = data.generated_todos || [];
        const ideas = data.extracted_ideas || [];
        const keyPoints = data.key_points || [];
        const summary = data.summary || "";

        // Get container elements
        const summaryContainer = document.getElementById("prompt-result-summary-container");
        const todosContainer = document.getElementById("prompt-result-todos-container");
        const ideasContainer = document.getElementById("prompt-result-ideas-container");
        const keypointsContainer = document.getElementById("prompt-result-keypoints-container");
        const transcriptContainer = document.getElementById("prompt-result-transcript-container");
        const textarea = document.getElementById("prompt-result-textarea");

        // Hide all containers first
        [summaryContainer, todosContainer, ideasContainer, keypointsContainer, transcriptContainer].forEach(el => {
            if (el) el.classList.remove("active");
        });
        if (textarea) textarea.classList.add("hidden");

        // Handle failed processing
        if (isFailed && rawTranscript) {
            UI.setStatus(`⚠️ Processing failed: ${data.error || "Unknown error"}. Transcript saved to session - you can still add it to a project.`, true);
            console.log("[showPromptResult] Failed processing data:", data);

            // Show transcript for failed processing
            if (transcriptContainer) {
                const transcriptEl = document.getElementById("prompt-result-transcript");
                if (transcriptEl) {
                    transcriptEl.textContent = rawTranscript;
                }
                transcriptContainer.classList.add("active");
            }
            return;
        }

        // Handle custom prompt result (raw text output, no structured data)
        if (data.custom_prompt_result) {
            console.log("[renderPromptResultContent] Custom prompt result detected:", {
                promptId: data.prompt_id,
                promptName: data.prompt_name,
                resultLength: data.custom_prompt_result?.length
            });

            // Show custom_prompt_result in the summary text container (rendered as markdown)
            const summaryEl = document.getElementById("prompt-result-summary");
            if (summaryEl && summaryContainer) {
                // Store raw markdown for copy functionality
                summaryEl.dataset.rawMarkdown = data.custom_prompt_result;
                summaryEl.innerHTML = Utils.renderMarkdown(data.custom_prompt_result);
                summaryEl.classList.add('markdown-body');
                summaryContainer.classList.add("active");
            }

            // Update tab label to show prompt name instead of "SUMMARY"
            const summaryTab = document.querySelector('[data-transform="summary"]');
            if (summaryTab && data.prompt_name) {
                const labelSpan = summaryTab.querySelector('span:not(.material-symbols-outlined)');
                if (labelSpan) {
                    labelSpan.textContent = data.prompt_name.toUpperCase();
                } else {
                    summaryTab.childNodes.forEach(node => {
                        if (node.nodeType === 3) node.textContent = ' ' + data.prompt_name.toUpperCase();
                    });
                }
            }

            // Update section header title
            const sectionTitle = document.getElementById('prompt-result-summary-title');
            if (sectionTitle) {
                // Set the FULL header text to just the prompt name, replacing both icon and old text
                sectionTitle.innerHTML = `<span>${data.prompt_name?.toUpperCase() || 'RESULT'}</span>`;
            }

            // Always populate and show transcript for custom prompts too
            const transcriptEl = document.getElementById("prompt-result-transcript");
            if (transcriptEl && rawTranscript) {
                transcriptEl.textContent = rawTranscript;
                if (transcriptContainer) transcriptContainer.classList.add("active");
            }

            // Hide TODOS, IDEAS, KEY POINTS tabs — they are empty for custom prompts
            document.querySelectorAll('.prompt-transform-btn').forEach(btn => {
                const t = btn.dataset.transform;
                if (t !== 'summary' && t !== 'raw' && t !== 'transcript') {
                    btn.classList.add('hidden');
                }
            });

            // Set status message
            if (rawTranscript) {
                const wordCount = Utils.countWords(rawTranscript);
                UI.setStatus(`Custom prompt "${data.prompt_name || 'Unknown'}" processed (${wordCount} words input)`);
            }

            return;
        }

        // Debug logging for custom prompts
        console.log("[showPromptResult] Processing result:", {
            promptId: data.prompt_id,
            hasSummary: !!summary,
            summaryLength: summary?.length,
            todosCount: todos.length,
            ideasCount: ideas.length,
            keyPointsCount: keyPoints.length,
            hasRawTranscript: !!rawTranscript
        });

        // Determine which containers to show based on available data
        let hasContent = false;

        // Debug logging for custom prompts
        console.log("[renderPromptResultContent] Data received:", {
            hasSummary: !!summary,
            summaryLength: summary?.length,
            summaryPreview: summary?.substring(0, 100),
            todosCount: todos.length,
            ideasCount: ideas.length,
            keyPointsCount: keyPoints.length
        });

        // Summary
        if (summaryContainer && summary) {
            const summaryEl = document.getElementById("prompt-result-summary");
            if (summaryEl) {
                summaryEl.textContent = summary;
            }
            summaryContainer.classList.add("active");
            hasContent = true;
        }

        // Todos
        if (todosContainer && todos.length > 0) {
            const todosListEl = document.getElementById("prompt-result-todos-list");
            if (todosListEl) {
                todosListEl.innerHTML = todos.map((todo, idx) => `
                    <div class="prompt-result-todo-item">
                        <input type="checkbox" class="prompt-result-todo-checkbox" id="result-todo-${idx}" />
                        <label for="result-todo-${idx}" class="prompt-result-todo-text">${Utils.escapeHtml(todo)}</label>
                    </div>
                `).join("");
            }
            todosContainer.classList.add("active");
            hasContent = true;
        }

        // Ideas
        if (ideasContainer && ideas.length > 0) {
            const ideasListEl = document.getElementById("prompt-result-ideas-list");
            if (ideasListEl) {
                ideasListEl.innerHTML = ideas.map((idea, idx) => `
                    <div class="prompt-result-idea-card">
                        <div class="prompt-result-idea-header">
                            <span class="material-symbols-outlined">lightbulb</span>
                        </div>
                        <div class="prompt-result-idea-text">${Utils.escapeHtml(idea)}</div>
                    </div>
                `).join("");
            }
            ideasContainer.classList.add("active");
            hasContent = true;
        }

        // Key Points
        if (keypointsContainer && keyPoints.length > 0) {
            const keypointsListEl = document.getElementById("prompt-result-keypoints-list");
            if (keypointsListEl) {
                keypointsListEl.innerHTML = keyPoints.map((kp, idx) => `
                    <div class="prompt-result-keypoint-item">
                        <span class="material-symbols-outlined">check_small</span>
                        <span class="prompt-result-keypoint-text">${Utils.escapeHtml(kp)}</span>
                    </div>
                `).join("");
            }
            keypointsContainer.classList.add("active");
            hasContent = true;
        }

        // Raw Transcript (always available if we have it)
        if (transcriptContainer && rawTranscript) {
            const transcriptEl = document.getElementById("prompt-result-transcript");
            if (transcriptEl) {
                transcriptEl.textContent = rawTranscript;
            }
            transcriptContainer.classList.add("active");
            hasContent = true;
        }

        // Fallback to textarea if no structured content
        if (!hasContent) {
            if (textarea) {
                textarea.value = rawTranscript || summary || "";
                textarea.classList.remove("hidden");
            }
        }

        // Set status message
        if (rawTranscript) {
            const wordCount = Utils.countWords(rawTranscript);
            const preview = rawTranscript.length > 200 ? rawTranscript.substring(0, 200) + "..." : rawTranscript;
            UI.setStatus(`Transcript captured (${wordCount} words): "${preview}"`);
        } else {
            UI.setStatus("Processing complete");
        }
    }

    /**
     * Set up transform button handlers to switch between content containers
     */
    function setupTransformButtons(data) {
        const buttons = document.querySelectorAll(".prompt-transform-btn");
        const containers = {
            "summary": document.getElementById("prompt-result-summary-container"),
            "todos": document.getElementById("prompt-result-todos-container"),
            "ideas": document.getElementById("prompt-result-ideas-container"),
            "keypoints": document.getElementById("prompt-result-keypoints-container"),
            "raw": document.getElementById("prompt-result-transcript-container")
        };
        const textarea = document.getElementById("prompt-result-textarea");

        // Hide containers that don't have content
        const todos = data.generated_todos || [];
        const ideas = data.extracted_ideas || [];
        const keyPoints = data.key_points || [];
        const rawTranscript = data.raw_transcript || data.transcript || "";
        const summary = data.summary || "";

        // Reset display styles for all containers first
        Object.values(containers).forEach(el => {
            if (el) el.style.display = "";
        });

        // Hide containers that don't have content (except summary - always available for custom prompts)
        if (todos.length === 0 && containers.todos) containers.todos.style.display = "none";
        if (ideas.length === 0 && containers.ideas) containers.ideas.style.display = "none";
        if (keyPoints.length === 0 && containers.keypoints) containers.keypoints.style.display = "none";
        if (!rawTranscript && containers.raw) containers.raw.style.display = "none";
        // Summary container is NEVER hidden - it's the default for custom prompts

        // Set default active button based on available content
        // Determine which tab to show first based on what the user actually requested
        const requestedOutput = data.capture_mode
            || data.output_type
            || "summary";

        // Priority: show requested output type first if data has that field populated
        const hasCustomOutput = data.structured_data
            && Object.keys(data.structured_data).length > 0;
        const hasTodos = todos.length > 0;
        const hasIdeas = ideas.length > 0;
        const hasSummary = summary.length > 0;

        let defaultTransform = "summary";
        if (hasCustomOutput) defaultTransform = "summary";
        else if (requestedOutput.includes("todo") && hasTodos) defaultTransform = "todos";
        else if (requestedOutput.includes("idea") && hasIdeas) defaultTransform = "ideas";
        else if (hasSummary) defaultTransform = "summary";
        else if (hasTodos) defaultTransform = "todos";
        else if (hasIdeas) defaultTransform = "ideas";
        else if (keyPoints.length > 0) defaultTransform = "keypoints";
        else if (rawTranscript) defaultTransform = "raw";

        // Set active class on default button
        buttons.forEach(btn => {
            if (btn.dataset.transform === defaultTransform) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        });

        // Show default container
        Object.values(containers).forEach(el => {
            if (el) el.classList.remove("active");
        });
        if (textarea) textarea.classList.add("hidden");

        const defaultContainer = containers[defaultTransform];
        if (defaultContainer) {
            defaultContainer.classList.add("active");
        }

        // Always show transcript container alongside the main result
        if (containers.raw && rawTranscript) {
            containers.raw.classList.add("active");
        }

        buttons.forEach(btn => {
            btn.onclick = () => {
                const transform = btn.dataset.transform;

                // Update active button state
                buttons.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");

                // Hide all containers except the raw transcript container (which stays visible)
                Object.values(containers).forEach(el => {
                    if (el && el.style.display !== "none" && el !== containers.raw) {
                        el.classList.remove("active");
                    }
                });
                if (textarea) textarea.classList.add("hidden");

                // Show selected container (if it has content)
                const selectedContainer = containers[transform];
                if (selectedContainer && selectedContainer.style.display !== "none") {
                    selectedContainer.classList.add("active");
                } else if (textarea) {
                    // Fallback to textarea
                    if (transform === "summary") textarea.value = data.summary || "";
                    else if (transform === "todos") textarea.value = todos.join("\n");
                    else if (transform === "ideas") textarea.value = ideas.join("\n");
                    else if (transform === "keypoints") textarea.value = keyPoints.join("\n");
                    else if (transform === "raw") textarea.value = rawTranscript || "";
                    textarea.classList.remove("hidden");
                }
            };
        });
    }

    /**
     * Set up action button handlers
     */
    function setupResultActionButtons(resultView, projectSelect, data, rawTranscript) {
        // Discard button
        const discardBtn = document.getElementById("prompt-discard-btn");
        if (discardBtn) {
            discardBtn.onclick = () => {
                resultView.classList.add("hidden");
                document.body.classList.remove("popup-active");
                const resultBackdrop = document.getElementById("result-backdrop");
                if (resultBackdrop) resultBackdrop.style.display = "none";
                document.body.style.overflow = "";
                State.set("pendingPromptData", null);
            };
        }

        // Minimize button
        const minimizeBtn = document.getElementById("prompt-result-minimize");
        if (minimizeBtn) {
            minimizeBtn.onclick = () => {
                resultView.classList.add("hidden");
                document.body.classList.remove("popup-active");
                const resultBackdrop = document.getElementById("result-backdrop");
                if (resultBackdrop) resultBackdrop.style.display = "none";
                document.body.style.overflow = "";
                State.set("minimizedPromptResult", true);
                UI.els.promptRestoreBtn?.classList.remove("hidden");
                UI.setStatus("Prompt result minimized - click Restore to reopen");
            };
        }

        // Copy button - copy visible content (or raw markdown for custom prompts)
        const copyBtn = document.getElementById("prompt-copy-btn");
        const copyText = document.getElementById("prompt-copy-text");
        if (copyBtn) {
            copyBtn.onclick = () => {
                let textToCopy = "";
                let isCustomPrompt = false;

                // Check if we're displaying a custom prompt result
                const summaryContainer = document.getElementById("prompt-result-summary-container");
                const summaryEl = document.getElementById("prompt-result-summary");
                if (summaryEl && summaryEl.classList.contains('markdown-body') && summaryContainer?.classList.contains('active')) {
                    // For custom prompts, get the raw markdown from data attribute
                    textToCopy = summaryEl.dataset.rawMarkdown || summaryEl.innerText;
                    isCustomPrompt = true;
                } else {
                    // For standard prompts, get text from active container
                    const activeContainer = document.querySelector(".prompt-result-content-container.active");
                    if (activeContainer) {
                        textToCopy = activeContainer.innerText;
                    } else {
                        const textarea = document.getElementById("prompt-result-textarea");
                        if (textarea) {
                            textToCopy = textarea.value;
                        }
                    }
                }

                if (textToCopy) {
                    // Update button text for custom prompts
                    const originalText = copyText?.textContent || "Copy";
                    if (isCustomPrompt && copyText) {
                        copyText.textContent = "Copy Markdown";
                    }

                    navigator.clipboard.writeText(textToCopy).then(() => {
                        if (copyText) {
                            copyText.textContent = "Copied!";
                            setTimeout(() => {
                                copyText.textContent = isCustomPrompt ? "Copy Markdown" : originalText;
                            }, 2000);
                        }
                    }).catch(err => {
                        console.error("Failed to copy:", err);
                        // Fallback for older browsers
                        const textarea = document.getElementById("prompt-result-textarea");
                        if (textarea) {
                            textarea.value = textToCopy;
                            textarea.select();
                            document.execCommand("copy");
                            if (copyText) {
                                copyText.textContent = "Copied!";
                                setTimeout(() => {
                                    copyText.textContent = isCustomPrompt ? "Copy Markdown" : originalText;
                                }, 2000);
                            }
                        }
                    });
                }
            };
        }

        // Add to Project button
        const addBtn = document.getElementById("prompt-add-btn");
        if (addBtn) {
            addBtn.onclick = async () => {
                const promptData = State.get("pendingPromptData");
                const selectedProjectId = projectSelect?.value;

                if (!promptData) {
                    UI.setStatus("No prompt data available", true);
                    return;
                }

                if (!selectedProjectId || selectedProjectId === "") {
                    UI.setStatus("Please select a project first", true);
                    return;
                }

                if (selectedProjectId === "__new__") {
                    Projects.openCreateModal();
                    State.set("pendingPromptDataForNewProject", promptData);
                    resultView.classList.add("hidden");
                    document.body.classList.remove("popup-active");
                    const resultBackdrop = document.getElementById("result-backdrop");
                    if (resultBackdrop) resultBackdrop.style.display = "none";
                    document.body.style.overflow = "";
                    return;
                }

                await addPromptResultsToProject(selectedProjectId, promptData);
                resultView.classList.add("hidden");
                document.body.classList.remove("popup-active");
                const resultBackdrop = document.getElementById("result-backdrop");
                if (resultBackdrop) resultBackdrop.style.display = "none";
                document.body.style.overflow = "";
                State.set("pendingPromptData", null);
            };
        }

        // Save as Raw Transcript button
        const saveRawBtn = document.getElementById("prompt-save-raw-btn");
        if (saveRawBtn) {
            const hasOnlyTranscript = !data.summary && !data.generated_todos?.length && !data.extracted_ideas?.length;
            saveRawBtn.style.display = (rawTranscript && hasOnlyTranscript) ? "flex" : "none";

            saveRawBtn.onclick = async () => {
                const promptData = State.get("pendingPromptData");
                const selectedProjectId = projectSelect?.value;

                if (!promptData || !promptData.raw_transcript) {
                    UI.setStatus("No transcript available to save", true);
                    return;
                }

                if (!selectedProjectId || selectedProjectId === "") {
                    UI.setStatus("Please select a project first", true);
                    return;
                }

                if (selectedProjectId === "__new__") {
                    Projects.openCreateModal();
                    State.set("pendingPromptDataForNewProject", promptData);
                    resultView.classList.add("hidden");
                    document.body.classList.remove("popup-active");
                    const resultBackdrop = document.getElementById("result-backdrop");
                    if (resultBackdrop) resultBackdrop.style.display = "none";
                    document.body.style.overflow = "";
                    return;
                }

                try {
                    saveRawBtn.disabled = true;
                    saveRawBtn.innerHTML = `<span class="material-symbols-outlined animate-spin text-xs">progress_activity</span> Saving...`;

                    const formData = new FormData();
                    formData.append("text", promptData.raw_transcript);
                    formData.append("project_id", selectedProjectId);
                    formData.append("capture_mode", "session_summary");

                    const resp = await fetch(`${Config.API_URL}/api/v1/save_transcript`, {
                        method: "POST",
                        body: formData
                    });

                    if (!resp.ok) {
                        const errorData = await resp.json().catch(() => ({}));
                        throw new Error(errorData.detail || errorData.message || "Failed to save transcript");
                    }

                    const result = await resp.json();

                    if (result.transcript_id) {
                        UI.setStatus("✓ Raw transcript saved to session!", false);
                        resultView.classList.add("hidden");
                        document.body.classList.remove("popup-active");
                        const resultBackdrop = document.getElementById("result-backdrop");
                        if (resultBackdrop) resultBackdrop.style.display = "none";
                        document.body.style.overflow = "";
                        State.set("pendingPromptData", null);
                    } else {
                        throw new Error(result.error || "Failed to save transcript");
                    }
                } catch (e) {
                    UI.setStatus("Failed to save: " + e.message, true);
                } finally {
                    saveRawBtn.disabled = false;
                    saveRawBtn.innerHTML = `<span class="material-symbols-outlined text-xs align-text-bottom mr-1">save</span>Save as Raw Transcript`;
                }
            };
        }
    }

    async function loadProjectsToResultSelector() {
        const projectSelect = document.getElementById("prompt-result-project-select");
        if (!projectSelect) return;

        try {
            const resp = await API.getProjects();
            const projects = resp.data || [];

            projectSelect.innerHTML = '<option value="">No Project (Save Globally)</option>' +
                '<option value="__ai__">AI Create New Project</option>' +
                '<option value="__new__">+ New Project (Manual)</option>' +
                projects.map(p => `<option value="${p.id || p._id}">${Utils.escapeHtml(p.name)}</option>`).join("");
        } catch (e) {
            console.error("Error loading projects for result selector:", e);
        }
    }

    return { startRecording, stopRecording, pauseRecording, resumeRecording, processAudioWithPrompt, processTextWithPrompt, getIsRecording: () => isRecording, getIsPaused: () => isPaused };
})();

// ============================================
// API MODULE
// ============================================
const API = (() => {
    const REQUEST_TIMEOUT_MS = 30000; // 30 second timeout
    
    async function request(path, opts = {}) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        
        try {
            const resp = await fetch(`${Config.API_URL}${path}`, { 
                ...opts, 
                headers: { 'Content-Type': 'application/json', ...opts.headers },
                signal: controller.signal
            });
            clearTimeout(timeoutId);
            
            if (!resp.ok) {
                const errorData = await resp.json().catch(() => ({}));
                throw new Error(errorData.detail || errorData.message || `HTTP ${resp.status}: ${resp.statusText}`);
            }
            
            return await resp.json();
        } catch (error) {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                throw new Error('Request timeout - server took too long to respond');
            }
            if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
                throw new Error('Network error - please check your connection and ensure the backend is running');
            }
            throw error;
        }
    }
    
    return {
        getProjects: () => request("/api/v1/projects"),
        getProject: (id) => request(`/api/v1/projects/${id}`),
        updateProject: (id, data) => request(`/api/v1/projects/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
        createProject: (name, description, color) => request("/api/v1/projects", { method: "POST", body: JSON.stringify({ name, description, color }) }),
        getIdeas: (pId) => request(`/api/v1/ideas${pId ? `?project_id=${pId}` : ""}`),
        createIdea: (data) => request("/api/v1/ideas", { method: "POST", body: JSON.stringify(data) }),
        updateIdea: (id, data) => request(`/api/v1/ideas/${id}`, { method: "PUT", body: JSON.stringify(data) }),
        getTodos: (pId, status) => {
            // Use project-specific endpoint when pId is provided for proper filtering
            if (pId) {
                return request(`/api/v1/projects/${pId}/todos`);
            }
            // Otherwise use general endpoint with filters
            let params = new URLSearchParams();
            if (status) params.append("status", status);
            const query = params.toString();
            return request(`/api/v1/todos${query ? "?" + query : ""}`);
        },
        createTodo: (data) => request("/api/v1/todos", { method: "POST", body: JSON.stringify(data) }),
        updateTodo: (id, data) => request(`/api/v1/todos/${id}`, { method: "PUT", body: JSON.stringify(data) }),
        toggleTodo: (id) => request(`/api/v1/todos/${id}/toggle`, { method: "POST" }),
        deleteTodo: (id) => request(`/api/v1/todos/${id}`, { method: "DELETE" }),
        getTranscripts: () => request("/api/v1/transcripts"),
        getProjectSessions: (pId, limit = 100) => request(`/api/v1/projects/${pId}/sessions?limit=${limit}`),
        getPrompts: () => request("/api/v1/prompts"),
        // Ollama control - uses dedicated fast timeout
        getOllamaStatus: () => ollamaRequest("/api/v1/ollama/status"),
        startOllama: () => request("/api/v1/ollama/start", { method: "POST" }),
        stopOllama: () => request("/api/v1/ollama/stop", { method: "POST" })
    };

    // Dedicated Ollama request function with fast timeout
    async function ollamaRequest(path, opts = {}) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1500); // 1.5s timeout for Ollama

        try {
            const resp = await fetch(`${Config.API_URL}${path}`, {
                ...opts,
                headers: { 'Content-Type': 'application/json', ...opts.headers },
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (!resp.ok) {
                const errorData = await resp.json().catch(() => ({}));
                throw new Error(errorData.detail || errorData.message || `HTTP ${resp.status}: ${resp.statusText}`);
            }

            return await resp.json();
        } catch (error) {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                // Return a valid "not running" response instead of throwing
                return { status: "success", data: { running: false, model_count: 0, error: "Timeout" } };
            }
            if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
                return { status: "success", data: { running: false, model_count: 0, error: "Network error" } };
            }
            throw error;
        }
    }
})();

// ============================================
// FEATURE MODULES
// ============================================

// ============================================
// OLLAMA MODULE - Server status and control
// ============================================
const OllamaModule = (() => {
    let statusPollingInterval = null;
    let isRunning = false;
    let statusCallback = null;
    let lastKnownState = null;
    let consecutiveFailures = 0;

    // Check Ollama status
    async function checkStatus() {
        try {
            const result = await API.getOllamaStatus();
            const data = result.data || {};
            isRunning = data.running || false;
            consecutiveFailures = 0; // Reset on success

            if (statusCallback) {
                statusCallback(isRunning, data);
            }

            // Only log state changes, not every poll
            const currentState = isRunning ? 'running' : 'stopped';
            if (lastKnownState !== currentState) {
                lastKnownState = currentState;
                // Only log if we've had fewer than 3 consecutive failures (avoid spam)
                if (consecutiveFailures < 3) {
                    console.log("[OllamaModule] Status:", currentState);
                }
            }

            return { running: isRunning, data };
        } catch (error) {
            // Silent fail - this is expected when Ollama is not running
            isRunning = false;
            consecutiveFailures++;
            if (statusCallback) {
                statusCallback(false, { running: false, model_count: 0 });
            }
            return { running: false, error: error.message };
        }
    }

    // Start Ollama server
    async function start() {
        try {
            UI.setStatus("Starting Ollama server...", false);
            const result = await API.startOllama();
            await checkStatus(); // Refresh status
            UI.setStatus("Ollama server started", false);
            return { success: true, ...result };
        } catch (error) {
            UI.setStatus("Failed to start Ollama: " + error.message, true);
            return { success: false, error: error.message };
        }
    }

    // Stop Ollama server
    async function stop() {
        try {
            UI.setStatus("Stopping Ollama server...", false);
            const result = await API.stopOllama();
            await checkStatus(); // Refresh status
            UI.setStatus("Ollama server stopped", false);
            return { success: true, ...result };
        } catch (error) {
            UI.setStatus("Failed to stop Ollama: " + error.message, true);
            return { success: false, error: error.message };
        }
    }

    // Start polling for status changes
    function startPolling(callback, intervalMs = 3000) {
        statusCallback = callback;
        
        // Initial check
        checkStatus();
        
        // Clear any existing interval
        if (statusPollingInterval) {
            clearInterval(statusPollingInterval);
        }
        
        // Start polling
        statusPollingInterval = setInterval(() => {
            checkStatus();
        }, intervalMs);
    }

    // Stop polling
    function stopPolling() {
        if (statusPollingInterval) {
            clearInterval(statusPollingInterval);
            statusPollingInterval = null;
        }
    }

    // Get current status
    function isOllamaRunning() {
        return isRunning;
    }

    return {
        checkStatus,
        start,
        stop,
        startPolling,
        stopPolling,
        isOllamaRunning
    };
})();

// Setup project selector close handlers (defined here, outside UI module)
function setupProjectSelectorCloseHandlers() {
    const { els } = UI;

    // Overlay click - close when clicking the dark background
    if (els.projectSelectorOverlay) {
        els.projectSelectorOverlay.addEventListener("click", (e) => {
            e.stopPropagation();
            UI.closeProjectSelector();
        });
    }

    // Container click - close when clicking outside the content area
    if (els.projectSelectorContainer) {
        els.projectSelectorContainer.addEventListener("click", (e) => {
            // Only close if clicking the container itself or overlay, not the content
            if (e.target === els.projectSelectorContainer || e.target.id === "project-selector-overlay") {
                UI.closeProjectSelector();
            }
        });
    }
    
    // ESC key to close
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && State.get("isProjectSelectorOpen")) {
            UI.closeProjectSelector();
        }
    });
}

const Ideas = {
    load: async (pId, containerEl) => {
        const target = containerEl || UI.els.ideasList;

        // Show loading skeleton FIRST
        if (target) {
            target.innerHTML = `
                <div class="skeleton-container space-y-3">
                    <div class="skeleton h-12 w-full"></div>
                    <div class="skeleton h-12 w-full"></div>
                    <div class="skeleton h-12 w-full"></div>
                </div>`;
        }

        // Force browser repaint before fetching data
        await new Promise(resolve => requestAnimationFrame(resolve));

        const d = await API.getIdeas(pId);
        const list = d.data || [];

        if (target) {
            target.innerHTML = list.length ? list.map(i => `
                <div class="idea-item animate-fade-in group">
                    <div class="flex items-start gap-3">
                        <span class="material-symbols-outlined text-[var(--brass)] text-lg flex-shrink-0 mt-0.5">lightbulb</span>
                        <span class="flex-1 text-base opacity-90">${Utils.escapeHtml(i.content)}</span>
                        <button class="idea-add-to-project-btn opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:text-[var(--brass)]" title="Add to Project" data-idea-id="${i.id || i._id}" data-idea-content="${encodeURIComponent(i.content)}">
                            <span class="material-symbols-outlined text-sm">folder_copy</span>
                        </button>
                    </div>
                </div>
            `).join("") : '<p class="empty-buffer-msg text-center opacity-30 py-8">No ideas captured</p>';
            
            // Add event listeners for "Add to Project" buttons
            target.querySelectorAll('.idea-add-to-project-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const ideaId = e.currentTarget.dataset.ideaId;
                    const ideaContent = decodeURIComponent(e.currentTarget.dataset.ideaContent);
                    Ideas.addToProject(ideaId, ideaContent);
                });
            });
        }
    },
    addToProject: async (ideaId, ideaContent) => {
        // Show project selector
        const projects = await API.getProjects();
        const projectList = projects.data || [];
        
        if (projectList.length === 0) {
            UI.setStatus("No projects available. Create a project first.", true);
            return;
        }
        
        // Build project selection HTML
        const projectOptions = projectList.map(p => 
            `<button class="project-select-option p-3 border border-[var(--brass)]/20 hover:bg-[var(--brass)]/10 text-left todo-item" data-project-id="${p.id || p._id}">
                <div class="font-bold">${Utils.escapeHtml(p.name)}</div>
                <div class="text-xs opacity-60">${Utils.escapeHtml(p.description || 'No description')}</div>
            </button>`
        ).join("");
        
        const html = `
            <div class="text-sm opacity-60 mb-4">Select a project to add this idea:</div>
            <div class="max-h-64 overflow-y-auto space-y-2 mb-4">${projectOptions}</div>
        `;
        
        UI.openInputModal({
            title: "ADD IDEA TO PROJECT",
            subtitle: `"${ideaContent.substring(0, 50)}${ideaContent.length > 50 ? '...' : ''}"`,
            customContent: html,
            confirmText: "Cancel",
            hideConfirm: true
        });
        
        // Handle project selection
        setTimeout(() => {
            document.querySelectorAll('.project-select-option').forEach(option => {
                option.addEventListener('click', async () => {
                    const projectId = option.dataset.projectId;
                    try {
                        await API.updateIdea(ideaId, { project_id: projectId });
                        UI.setStatus("Idea added to project", false);
                        UI.closeInputModal();
                        Ideas.load(pId, target); // Refresh list
                    } catch (e) {
                        UI.setStatus("Failed to add idea: " + e.message, true);
                    }
                });
            });
        }, 100);
    }
};
const Todos = {
    load: async (pId, status, containerEl) => {
        // If pId is explicitly provided (e.g., from project detail view), use only that
        // Otherwise, fall back to filter dropdowns for the main todos view
        const projId = pId !== undefined && pId !== null
            ? pId
            : (UI.els.todoProjectFilter ? UI.els.todoProjectFilter.value : null);
        const stat = status !== undefined && status !== null
            ? status
            : (UI.els.todoStatusFilter ? UI.els.todoStatusFilter.value : null);
        const target = containerEl || UI.els.todosList;

        // Show loading skeleton FIRST
        if (target) {
            target.innerHTML = `
                <div class="skeleton-container space-y-2">
                    <div class="skeleton h-10 w-full"></div>
                    <div class="skeleton h-10 w-full"></div>
                    <div class="skeleton h-10 w-full"></div>
                    <div class="skeleton h-10 w-full"></div>
                </div>`;
        }

        // Force browser repaint before fetching data
        await new Promise(resolve => requestAnimationFrame(resolve));

        const d = await API.getTodos(projId, stat);

        if (target) {
            target.innerHTML = (d.data||[]).map(i => `
                <div class="todo-item ${i.completed?'completed':''} animate-fade-in group">
                    <div class="flex items-center gap-4">
                        <input type="checkbox" ${i.completed?'checked':''} class="laboratory-checkbox" onclick="Todos.toggle('${i.id}')">
                        <span class="flex-1 todo-text ${i.completed?'completed':''}">${Utils.escapeHtml(i.content)}</span>
                        <button class="todo-add-to-project-btn opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:text-[var(--brass)]" title="Add to Project" data-todo-id="${i.id}" data-todo-content="${encodeURIComponent(i.content)}">
                            <span class="material-symbols-outlined text-sm">folder_copy</span>
                        </button>
                        <button onclick="Todos.remove('${i.id}')" class="mono-font text-[9px] uppercase tracking-widest opacity-20 hover:opacity-100 hover:text-red-400 transition-opacity">Purge</button>
                    </div>
                </div>
            `).join("") || '<p class="empty-buffer-msg">Buffer empty: No active todos</p>';
            
            // Add event listeners for "Add to Project" buttons
            target.querySelectorAll('.todo-add-to-project-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const todoId = e.currentTarget.dataset.todoId;
                    const todoContent = decodeURIComponent(e.currentTarget.dataset.todoContent);
                    Todos.addToProject(todoId, todoContent);
                });
            });
        }
    },
    addToProject: async (todoId, todoContent) => {
        // Show project selector
        const projects = await API.getProjects();
        const projectList = projects.data || [];
        
        if (projectList.length === 0) {
            UI.setStatus("No projects available. Create a project first.", true);
            return;
        }
        
        // Build project selection HTML
        const projectOptions = projectList.map(p => 
            `<button class="project-select-option p-3 border border-[var(--brass)]/20 hover:bg-[var(--brass)]/10 text-left todo-item" data-project-id="${p.id || p._id}">
                <div class="font-bold">${Utils.escapeHtml(p.name)}</div>
                <div class="text-xs opacity-60">${Utils.escapeHtml(p.description || 'No description')}</div>
            </button>`
        ).join("");
        
        const html = `
            <div class="text-sm opacity-60 mb-4">Select a project to add this todo:</div>
            <div class="max-h-64 overflow-y-auto space-y-2 mb-4">${projectOptions}</div>
        `;
        
        UI.openInputModal({
            title: "ADD TODO TO PROJECT",
            subtitle: `"${todoContent.substring(0, 50)}${todoContent.length > 50 ? '...' : ''}"`,
            customContent: html,
            confirmText: "Cancel",
            hideConfirm: true
        });
        
        // Handle project selection
        setTimeout(() => {
            document.querySelectorAll('.project-select-option').forEach(option => {
                option.addEventListener('click', async () => {
                    const projectId = option.dataset.projectId;
                    try {
                        await API.updateTodo(todoId, { project_id: projectId });
                        UI.setStatus("Todo added to project", false);
                        UI.closeInputModal();
                        Todos.load(); // Refresh list
                    } catch (e) {
                        UI.setStatus("Failed to add todo: " + e.message, true);
                    }
                });
            });
        }, 100);
    },
    toggle: async (id) => {
        await API.toggleTodo(id);
        Todos.load();
        
        // Refresh project stats if we're on a project detail view
        const projectDetailId = State.get("selectedProjectDetailId");
        const currentView = State.get("currentView");
        if (projectDetailId && (currentView === "project-detail" || currentView === "todos")) {
            Projects.refreshStats(projectDetailId);
        }
    },
    remove: async (id) => { if (await UI.openConfirmModal({ title: "PURGE DATA", message: "Permanently delete this todo entry?" })) { await API.deleteTodo(id); Todos.load(); } }
};
const Projects = {
    load: async () => {
        // Log project loading
        UI.appendSystemLog("DB_READ", "LOADING PROJECT INDEX...");
        
        // Show loading state for CoverFlow FIRST
        if (UI.els.coverflowTrack) {
            UI.els.coverflowTrack.innerHTML = `
                <div class="skeleton-container flex gap-4">
                    <div class="skeleton w-48 h-64"></div>
                    <div class="skeleton w-48 h-64"></div>
                    <div class="skeleton w-48 h-64"></div>
                </div>`;
        }

        // Force browser repaint before fetching data
        await new Promise(resolve => requestAnimationFrame(resolve));

        const d = await API.getProjects();
        const list = d.data || [];
        CoverFlow.render(list);
        
        // Log project load complete
        UI.appendSystemLog("DB_READ", `PROJECT INDEX LOADED // ${list.length} PROJECTS FOUND`);

        if (UI.els.projectsList) {
            UI.els.projectsList.innerHTML = list.map((p, i) => {
                const projectId = p.id || p._id;
                if (!projectId) {
                    console.warn("Project without ID, skipping:", p);
                    return '';
                }
                return `<div onclick="Projects.openDetail('${projectId}')" class="todo-item" style="cursor: pointer; padding: 0; border: none; background: none;">
                    ${CoverFlow.getCardHtml(p, i)}
                </div>`;
            }).filter(Boolean).join("");
        }
        if (UI.els.todoProjectFilter) {
            const current = UI.els.todoProjectFilter.value;
            UI.els.todoProjectFilter.innerHTML = '<option value="">All Projects</option>' + list.filter(p => p.id || p._id).map(p => `<option value="${p.id || p._id}">${Utils.escapeHtml(p.name)}</option>`).join("");
            UI.els.todoProjectFilter.value = current;
        }
    },
    openDetail: async (id) => {
        if (!id) {
            console.error("Projects.openDetail called with undefined/null id");
            UI.setStatus("No project selected", true);
            return;
        }

        // INSTANTLY switch to project detail view
        UI.switchView("project-detail");

        // Show loading state for header IMMEDIATELY
        UI.els.projectDetailTitle.textContent = "LOADING...";
        UI.els.projectDetailDescription.textContent = "";
        if (UI.els.projectDetailStats) {
            UI.els.projectDetailStats.innerHTML = `
                <div class="skeleton-container grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div class="quick-action-card p-4">
                        <div class="skeleton h-4 w-24 mb-2"></div>
                        <div class="skeleton h-10 w-16"></div>
                    </div>
                    <div class="quick-action-card p-4">
                        <div class="skeleton h-4 w-24 mb-2"></div>
                        <div class="skeleton h-10 w-16"></div>
                    </div>
                    <div class="quick-action-card p-4">
                        <div class="skeleton h-4 w-24 mb-2"></div>
                        <div class="skeleton h-10 w-16"></div>
                    </div>
                    <div class="quick-action-card p-4">
                        <div class="skeleton h-4 w-24 mb-2"></div>
                        <div class="skeleton h-10 w-16"></div>
                    </div>
                </div>`;
        }

        // Force browser repaint BEFORE fetching data
        await new Promise(resolve => requestAnimationFrame(resolve));

        const d = await API.getProject(id);
        const p = d.data; if (!p) return;
        State.set("selectedProjectDetailId", id);
        State.set("selectedProjectId", id); // Sync global project selection
        const projectColor = p.color || "#6366f1";
        UI.els.projectDetailTitle.textContent = p.name;
        UI.els.projectDetailTitle.style.color = projectColor;
        UI.els.projectDetailTitle.style.textShadow = `0 0 12px ${projectColor}40`;
        UI.els.projectDetailDescription.textContent = p.description || "No description";

        // Sync the CoverFlow and other dropdowns
        CoverFlow.selectProjectById(id);

        // Render stats if the container exists
        if (UI.els.projectDetailStats) {
            const stats = p.stats || { ideas_total: 0, todos_total: 0, todos_completed: 0, sessions_total: 0 };
            UI.els.projectDetailStats.innerHTML = `
                <div class="quick-action-card p-4 animate-fade-in">
                    <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Storage: Ideas</span>
                    <div class="display-font text-3xl font-bold">${stats.ideas_total}</div>
                </div>
                <div class="quick-action-card p-4 animate-fade-in">
                    <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Directives: Active</span>
                    <div class="display-font text-3xl font-bold">${stats.todos_total - stats.todos_completed}</div>
                </div>
                <div class="quick-action-card p-4 animate-fade-in">
                    <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Directives: Done</span>
                    <div class="display-font text-3xl font-bold">${stats.todos_completed}</div>
                </div>
                <div class="quick-action-card p-4 animate-fade-in">
                    <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Session Count</span>
                    <div class="display-font text-3xl font-bold">${stats.sessions_total}</div>
                </div>
            `;
        }

        UI.switchView("project-detail");
        Projects.switchTab("overview");
    },
    switchTab: async (tab) => {
        const pId = State.get("selectedProjectDetailId");
        if (!pId) return;

        State.set("selectedProjectDetailTab", tab);
        Projects.updateTabActionButtons(tab);
        
        // Handle button active states
        UI.els.projectTabButtons.forEach(btn => {
            const isActive = btn.dataset.tab === tab;
            btn.classList.toggle("bg-[var(--brass)]/20", isActive);
            btn.classList.toggle("border-[var(--brass)]", isActive);
            btn.classList.toggle("opacity-100", isActive);
            btn.classList.toggle("opacity-50", !isActive);
        });

        const tabIds = ["overview", "ideas", "todos", "sessions", "attachments"];
        tabIds.forEach(id => {
            const el = document.getElementById(`project-tab-${id}`);
            if (el) {
                el.classList.toggle("hidden", id !== tab);
                if (id === tab) el.classList.add("animate-fade-in");
            }
        });

        if (tab === "overview") Projects.loadOverview(pId);
        else if (tab === "ideas") Ideas.load(pId, document.getElementById("project-tab-ideas"));
        else if (tab === "todos") Todos.load(pId, null, document.getElementById("project-tab-todos"));
        else if (tab === "sessions") Projects.loadSessions(pId);
        else if (tab === "results") Projects.loadResults(pId);
        else if (tab === "attachments") Projects.loadAttachments(pId);
    },
    updateTabActionButtons: (tab) => {
        const addIdeaBtn = UI.els.projectAddIdeaBtn;
        const addTodoBtn = UI.els.projectAddTodoBtn;
        const addAttachmentBtn = UI.els.projectAddAttachmentBtn;

        [addIdeaBtn, addTodoBtn, addAttachmentBtn].forEach((btn) => {
            btn?.classList.add("hidden");
        });

        if (tab === "ideas") addIdeaBtn?.classList.remove("hidden");
        else if (tab === "todos") addTodoBtn?.classList.remove("hidden");
        else if (tab === "attachments") addAttachmentBtn?.classList.remove("hidden");
    },
    loadOverview: async (pId) => {
        const container = UI.els.projectTabOverview;
        if (!container) return;

        // Show loading skeleton FIRST
        container.innerHTML = `
            <div class="skeleton-container space-y-6">
                <div class="skeleton h-32 w-full"></div>
                <div class="skeleton h-48 w-full"></div>
            </div>`;

        // Force browser repaint before fetching data
        await new Promise(resolve => requestAnimationFrame(resolve));

        try {
            const projData = await API.getProject(pId);
            const project = projData.data;
            const sessionsData = await API.getProjectSessions(pId, 5);
            const sessions = sessionsData.data || [];

            let linksHtml = '';
            if (project.links && project.links.length > 0) {
                const displayLinks = project.links.slice(0, 3);
                linksHtml = `
                    <div class="mb-8 animate-fade-in">
                        <div class="flex justify-between items-center mb-4">
                            <h3 class="display-font text-2xl">Quick Access Links</h3>
                            <button onclick="Projects.switchTab('attachments')" class="mono-font text-[9px] uppercase tracking-widest opacity-40 hover:opacity-100 transition-opacity">View All</button>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                            ${displayLinks.map(link => {
                                const meta = Utils.getLinkMetadata(link.url);
                                return `
                                    <a href="${link.url}" target="_blank" class="quick-action-card p-3 flex items-center gap-3 hover:border-[var(--brass)]/50 transition-all">
                                        <span class="material-symbols-outlined text-[var(--brass)] opacity-60">${meta.icon}</span>
                                        <div class="flex-1 min-w-0">
                                            <p class="text-xs font-bold truncate">${Utils.escapeHtml(link.title || link.url)}</p>
                                        </div>
                                    </a>
                                `;
                            }).join("")}
                        </div>
                    </div>
                `;
            }

            if (sessions.length === 0 && !linksHtml) {
                container.innerHTML = '<p class="empty-buffer-msg text-center opacity-30 py-8">No recent activity found for this project</p>';
                return;
            }

            container.innerHTML = `
                ${linksHtml}
                <div class="mb-6 animate-fade-in">
                    <h3 class="display-font text-2xl mb-4">Project Feed</h3>
                    <div class="space-y-4">
                        ${sessions.map(s => {
                            const date = new Date(s.created_at).toLocaleDateString(undefined, {
                                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                            });
                            return `
                                <div onclick="window.Sessions.openDetail('${s.session_id}')" class="quick-action-card p-5 cursor-pointer hover:border-[var(--brass)]/50 transition-all group">
                                    <div class="flex justify-between items-start mb-3">
                                        <div class="mono-font text-[9px] uppercase tracking-widest text-[var(--brass)] opacity-60">Record Log: ${date}</div>
                                        <div class="mono-font text-[8px] uppercase tracking-widest opacity-30">${Utils.countWords(s.text_preview)} words</div>
                                    </div>
                                    <p class="text-sm font-semibold opacity-90 mb-2">${Utils.escapeHtml(s.main_goal || 'Voice Capture Session')}</p>
                                    <p class="text-xs opacity-60 line-clamp-2 italic">${Utils.escapeHtml(s.summary_human || s.text_preview || 'No details captured')}</p>
                                </div>
                            `;
                        }).join("")}
                    </div>
                </div>
            `;
        } catch (e) {
            console.error("Error loading overview:", e);
            container.innerHTML = '<p class="empty-buffer-msg text-center text-red-400/50 py-8">System Error: Unable to retrieve overview feed</p>';
        }
    },
    loadAttachments: async (pId) => {
        // Query element directly since it might not exist at initialization
        const container = document.getElementById("project-links-grid");
        if (!container || !pId) return;

        // Show loading skeleton FIRST
        container.innerHTML = `
            <div class="skeleton-container grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                <div class="skeleton h-64 w-full"></div>
                <div class="skeleton h-64 w-full"></div>
                <div class="skeleton h-64 w-full"></div>
            </div>`;

        // Force browser repaint before fetching data
        await new Promise(resolve => requestAnimationFrame(resolve));

        try {
            const d = await API.getProject(pId);
            const project = d.data;
            const links = project.links || [];

            if (links.length === 0) {
                container.innerHTML = '<div class="col-span-full py-12 text-center opacity-30 mono-font text-xs uppercase tracking-[0.2em]">No links attached to this project</div>';
                return;
            }

            container.innerHTML = links.map((link, idx) => {
                const meta = Utils.getLinkMetadata(link.url);
                return `
                    <div class="quick-action-card overflow-hidden group animate-fade-in">
                        ${meta.thumbnail ? `
                            <div class="h-32 w-full overflow-hidden relative">
                                <img src="${meta.thumbnail}" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                                <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    <span class="material-symbols-outlined text-4xl text-white">play_circle</span>
                                </div>
                            </div>
                        ` : `
                            <div class="h-32 w-full bg-[var(--brass)]/5 flex items-center justify-center">
                                <span class="material-symbols-outlined text-4xl opacity-20">${meta.icon}</span>
                            </div>
                        `}
                        <div class="p-4">
                            <h4 class="font-bold text-sm mb-1 truncate">${Utils.escapeHtml(link.title || link.url)}</h4>
                            <p class="text-[10px] opacity-40 truncate mb-4">${Utils.escapeHtml(link.url)}</p>
                            <div class="flex gap-2">
                                <a href="${link.url}" target="_blank" class="flex-1 mono-font text-[8px] uppercase tracking-widest py-2 border border-[var(--brass)]/20 text-center hover:bg-[var(--brass)]/10 transition-colors">Open</a>
                                <button class="remove-link-btn px-2 border border-red-500/20 text-red-400 hover:bg-red-500/10 transition-colors" data-link-idx="${idx}">
                                    <span class="material-symbols-outlined text-xs">delete</span>
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }).join("");
        } catch (e) {
            console.error("Error loading attachments:", e);
            container.innerHTML = '<div class="col-span-full py-12 text-center text-red-400/50 mono-font text-xs uppercase tracking-[0.2em]">Error loading attachments</div>';
        }
    },
    loadSessions: async (pId) => {
        const container = UI.els.projectTabSessions;
        if (!container) return;

        // Show loading skeleton FIRST
        container.innerHTML = `
            <div class="skeleton-container space-y-3">
                <div class="skeleton h-20 w-full"></div>
                <div class="skeleton h-20 w-full"></div>
                <div class="skeleton h-20 w-full"></div>
                <div class="skeleton h-20 w-full"></div>
            </div>`;

        // Force browser repaint before fetching data
        await new Promise(resolve => requestAnimationFrame(resolve));

        try {
            const d = await API.getProjectSessions(pId, 100);
            const sessions = d.data || [];

            if (sessions.length === 0) {
                container.innerHTML = '<p class="empty-buffer-msg text-center opacity-30 py-12">No sessions log detected for this project</p>';
                return;
            }

            container.innerHTML = `
                <div class="space-y-3 animate-fade-in">
                    ${sessions.map(s => `
                        <div class="todo-item group hover:border-[var(--brass)]/60 transition-colors">
                            <div class="flex justify-between items-start mb-3">
                                <div class="flex-1 cursor-pointer" onclick="window.Sessions.openDetail('${s.session_id}')">
                                    <span class="mono-font text-[10px] uppercase tracking-widest opacity-40">${new Date(s.created_at).toLocaleString()}</span>
                                    <span class="mono-font text-[8px] uppercase tracking-widest opacity-30 ml-3">${Utils.countWords(s.text_preview)} words</span>
                                </div>
                                <div class="flex gap-2">
                                    <button class="session-add-to-project-btn opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:text-[var(--brass)]" title="Add to Project" data-session-id="${s.session_id}" data-session-title="${encodeURIComponent(s.main_goal || 'Voice Log')}">
                                        <span class="material-symbols-outlined text-sm">folder_copy</span>
                                    </button>
                                    <button class="session-delete-btn opacity-0 group-hover:opacity-40 hover:opacity-100 hover:text-red-400 transition-all" title="Delete Session" data-session-id="${s.session_id}">
                                        <span class="material-symbols-outlined text-sm">delete</span>
                                    </button>
                                </div>
                            </div>
                            <div class="flex flex-col gap-1 cursor-pointer" onclick="window.Sessions.openDetail('${s.session_id}')">
                                <p class="text-sm font-bold opacity-90">${Utils.escapeHtml(s.main_goal || 'Voice Log')}</p>
                                <p class="text-xs opacity-50 line-clamp-1 italic">${Utils.escapeHtml(s.summary_human || s.text_preview || 'No details available')}</p>
                            </div>
                        </div>
                    `).join("")}
                </div>
            `;
            
            // Add event listeners for "Add to Project" buttons
            container.querySelectorAll('.session-add-to-project-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const sessionId = e.currentTarget.dataset.sessionId;
                    const sessionTitle = decodeURIComponent(e.currentTarget.dataset.sessionTitle);
                    Sessions.addToProject(sessionId, sessionTitle);
                });
            });
        } catch (e) {
            console.error("Error loading sessions:", e);
            container.innerHTML = '<p class="empty-buffer-msg text-center text-red-400/50 py-12">System Error: Unable to scan session log</p>';
        }
    },
    loadResults: async (pId) => {
        const container = UI.els.projectTabResults;
        if (!container) return;

        // Show loading state
        container.innerHTML = `
            <div class="flex items-center justify-center py-12">
                <span class="material-symbols-outlined text-4xl text-[var(--brass)] animate-spin">progress_activity</span>
            </div>
        `;

        try {
            // Fetch all sessions for this project
            const d = await API.getProjectSessions(pId, 100);
            const sessions = d.data || [];

            if (sessions.length === 0) {
                container.innerHTML = '<p class="empty-buffer-msg text-center opacity-30 py-12">No results yet for this project</p>';
                return;
            }

            // Group sessions by prompt_id
            const byPrompt = {};
            sessions.forEach(s => {
                const promptId = s.prompt_id || 'no_prompt';
                if (!byPrompt[promptId]) byPrompt[promptId] = [];
                byPrompt[promptId].push(s);
            });

            // Get prompt names
            const promptsResp = await API.getPrompts();
            const prompts = promptsResp.data || [];
            const promptNames = {};
            prompts.forEach(p => { promptNames[p.prompt_id] = p.name; });

            // Render grouped results - direct injection like loadSessions
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    ${Object.entries(byPrompt).map(([promptId, results]) => `
                        <div>
                            <div class="flex items-center justify-between mb-4 pb-3 border-b border-[var(--brass)]/10">
                                <h3 class="display-font text-lg font-bold">${promptNames[promptId] || (promptId === 'no_prompt' ? 'No Prompt' : promptId)}</h3>
                                <span class="mono-font text-[8px] uppercase tracking-widest opacity-50 bg-[var(--brass)]/10 px-2 py-1">${results.length} result(s)</span>
                            </div>
                            <div class="space-y-3">
                                ${results.map(r => {
                                    const preview = (r.summary_human || r.structured_data?.main_goal || "No summary").substring(0, 150);
                                    const captureMode = r.capture_mode || "unknown";
                                    const captureModeLabels = {
                                        "session_summary": "Session",
                                        "idea_capture": "Ideas",
                                        "todo_capture": "Todos",
                                        "project_note": "Project"
                                    };
                                    const sessionId = r.id || r.session_id;
                                    return `
                                        <div class="todo-item p-3 hover:border-[var(--brass)]/40 transition-all">
                                            <div class="flex justify-between items-start mb-2">
                                                <div class="flex items-center gap-3">
                                                    <span class="mono-font text-[8px] uppercase tracking-widest opacity-40">${new Date(r.created_at).toLocaleString()}</span>
                                                    <span class="mono-font text-[7px] uppercase tracking-widest opacity-50 bg-[var(--brass)]/10 px-2 py-0.5">${captureModeLabels[captureMode] || captureMode}</span>
                                                </div>
                                                <button class="mono-font text-[8px] uppercase tracking-[0.2em] px-3 py-1.5 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10" onclick="window.Sessions.openDetail('${sessionId}')">
                                                    View
                                                </button>
                                            </div>
                                            <p class="text-sm opacity-80 line-clamp-2">${Utils.escapeHtml(preview)}</p>
                                        </div>
                                    `;
                                }).join("")}
                            </div>
                        </div>
                    `).join("")}
                </div>
            `;
        } catch (e) {
            console.error("Error loading results:", e);
            container.innerHTML = '<p class="empty-buffer-msg text-center text-red-400/50 py-12">Error loading results</p>';
        }
    },
    refreshStats: async (pId) => {
        const d = await API.getProject(pId);
        const p = d.data;
        if (!p || !UI.els.projectDetailStats) return;
        
        const stats = p.stats || { ideas_total: 0, todos_total: 0, todos_completed: 0, sessions_total: 0 };
        UI.els.projectDetailStats.innerHTML = `
            <div class="quick-action-card p-4">
                <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Storage: Ideas</span>
                <div class="display-font text-3xl font-bold">${stats.ideas_total}</div>
            </div>
            <div class="quick-action-card p-4">
                <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Directives: Active</span>
                <div class="display-font text-3xl font-bold">${stats.todos_total - stats.todos_completed}</div>
            </div>
            <div class="quick-action-card p-4">
                <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Directives: Done</span>
                <div class="display-font text-3xl font-bold">${stats.todos_completed}</div>
            </div>
            <div class="quick-action-card p-4">
                <span class="mono-font text-[9px] text-[var(--brass)] uppercase opacity-50">Session Count</span>
                <div class="display-font text-3xl font-bold">${stats.sessions_total}</div>
            </div>
        `;
    },
    deleteProject: async (id) => {
        // Fetch project details first to get the name
        try {
            const projectResp = await API.getProject(id);
            const project = projectResp.data;
            const projectName = project?.name || "this project";

            if (!await UI.openConfirmModal({
                title: "PURGE PROJECT MODULE",
                message: `Permanently delete "${projectName}" and all associated data?`,
                warning: "⚠️ This action cannot be undone"
            })) {
                return;
            }

            const resp = await fetch(`${Config.API_URL}/api/v1/projects/${id}`, { method: "DELETE" });
            const result = await resp.json();

            if (result.status === "success") {
                UI.setStatus("Project purged");
                // Reload projects
                const projectsResp = await API.getProjects();
                CoverFlow.render(projectsResp.data || []);
                // Close selector if open
                UI.closeProjectSelector();
            } else {
                throw new Error(result.message);
            }
        } catch (e) {
            UI.setStatus("Failed to purge project: " + e.message, true);
        }
    },
    addLink: () => {
        const pId = State.get("selectedProjectDetailId") || State.get("selectedProjectId");
        if (pId) {
            Attachments.openAddModal(pId);
        } else {
            UI.setStatus("Please select a project first", true);
        }
    },
    openCreateModal: () => {
        const { els } = UI;
        
        // Clear fields
        if (els.newProjectName) els.newProjectName.value = "";
        if (els.newProjectDescription) els.newProjectDescription.value = "";
        if (els.newProjectColor) els.newProjectColor.value = "#6366f1";
        
        // Reset color picker selection
        const colorOptions = els.newProjectColorPicker?.querySelectorAll(".color-option");
        colorOptions?.forEach((opt, idx) => {
            opt.classList.toggle("selected", idx === 0);
        });
        
        // Generate random reference ID
        const randomId = Math.floor(1000 + Math.random() * 9000);
        if (els.newProjectRefId) {
            els.newProjectRefId.textContent = `PRJ_REF_${randomId}`;
        }
        
        // Close project selector first
        UI.closeProjectSelector();
        
        // Open create modal
        els.createProjectModal?.classList.remove("hidden");
        els.newProjectName?.focus();
    },
    closeCreateModal: () => {
        const { els } = UI;
        els.createProjectModal?.classList.add("hidden");
    },
    createFromModal: async () => {
        const { els } = UI;

        const projectName = els.newProjectName?.value.trim();
        const description = els.newProjectDescription?.value.trim();
        const color = els.newProjectColor?.value || "#6366f1";

        console.log("Creating project with color:", color);

        if (!projectName) {
            UI.setStatus("Project name is required", true);
            return;
        }

        try {
            const resp = await fetch(`${Config.API_URL}/api/v1/projects`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: projectName, description, color })
            });
            const result = await resp.json();

            if (result.status === "success" && result.data) {
                const newProject = result.data;
                UI.setStatus("Project initialized: " + newProject.name);

                // Close modal
                Projects.closeCreateModal();

                // Check if there's pending prompt data to add to this new project
                const pendingPromptData = State.get("pendingPromptDataForNewProject");
                if (pendingPromptData) {
                    // Add prompt results to the new project
                    await addPromptResultsToProject(newProject.id, pendingPromptData);
                    State.set("pendingPromptDataForNewProject", null);
                    State.set("pendingPromptData", null);
                } else {
                    // Just open the project detail view
                    Projects.openDetail(newProject.id);
                }
            } else {
                throw new Error(result.message || "Failed to initialize project");
            }
        } catch (e) {
            UI.setStatus("Failed to initialize project: " + e.message, true);
        }
    }
};
const Transcripts = {
    // Store transcript being added to session
    pendingTranscriptId: null,

    load: async () => {
        try {
            // Load projects for filter dropdown
            const projectsResp = await API.getProjects();
            const projects = projectsResp.data || [];

            if (UI.els.transcriptProjectFilter) {
                UI.els.transcriptProjectFilter.innerHTML = '<option value="">All Projects</option>' +
                    projects.map(p => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`).join("");
            }

            // Load transcripts with optional project filter
            const filterProjectId = UI.els.transcriptProjectFilter?.value || "";
            const url = filterProjectId
                ? `${Config.API_URL}/api/v1/transcripts?project_id=${filterProjectId}`
                : `${Config.API_URL}/api/v1/transcripts`;

            const d = await fetch(url).then(r => r.json());
            const transcripts = d.data || [];
            
            // Log transcript load
            UI.appendSystemLog("DB_READ", `TRANSCRIPT BUFFER LOADED // ${transcripts.length} ENTRIES`);

            UI.els.transcriptsList.innerHTML = transcripts.map((t, index) => {
                const transcriptId = t.id || t._id;
                const transcriptText = t.text || '';
                const wordCount = Utils.countWords(transcriptText);
                const createdDate = new Date(t.created_at).toLocaleDateString();
                const projectName = t.project_name || (t.project_id ? 'Project' : 'Unassigned');
                const hasSession = t.has_session || false;
                
                // Escape text for HTML
                const escapedText = Utils.escapeHtml(transcriptText);
                
                return `
                    <div class="todo-item flex flex-col gap-3" data-transcript-id="${transcriptId}">
                        <!-- Batch selection checkbox (shown only in batch mode) -->
                        <div class="transcript-batch-select hidden absolute top-3 right-3">
                            <input type="checkbox" class="transcript-checkbox mono-font" data-transcript-id="${transcriptId}" title="Select for batch action" />
                        </div>

                        <div class="transcript-content text-sm opacity-80 line-clamp-3 transition-all duration-300" data-transcript-text="${encodeURIComponent(transcriptText)}">${escapedText}</div>

                        <div class="flex items-center gap-3 flex-wrap">
                            <button class="transcript-expand-btn mono-font text-[8px] uppercase tracking-[0.2em] px-2 py-1 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10 transition-all flex items-center gap-1 ${transcriptText.length < 500 ? 'hidden' : ''}" data-transcript-id="${transcriptId}" title="Toggle full content">
                                <span class="material-symbols-outlined text-sm expand-icon">expand_more</span>
                                <span class="expand-text">Show more</span>
                            </button>
                            <span class="mono-font text-[8px] uppercase tracking-widest opacity-30">${wordCount} words</span>
                            <span class="mono-font text-[8px] uppercase tracking-widest opacity-30">${createdDate}</span>
                            ${projectName ? `<span class="mono-font text-[8px] uppercase tracking-widest opacity-30 bg-[var(--brass)]/10 px-2 py-0.5">${Utils.escapeHtml(projectName)}</span>` : ''}
                            ${hasSession ? `<span class="mono-font text-[8px] uppercase tracking-widest opacity-30 bg-green-500/10 text-green-400 px-2 py-0.5">HAS SESSION</span>` : ''}
                        </div>

                        <div class="flex items-center gap-2 mt-2">
                            <button class="transcript-copy-btn mono-font text-[9px] uppercase tracking-[0.2em] px-3 py-2 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10 transition-all flex items-center gap-2" data-transcript-id="${transcriptId}" data-transcript-text="${encodeURIComponent(transcriptText)}" title="Copy transcript">
                                <span class="material-symbols-outlined text-sm">content_copy</span>
                                <span class="copy-btn-text">Copy</span>
                            </button>
                            <button class="transcript-add-session-btn mono-font text-[9px] uppercase tracking-[0.2em] px-3 py-2 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10 transition-all flex items-center gap-2 ${hasSession ? 'opacity-50 cursor-not-allowed' : ''}" data-transcript-id="${transcriptId}" ${hasSession ? 'disabled' : ''} title="Add to session">
                                <span class="material-symbols-outlined text-sm">playlist_add</span>
                                <span class="add-session-btn-text">${hasSession ? 'Session Exists' : 'Add to Session'}</span>
                            </button>
                            <button class="transcript-delete-btn mono-font text-[9px] uppercase tracking-[0.2em] px-3 py-2 border border-red-400/30 text-red-200/60 hover:bg-red-500/10 transition-all flex items-center gap-2 ml-auto" data-transcript-id="${transcriptId}" title="Delete transcript">
                                <span class="material-symbols-outlined text-sm">delete</span>
                                <span>Delete</span>
                            </button>
                        </div>
                    </div>
                `;
            }).join("") || '<p class="empty-buffer-msg">No transcript data</p>';

            // Attach copy button handlers
            document.querySelectorAll(".transcript-copy-btn").forEach(btn => {
                btn.addEventListener("click", (e) => {
                    const copyBtn = e.currentTarget;
                    const text = decodeURIComponent(copyBtn.dataset.transcriptText);
                    const originalText = copyBtn.querySelector(".copy-btn-text").textContent;

                    navigator.clipboard.writeText(text).then(() => {
                        copyBtn.querySelector(".copy-btn-text").textContent = "Copied!";
                        copyBtn.classList.add("bg-[var(--brass)]/20");
                        setTimeout(() => {
                            copyBtn.querySelector(".copy-btn-text").textContent = originalText;
                            copyBtn.classList.remove("bg-[var(--brass)]/20");
                        }, 2000);
                    }).catch(err => {
                        console.error("Failed to copy transcript:", err);
                        UI.setStatus("Failed to copy transcript", true);
                    });
                });
            });

            // Attach expand button handlers
            document.querySelectorAll(".transcript-expand-btn").forEach(btn => {
                btn.addEventListener("click", (e) => {
                    const expandBtn = e.currentTarget;
                    const transcriptItem = expandBtn.closest('.todo-item');
                    const contentEl = transcriptItem.querySelector('.transcript-content');
                    const expandText = expandBtn.querySelector('.expand-text');
                    const expandIcon = expandBtn.querySelector('.expand-icon');
                    
                    if (contentEl.classList.contains('line-clamp-3')) {
                        // Expand
                        contentEl.classList.remove('line-clamp-3');
                        contentEl.classList.add('whitespace-pre-wrap');
                        expandText.textContent = 'Show less';
                        expandIcon.textContent = 'expand_less';
                    } else {
                        // Collapse
                        contentEl.classList.add('line-clamp-3');
                        contentEl.classList.remove('whitespace-pre-wrap');
                        expandText.textContent = 'Show more';
                        expandIcon.textContent = 'expand_more';
                    }
                });
            });

            // Attach "Add to Session" button handlers
            document.querySelectorAll(".transcript-add-session-btn").forEach(btn => {
                btn.addEventListener("click", (e) => {
                    const addSessionBtn = e.currentTarget;
                    const transcriptId = addSessionBtn.dataset.transcriptId;
                    const transcriptItem = addSessionBtn.closest('.todo-item');
                    const contentEl = transcriptItem.querySelector('.transcript-content');
                    const transcriptText = decodeURIComponent(contentEl.dataset.transcriptText);

                    Transcripts.openAddSessionModal(transcriptId, transcriptText);
                });
            });

            // Attach delete button handlers
            document.querySelectorAll(".transcript-delete-btn").forEach(btn => {
                btn.addEventListener("click", (e) => {
                    const deleteBtn = e.currentTarget;
                    const transcriptId = deleteBtn.dataset.transcriptId;
                    Transcripts.delete(transcriptId);
                });
            });

            // Attach batch mode checkbox handlers
            document.querySelectorAll(".transcript-checkbox").forEach(cb => {
                cb.addEventListener("click", (e) => {
                    // Stop event from bubbling to transcript item
                    e.stopPropagation();
                    const checkbox = e.currentTarget;
                    const transcriptId = checkbox.dataset.transcriptId;
                    Transcripts.toggleTranscriptSelection(transcriptId);
                });
            });

            // Attach batch mode toggle button
            document.getElementById('transcript-batch-mode-btn')?.addEventListener('click', () => {
                Transcripts.toggleBatchMode();
            });

            // Attach batch delete button
            document.getElementById('transcript-batch-delete-btn')?.addEventListener('click', () => {
                Transcripts.deleteBatch();
            });

            // Attach batch cancel button
            document.getElementById('transcript-batch-cancel-btn')?.addEventListener('click', () => {
                Transcripts.toggleBatchMode();
            });

            // Attach project filter change handler
            if (UI.els.transcriptProjectFilter) {
                UI.els.transcriptProjectFilter.addEventListener('change', () => {
                    Transcripts.load();
                });
            }

        } catch (e) {
            console.error("Error loading transcripts:", e);
            UI.setStatus("Failed to load transcripts", true);
        }
    },

    openAddSessionModal: (transcriptId, transcriptText) => {
        Transcripts.pendingTranscriptId = transcriptId;
        
        // Set preview text (truncate for preview)
        const previewText = transcriptText.length > 200 ? transcriptText.substring(0, 200) + '...' : transcriptText;
        if (UI.els.transcriptSessionPreview) {
            UI.els.transcriptSessionPreview.textContent = previewText;
        }
        
        // Load projects for selection
        API.getProjects().then(resp => {
            const projects = resp.data || [];
            if (UI.els.transcriptSessionProjectSelect) {
                UI.els.transcriptSessionProjectSelect.innerHTML = '<option value="">No Project (Unassigned Session)</option>' +
                    projects.map(p => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`).join("");
            }
        }).catch(err => {
            console.error("Error loading projects for session modal:", err);
        });
        
        UI.els.transcriptAddSessionModal?.classList.remove("hidden");
        document.body.classList.add("popup-active");
    },

    closeAddSessionModal: () => {
        UI.els.transcriptAddSessionModal?.classList.add("hidden");
        document.body.classList.remove("popup-active");
        Transcripts.pendingTranscriptId = null;
    },

    confirmAddSession: async () => {
        const projectId = UI.els.transcriptSessionProjectSelect?.value || null;
        const transcriptId = Transcripts.pendingTranscriptId;
        
        if (!transcriptId) {
            UI.setStatus("No transcript selected", true);
            return;
        }

        // Show loading state
        const confirmBtn = UI.els.transcriptAddSessionModalConfirm;
        const originalBtnText = confirmBtn?.textContent;
        if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.innerHTML = `<span class="material-symbols-outlined animate-spin text-xs">progress_activity</span> Creating...`;
        }

        try {
            // Call API to create session from transcript
            const response = await fetch(`${Config.API_URL}/api/v1/transcripts/${transcriptId}/assign-to-session`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ project_id: projectId })
            });

            const result = await response.json();
            
            if (result.status === 'success') {
                UI.setStatus("Session created successfully!");
                Transcripts.closeAddSessionModal();
                Transcripts.load(); // Refresh transcript list
            } else {
                throw new Error(result.message || 'Failed to create session');
            }
        } catch (e) {
            console.error("Error creating session:", e);
            UI.setStatus("Failed to create session: " + e.message, true);
        } finally {
            // Restore button state
            if (confirmBtn) {
                confirmBtn.disabled = false;
                confirmBtn.textContent = originalBtnText || 'Create Session';
            }
        }
    },

    // Batch mode state
    batchMode: false,
    selectedTranscriptIds: [],

    toggleBatchMode: () => {
        Transcripts.batchMode = !Transcripts.batchMode;
        const actionBar = document.getElementById('transcript-batch-action-bar');
        const batchModeBtn = document.getElementById('transcript-batch-mode-btn');
        const checkboxes = document.querySelectorAll('.transcript-batch-select');

        if (Transcripts.batchMode) {
            // Enable batch mode
            if (actionBar) actionBar.classList.remove('hidden');
            if (batchModeBtn) {
                batchModeBtn.innerHTML = '<span class="material-symbols-outlined text-sm">checklist</span><span>Cancel Selection</span>';
                batchModeBtn.classList.add('bg-[var(--brass)]/10');
            }
            checkboxes.forEach(el => el.classList.remove('hidden'));
        } else {
            // Disable batch mode
            if (actionBar) actionBar.classList.add('hidden');
            if (batchModeBtn) {
                batchModeBtn.innerHTML = '<span class="material-symbols-outlined text-sm">checklist</span><span>Select Multiple</span>';
                batchModeBtn.classList.remove('bg-[var(--brass)]/10');
            }
            checkboxes.forEach(el => el.classList.add('hidden'));
            // Clear selection
            Transcripts.selectedTranscriptIds = [];
            document.querySelectorAll('.transcript-checkbox').forEach(cb => cb.checked = false);
            Transcripts.updateBatchCount();
        }
    },

    updateBatchCount: () => {
        const countEl = document.getElementById('transcript-batch-count');
        const deleteBtn = document.getElementById('transcript-batch-delete-btn');
        if (countEl) countEl.textContent = Transcripts.selectedTranscriptIds.length;
        if (deleteBtn) deleteBtn.disabled = Transcripts.selectedTranscriptIds.length === 0;
    },

    toggleTranscriptSelection: (transcriptId) => {
        const index = Transcripts.selectedTranscriptIds.indexOf(transcriptId);
        if (index > -1) {
            Transcripts.selectedTranscriptIds.splice(index, 1);
            // Uncheck the checkbox
            const checkbox = document.querySelector(`.transcript-checkbox[data-transcript-id="${transcriptId}"]`);
            if (checkbox) checkbox.checked = false;
        } else {
            Transcripts.selectedTranscriptIds.push(transcriptId);
            // Check the checkbox
            const checkbox = document.querySelector(`.transcript-checkbox[data-transcript-id="${transcriptId}"]`);
            if (checkbox) checkbox.checked = true;
        }
        Transcripts.updateBatchCount();
    },

    delete: async (transcriptId) => {
        if (await UI.openConfirmModal({ title: "DELETE TRANSCRIPT", message: "Permanently delete this transcript?" })) {
            try {
                const resp = await fetch(`${Config.API_URL}/api/v1/transcripts/${transcriptId}`, { method: "DELETE" });
                const result = await resp.json();
                if (result.status === "success") {
                    UI.setStatus("Transcript deleted");
                    Transcripts.load();
                } else {
                    throw new Error(result.message || result.detail);
                }
            } catch (e) {
                UI.setStatus("Delete failed: " + e.message, true);
            }
        }
    },

    deleteBatch: async () => {
        if (Transcripts.selectedTranscriptIds.length === 0) return;

        if (await UI.openConfirmModal({
            title: "DELETE TRANSCRIPTS",
            message: `Permanently delete ${Transcripts.selectedTranscriptIds.length} transcript(s)? This cannot be undone.`
        })) {
            try {
                const resp = await fetch(`${Config.API_URL}/api/v1/transcripts/delete-batch`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ transcript_ids: Transcripts.selectedTranscriptIds })
                });
                const result = await resp.json();
                if (result.status === "success") {
                    UI.setStatus(`Deleted ${result.deleted_count} transcript(s)`);
                    Transcripts.toggleBatchMode(); // Exit batch mode
                    Transcripts.load();
                } else {
                    throw new Error(result.message || result.detail);
                }
            } catch (e) {
                UI.setStatus("Batch delete failed: " + e.message, true);
            }
        }
    }
};
const Prompts = {
    load: async () => {
        const d = await API.getPrompts();
        const prompts = d.data || [];
        
        // Debug logging for custom prompts
        console.log("[Prompts.load] Loaded prompts:", prompts.map(p => ({ 
            prompt_id: p.prompt_id, 
            name: p.name, 
            has_prompt_text: !!p.prompt_text,
            source: p.source || "unknown"
        })));

        // Check if we should hide prompt options (for quick actions like ideas/todos/project)
        const hidePromptOptions = State.get("hidePromptOptions");
        const captureMode = State.get("activeCaptureMode");

        // Hide prompt list for non-prompt actions
        const isQuickAction = captureMode === "idea" || captureMode === "todo" || captureMode === "project_note";

        if (UI.els.promptOptionsContainer) {
            if (hidePromptOptions || isQuickAction) {
                UI.els.promptOptionsContainer.classList.add("hidden");
            } else {
                UI.els.promptOptionsContainer.classList.remove("hidden");
                const selectedIds = State.get("selectedPromptIds") || [];
                UI.els.promptOptionsContainer.innerHTML = prompts.map(p => {
                    const isSelected = selectedIds.includes(p.prompt_id);
                    return `<div class="prompt-select-btn p-4 border border-[var(--brass)]/20 hover:bg-[var(--brass)]/10 text-left todo-item relative transition-all duration-200 ${isSelected ? 'active' : ''}" data-prompt-id="${p.prompt_id}">
                        <button onclick="window.togglePromptSelection('${p.prompt_id}')" class="w-full text-left">
                            <span class="selected-indicator absolute top-3 right-8 text-[var(--brass)] transition-opacity duration-200" style="opacity: ${isSelected ? '1' : '0'}">
                                <span class="material-symbols-outlined text-lg">check_circle</span>
                            </span>
                            <b>${Utils.escapeHtml(p.name)}</b><br><small>${Utils.escapeHtml(p.description || '')}</small>
                        </button>
                        <button onclick="window.deletePromptFromSelection('${p.prompt_id}')" class="absolute top-3 right-3 w-7 h-7 flex items-center justify-center rounded border border-red-400/30 hover:bg-red-500/15 transition-all opacity-50 hover:opacity-100" title="Delete prompt">
                            <span class="material-symbols-outlined text-sm">delete</span>
                        </button>
                    </div>`;
                }).join("");
            }
        }
    }
};
const PromptsSettings = { 
    load: async () => {
        const d = await API.getPrompts();
        const prompts = d.data || [];
        
        // Show/hide empty state
        if (UI.els.promptsGrid && UI.els.promptsEmptyState) {
            if (prompts.length === 0) {
                UI.els.promptsGrid.classList.add("hidden");
                UI.els.promptsEmptyState.classList.remove("hidden");
            } else {
                UI.els.promptsGrid.classList.remove("hidden");
                UI.els.promptsEmptyState.classList.add("hidden");
            }
        }
        
        // Render prompt cards
        if (UI.els.promptsGrid) {
            UI.els.promptsGrid.innerHTML = prompts.map(p => {
                const isDefault = p.is_default || false;
                return `
                    <div class="prompt-card quick-action-card p-6 flex flex-col gap-4" data-prompt-id="${p.prompt_id}">
                        <div class="flex justify-between items-start">
                            <div>
                                <h3 class="display-font text-xl font-bold">${Utils.escapeHtml(p.name)}</h3>
                                <p class="text-sm opacity-60 mt-1">${Utils.escapeHtml(p.description || 'No description')}</p>
                            </div>
                            ${isDefault ? '<span class="mono-font text-[7px] uppercase tracking-widest bg-[var(--brass)]/20 px-2 py-1 opacity-50">DEFAULT</span>' : ''}
                        </div>
                        
                        <div class="flex-1">
                            <p class="text-xs opacity-40 line-clamp-3">${Utils.escapeHtml(p.prompt_text || 'No instruction available')}</p>
                        </div>
                        
                        <div class="flex gap-2 pt-4 border-t border-[var(--brass)]/10">
                            <button class="prompt-test-btn mono-font text-[8px] uppercase tracking-[0.2em] px-3 py-1.5 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10" data-prompt-id="${p.prompt_id}">Test</button>
                            <button class="prompt-results-btn mono-font text-[8px] uppercase tracking-[0.2em] px-3 py-1.5 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10" data-prompt-id="${p.prompt_id}">Results</button>
                            ${!isDefault ? `
                                <button class="prompt-edit-btn mono-font text-[8px] uppercase tracking-[0.2em] px-3 py-1.5 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10" data-prompt-id="${p.prompt_id}">Edit</button>
                                <button class="prompt-delete-btn mono-font text-[8px] uppercase tracking-[0.2em] px-3 py-1.5 border border-red-400/30 text-red-200/60 hover:bg-red-500/10" data-prompt-id="${p.prompt_id}">Delete</button>
                            ` : ''}
                        </div>
                    </div>
                `;
            }).join("");
        }
    },
    openCreate: () => {
        State.set("editingPromptId", null);
        UI.openCustomPromptModal();
    },
    openEdit: async (promptId) => {
        State.set("editingPromptId", promptId);
        const d = await API.getPrompts();
        const prompt = (d.data || []).find(p => p.prompt_id === promptId);
        if (!prompt) return;
        
        UI.openCustomPromptModal(prompt);
    },
    delete: async (promptId) => {
        if (await UI.openConfirmModal({ title: "PURGE PROMPT", message: "Permanently delete this prompt template?" })) {
            try {
                const resp = await fetch(`${Config.API_URL}/api/v1/prompts/${promptId}`, { method: "DELETE" });
                const result = await resp.json();
                if (result.status === "success") {
                    UI.setStatus("Prompt deleted");
                    PromptsSettings.load();
                } else {
                    throw new Error(result.message);
                }
            } catch (e) {
                UI.setStatus("Delete failed: " + e.message, true);
            }
        }
    },
    openTest: async (promptId) => {
        const d = await API.getPrompts();
        const prompt = (d.data || []).find(p => p.prompt_id === promptId);
        if (!prompt) return;
        
        State.set("testingPromptId", promptId);
        
        // Pre-fill with first example input if available
        const examples = prompt.examples_json || [];
        const firstExample = examples[0] || {};
        const exampleInput = firstExample.input || firstExample.text || "Enter your test input here...";
        const exampleOutput = firstExample.output || firstExample.response || "Expected output will appear here...";
        
        if (UI.els.promptTestInput) UI.els.promptTestInput.value = exampleInput;
        if (UI.els.promptTestOutput) UI.els.promptTestOutput.textContent = exampleOutput;
        
        UI.els.promptTestModal?.classList.remove("hidden");
    },
    showResults: async (promptId) => {
        const d = await API.getPrompts();
        const prompt = (d.data || []).find(p => p.prompt_id === promptId);
        if (!prompt) return;

        // Set modal title
        const titleEl = document.getElementById("prompt-results-title");
        const countEl = document.getElementById("prompt-results-count");
        if (titleEl) titleEl.textContent = `${prompt.name} - Results`;

        // Show loading state
        const listEl = document.getElementById("prompt-results-list");
        if (listEl) {
            listEl.innerHTML = `
                <div class="flex items-center justify-center py-12">
                    <span class="material-symbols-outlined text-4xl text-[var(--brass)] animate-spin">progress_activity</span>
                </div>
            `;
        }

        // Fetch results
        try {
            const resp = await fetch(`${Config.API_URL}/api/v1/prompts/${promptId}/results`);
            const result = await resp.json();
            const results = result.data || [];

            if (countEl) countEl.textContent = `${results.length} result(s)`;

            if (results.length === 0) {
                if (listEl) {
                    listEl.innerHTML = `
                        <div class="text-center py-12 opacity-50">
                            <span class="material-symbols-outlined text-5xl mb-4">inbox</span>
                            <p class="mono-font text-sm uppercase tracking-widest">No results yet</p>
                            <p class="text-xs mt-2">Process some transcripts with this prompt to see results here</p>
                        </div>
                    `;
                }
            } else {
                if (listEl) {
                    listEl.innerHTML = results.map(r => {
                        const preview = (r.summary_human || r.structured_data?.main_goal || "No summary available").substring(0, 150);
                        const captureMode = r.capture_mode || "unknown";
                        const captureModeLabels = {
                            "session_summary": "Session",
                            "idea_capture": "Ideas",
                            "todo_capture": "Todos",
                            "project_note": "Project"
                        };
                        return `
                            <div class="todo-item p-4 border border-[var(--brass)]/20 hover:border-[var(--brass)]/40 transition-all">
                                <div class="flex justify-between items-start mb-2">
                                    <div class="flex items-center gap-3">
                                        <span class="mono-font text-[8px] uppercase tracking-widest opacity-40">${new Date(r.created_at).toLocaleString()}</span>
                                        <span class="mono-font text-[7px] uppercase tracking-widest opacity-50 bg-[var(--brass)]/10 px-2 py-0.5">${captureModeLabels[captureMode] || captureMode}</span>
                                    </div>
                                    <button class="mono-font text-[8px] uppercase tracking-[0.2em] px-3 py-1.5 border border-[var(--brass)]/30 hover:bg-[var(--brass)]/10" onclick="window.viewPromptResult('${r.id}')">
                                        View
                                    </button>
                                </div>
                                <p class="text-sm opacity-80 line-clamp-2">${Utils.escapeHtml(preview)}</p>
                            </div>
                        `;
                    }).join("");
                }
            }

            // Store results for viewing
            window._promptResultsCache = results;

            // Show modal
            const modal = document.getElementById("prompt-results-modal");
            if (modal) modal.classList.remove("hidden");
        } catch (e) {
            console.error("Error loading prompt results:", e);
            if (listEl) listEl.innerHTML = `<p class="text-center opacity-50 py-12">Failed to load results</p>`;
        }
    }
};

const Attachments = {
    allAttachments: [],
    
    load: async () => {
        const { els } = UI;

        // Show loading state
        if (els.attachmentsGrid) {
            els.attachmentsGrid.innerHTML = `
                <div class="col-span-full flex items-center justify-center py-20">
                    <div class="flex flex-col items-center gap-4">
                        <span class="material-symbols-outlined text-5xl text-[var(--brass)] animate-spin">progress_activity</span>
                        <span class="mono-font text-xs uppercase tracking-widest opacity-50">Loading attachments...</span>
                    </div>
                </div>
            `;
        }

        try {
            const projectsResp = await API.getProjects();
            const projects = projectsResp.data || [];

            // Populate project filter dropdown
            if (els.attachmentProjectSelect) {
                els.attachmentProjectSelect.innerHTML = '<option value="">No Project (Global Attachment)</option>' +
                    projects.map(p => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`).join("");
            }
            if (els.attachmentProjectFilter) {
                els.attachmentProjectFilter.innerHTML = '<option value="">All Projects</option>' +
                    projects.map(p => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`).join("");
            }

            // Aggregate all attachments from all projects
            const allAttachments = [];

            // Add global attachments from localStorage
            const globalAttachments = JSON.parse(localStorage.getItem("global_attachments") || "[]");
            globalAttachments.forEach(att => {
                allAttachments.push({
                    ...att,
                    isGlobal: true,
                    projectId: null,
                    projectName: null
                });
            });

            // Add project-specific links
            projects.forEach(project => {
                const links = project.links || [];
                links.forEach((link, idx) => {
                    allAttachments.push({
                        id: `project_${project.id}_link_${idx}`,
                        projectId: project.id,
                        projectName: project.name,
                        url: link.url,
                        title: link.title || link.url,
                        type: Attachments.detectType(link.url),
                        notes: link.notes || "",
                        addedAt: link.added_at || new Date().toISOString(),
                        isGlobal: false
                    });
                });
            });

            // Sort by date (newest first)
            allAttachments.sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt));

            Attachments.allAttachments = allAttachments;
            Attachments.render(allAttachments);

        } catch (e) {
            console.error("Error loading attachments:", e);
            UI.setStatus("Failed to load attachments", true);
        }
    },
    
    detectType: (url) => {
        try {
            const urlStr = url.toLowerCase();
            if (urlStr.includes('youtube.com') || urlStr.includes('youtu.be') || urlStr.includes('vimeo.com') || urlStr.includes('tiktok.com')) {
                return 'video';
            } else if (urlStr.includes('.pdf') || urlStr.includes('.doc') || urlStr.includes('.docx')) {
                return 'document';
            } else if (urlStr.includes('medium.com') || urlStr.includes('substack') || urlStr.includes('blog') || urlStr.includes('article')) {
                return 'article';
            }
            return 'other';
        } catch {
            return 'other';
        }
    },
    
    getIcon: (type) => {
        const icons = {
            video: 'play_circle',
            article: 'newspaper',
            document: 'description',
            other: 'attachment'
        };
        return icons[type] || 'attachment';
    },
    
    getThumbnail: (url, type) => {
        if (type === 'video') {
            // YouTube thumbnail
            const youtubeMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]+)/);
            if (youtubeMatch) {
                return `https://img.youtube.com/vi/${youtubeMatch[1]}/mqdefault.jpg`;
            }
        }
        return null;
    },
    
    render: (attachments) => {
        const { els } = UI;
        if (!els.attachmentsGrid) return;
        
        // Filter attachments
        const projectFilter = els.attachmentProjectFilter?.value || "";
        const typeFilter = els.attachmentTypeFilter?.value || "";
        
        let filtered = attachments;
        if (projectFilter) {
            filtered = attachments.filter(a => String(a.projectId) === projectFilter);
        }
        if (typeFilter) {
            filtered = attachments.filter(a => a.type === typeFilter);
        }
        
        // Show/hide empty state
        if (els.attachmentsEmptyState) {
            if (filtered.length === 0) {
                els.attachmentsGrid.classList.add("hidden");
                els.attachmentsEmptyState.classList.remove("hidden");
            } else {
                els.attachmentsGrid.classList.remove("hidden");
                els.attachmentsEmptyState.classList.add("hidden");
            }
        }
        
        // Render collage grid
        els.attachmentsGrid.innerHTML = filtered.map(att => {
            const thumbnail = Attachments.getThumbnail(att.url, att.type);
            const icon = Attachments.getIcon(att.type);
            
            return `
                <div class="attachment-card quick-action-card flex flex-col overflow-hidden group" data-attachment-id="${att.id}">
                    ${thumbnail ? `
                        <div class="h-40 w-full overflow-hidden relative">
                            <img src="${thumbnail}" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" loading="lazy" />
                            <div class="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <span class="material-symbols-outlined text-4xl text-white">play_circle</span>
                            </div>
                        </div>
                    ` : `
                        <div class="h-40 w-full bg-[var(--brass)]/5 flex items-center justify-center">
                            <span class="material-symbols-outlined text-5xl opacity-20">${icon}</span>
                        </div>
                    `}
                    <div class="p-4 flex-1 flex flex-col">
                        <div class="flex items-start justify-between gap-2 mb-2">
                            <span class="mono-font text-[7px] uppercase tracking-widest bg-[var(--brass)]/10 px-2 py-0.5 opacity-60">${att.type}</span>
                            ${!att.isGlobal ? `
                                <span class="mono-font text-[7px] uppercase tracking-widest opacity-40 truncate max-w-[120px]">${Utils.escapeHtml(att.projectName)}</span>
                            ` : ''}
                        </div>
                        <h4 class="font-bold text-sm mb-1 truncate" title="${Utils.escapeHtml(att.title)}">${Utils.escapeHtml(att.title)}</h4>
                        <p class="text-[10px] opacity-40 truncate mb-2" title="${Utils.escapeHtml(att.url)}">${Utils.escapeHtml(att.url)}</p>
                        ${att.notes ? `<p class="text-xs opacity-60 line-clamp-2 mb-3">${Utils.escapeHtml(att.notes)}</p>` : ''}
                        <div class="mt-auto flex gap-2">
                            <a href="${att.url}" target="_blank" class="flex-1 mono-font text-[8px] uppercase tracking-widest py-2 border border-[var(--brass)]/20 text-center hover:bg-[var(--brass)]/10 transition-colors flex items-center justify-center gap-1">
                                <span class="material-symbols-outlined text-xs">open_in_new</span> Open
                            </a>
                            <button class="attachment-delete-btn px-2 border border-red-500/20 text-red-400 hover:bg-red-500/10 transition-colors" data-attachment-id="${att.id}" title="Remove">
                                <span class="material-symbols-outlined text-xs">delete</span>
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join("");
    },
    
    openAddModal: async (projectId = null) => {
        const { els } = UI;

        // Clear fields
        if (els.attachmentUrl) els.attachmentUrl.value = "";
        if (els.attachmentTitle) els.attachmentTitle.value = "";
        if (els.attachmentType) els.attachmentType.value = "other";
        if (els.attachmentNotes) els.attachmentNotes.value = "";

        // Show loading state on project select
        const projectSelect = els.attachmentProjectSelect;
        if (projectSelect) {
            projectSelect.innerHTML = `<option value="">Loading projects...</option>`;
            projectSelect.disabled = true;
        }

        // Always load fresh projects list
        try {
            const projectsResp = await API.getProjects();
            const projects = projectsResp.data || [];
            els.attachmentProjectSelect.innerHTML = '<option value="">No Project (Global Attachment)</option>' +
                projects.map(p => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`).join("");
        } catch (e) {
            console.error("Error loading projects for attachment modal:", e);
        } finally {
            if (projectSelect) {
                projectSelect.disabled = false;
            }
        }

        // Pre-select project if provided
        if (projectId) {
            els.attachmentProjectSelect.value = String(projectId);
        } else {
            els.attachmentProjectSelect.value = "";
        }

        els.attachmentModal?.classList.remove("hidden");
    },
    
    closeAddModal: () => {
        UI.els.attachmentModal?.classList.add("hidden");
    },
    
    add: async () => {
        const { els } = UI;

        const url = els.attachmentUrl?.value.trim();
        const title = els.attachmentTitle?.value.trim();
        const type = els.attachmentType?.value || "other";
        const projectId = els.attachmentProjectSelect?.value;
        const notes = els.attachmentNotes?.value.trim();

        if (!url || !Utils.isValidUrl(url)) {
            UI.setStatus("Please enter a valid URL", true);
            return;
        }

        // Show loading state on confirm button
        const confirmBtn = els.attachmentModalConfirm;
        const originalBtnContent = confirmBtn?.innerHTML;
        if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.innerHTML = `<span class="material-symbols-outlined animate-spin">progress_activity</span> Adding...`;
            confirmBtn.classList.add("opacity-50", "cursor-not-allowed");
        }

        try {
            const attachmentData = {
                url: url,
                title: title || url,
                type: type,
                notes: notes,
                added_at: new Date().toISOString()
            };

            if (projectId && projectId !== "") {
                // Add to specific project
                const projectResp = await API.getProject(projectId);
                const project = projectResp.data;
                const links = project.links || [];
                links.push(attachmentData);

                await API.updateProject(projectId, { links });
                UI.setStatus("Attachment added to project");
                
                // Refresh project detail view if open
                const currentProjectId = State.get("selectedProjectDetailId");
                if (currentProjectId === projectId) {
                    await Projects.loadAttachments(currentProjectId);
                }
            } else {
                // For global attachments, we need a special storage
                // For now, we'll create a special "Attachments" project or use localStorage
                // Let's use a global attachments approach with localStorage as fallback
                const globalAttachments = JSON.parse(localStorage.getItem("global_attachments") || "[]");
                globalAttachments.push({
                    ...attachmentData,
                    isGlobal: true,
                    id: `global_${Date.now()}`
                });
                localStorage.setItem("global_attachments", JSON.stringify(globalAttachments));
                UI.setStatus("Global attachment added");
            }

            Attachments.closeAddModal();
            Attachments.load();

        } catch (e) {
            console.error("Error adding attachment:", e);
            UI.setStatus("Failed to add attachment", true);
        } finally {
            // Restore button state
            if (confirmBtn) {
                confirmBtn.disabled = false;
                confirmBtn.innerHTML = originalBtnContent || `Confirm`;
                confirmBtn.classList.remove("opacity-50", "cursor-not-allowed");
            }
        }
    },

    delete: async (attachmentId) => {
        if (!await UI.openConfirmModal({ title: "REMOVE ATTACHMENT", message: "Remove this attachment from the collage?" })) {
            return;
        }

        // Find the attachment card and show loading state
        const card = document.querySelector(`[data-attachment-id="${attachmentId}"]`);
        if (card) {
            card.style.opacity = "0.5";
            card.style.pointerEvents = "none";
            const deleteBtn = card.querySelector(".attachment-delete-btn");
            if (deleteBtn) {
                deleteBtn.innerHTML = `<span class="material-symbols-outlined animate-spin">progress_activity</span>`;
            }
        }

        try {
            // Parse attachment ID to determine type
            if (attachmentId.startsWith("project_")) {
                const parts = attachmentId.replace("project_", "").split("_link_");
                const projectId = parts[0];
                const linkIdx = parseInt(parts[1]);

                const projectResp = await API.getProject(projectId);
                const project = projectResp.data;
                const links = project.links || [];

                if (linkIdx >= 0 && linkIdx < links.length) {
                    links.splice(linkIdx, 1);
                    await API.updateProject(projectId, { links });
                    UI.setStatus("Attachment removed");
                    
                    // Refresh project detail view if open
                    const currentProjectId = State.get("selectedProjectDetailId");
                    if (currentProjectId === projectId) {
                        await Projects.loadAttachments(currentProjectId);
                    }
                }
            } else if (attachmentId.startsWith("global_")) {
                const globalAttachments = JSON.parse(localStorage.getItem("global_attachments") || "[]");
                const filtered = globalAttachments.filter(a => a.id !== attachmentId);
                localStorage.setItem("global_attachments", JSON.stringify(filtered));
                UI.setStatus("Global attachment removed");
            }

            Attachments.load();

        } catch (e) {
            console.error("Error deleting attachment:", e);
            UI.setStatus("Failed to remove attachment", true);
        }
    }
};

const Sessions = {
    openDetail: async (id) => {
        try {
            const resp = await fetch(`${Config.API_URL}/api/v1/sessions/${id}`);
            const result = await resp.json();
            const data = result.data || {};
            const session = data.session || {};
            const transcript = data.transcript || {};

            // Store the current view and project detail ID for back navigation
            const isProjectDetail = !UI.els.projectDetailView?.classList.contains("hidden");
            State.set("lastSessionBackView", isProjectDetail ? "project-detail" : "transcripts");
            State.set("lastSessionProjectDetailId", isProjectDetail ? State.get("selectedProjectDetailId") : null);
            State.set("pendingSessionIdForAssign", id);
            State.set("currentSessionId", id);

            UI.els.sessionDetailDate.textContent = new Date(session.created_at || Date.now()).toLocaleString();
            
            // Show main goal if available, otherwise just summary
            const summaryHtml = `
                <div class="mb-2 font-bold text-xl text-[var(--brass)]">${Utils.escapeHtml(session.main_goal || "Session Summary")}</div>
                <div class="opacity-80">${Utils.escapeHtml(session.summary_human || "No summary available")}</div>
            `;
            UI.els.sessionDetailSummary.innerHTML = summaryHtml;

            UI.els.sessionDetailKeypoints.innerHTML = (session.key_points || []).map(kp => `
                <div class="flex items-start gap-2 text-sm opacity-80">
                    <span class="material-symbols-outlined text-sm opacity-40 mt-0.5">check_small</span>
                    <span>${Utils.escapeHtml(kp)}</span>
                </div>
            `).join("") || '<span class="opacity-40">No key points</span>';

            UI.els.sessionDetailTodos.innerHTML = (session.generated_todos || []).map(todo => `
                <div class="todo-item flex justify-between items-center group">
                    <span class="flex-1">${Utils.escapeHtml(todo)}</span>
                    <button onclick="window.addTodoFromSession('${Utils.escapeHtml(todo).replace(/'/g, "\\'")}', '${session.project_id}')" class="opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:text-[var(--brass)]" title="Add to Project Todos">
                        <span class="material-symbols-outlined text-sm">add_circle</span>
                    </button>
                </div>
            `).join("") || '<span class="opacity-40">No todos generated</span>';

            UI.els.sessionDetailIdeas.innerHTML = (session.extracted_ideas || []).map(idea => `
                <div class="idea-item flex justify-between items-center group">
                    <span class="flex-1">${Utils.escapeHtml(idea)}</span>
                    <button onclick="window.addIdeaFromSession('${Utils.escapeHtml(idea).replace(/'/g, "\\'")}', '${session.project_id}')" class="opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:text-[var(--brass)]" title="Add to Project Ideas">
                        <span class="material-symbols-outlined text-sm">add_circle</span>
                    </button>
                </div>
            `).join("") || '<span class="opacity-40">No ideas extracted</span>';

            UI.els.sessionDetailTranscript.textContent = transcript.text || "No transcript available";
            if (UI.els.sessionDetailWordCount) {
                UI.els.sessionDetailWordCount.textContent = Utils.countWords(transcript.text);
            }

            UI.switchView("session-detail");
        } catch (e) {
            console.error("Error loading session:", e);
            UI.setStatus("Unable to load session", true);
        }
    },
    reprocess: async (id) => {
        try {
            // Fetch the session transcript
            const resp = await fetch(`${Config.API_URL}/api/v1/sessions/${id}`);
            const result = await resp.json();
            const data = result.data || {};
            const transcript = data.transcript || {};
            
            if (!transcript.text) {
                UI.setStatus("No transcript available for reprocessing", true);
                return;
            }
            
            // Store the transcript for processing
            State.set("pendingManualText", transcript.text);
            State.set("reprocessingSessionId", id);
            
            // Show the prompt modal (same as after recording)
            UI.showPromptModal({ title: "RE-PROCESS SESSION" });
            Prompts.load();
        } catch (e) {
            console.error("Error preparing reprocess:", e);
            UI.setStatus("Unable to prepare reprocess", true);
        }
    },
    processReprocess: async (sessionId, promptId) => {
        try {
            UI.showProcessingStages();
            
            // Update processing stages for reprocess
            UI.updateProcessingStage("analyzing", "active", "Re-processing with AI...");

            const text = State.get("pendingManualText");
            const resp = await fetch(`${Config.API_URL}/api/v1/sessions/${sessionId}/reprocess`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    prompt_id: promptId,
                    text,
                    llm_provider: State.get("llmProvider") || "openrouter"
                })
            });

            const result = await resp.json();

            if (result.status === "success") {
                UI.setStatus("Session reprocessed successfully");
                State.set("reprocessingSessionId", null);
                State.set("pendingManualText", null);

                // Mark all stages complete
                ["transcribing", "analyzing", "structuring", "complete"].forEach(stage => {
                    UI.updateProcessingStage(stage, "complete", "Complete");
                });
                UI.hideProcessingStages();

                // Reload the session detail to show updated results
                await Sessions.openDetail(sessionId);
            } else {
                throw new Error(result.message || "Reprocess failed");
            }
        } catch (e) {
            console.error("Error reprocessing session:", e);
            UI.setStatus("Reprocess failed: " + e.message, true);
            State.set("reprocessingSessionId", null);
            UI.hideProcessingStages();
        }
    },
    addToProject: async (sessionId, sessionTitle) => {
        // Show project selector
        const projects = await API.getProjects();
        const projectList = projects.data || [];
        
        if (projectList.length === 0) {
            UI.setStatus("No projects available. Create a project first.", true);
            return;
        }
        
        // Build project selection HTML
        const projectOptions = projectList.map(p => 
            `<button class="project-select-option p-3 border border-[var(--brass)]/20 hover:bg-[var(--brass)]/10 text-left todo-item" data-project-id="${p.id || p._id}">
                <div class="font-bold">${Utils.escapeHtml(p.name)}</div>
                <div class="text-xs opacity-60">${Utils.escapeHtml(p.description || 'No description')}</div>
            </button>`
        ).join("");
        
        const html = `
            <div class="text-sm opacity-60 mb-4">Select a project to assign this session:</div>
            <div class="max-h-64 overflow-y-auto space-y-2 mb-4">${projectOptions}</div>
        `;
        
        UI.openInputModal({
            title: "ASSIGN SESSION TO PROJECT",
            subtitle: `"${sessionTitle.substring(0, 50)}${sessionTitle.length > 50 ? '...' : ''}"`,
            customContent: html,
            confirmText: "Cancel",
            hideConfirm: true
        });
        
        // Handle project selection
        setTimeout(() => {
            document.querySelectorAll('.project-select-option').forEach(async (option) => {
                option.addEventListener('click', async () => {
                    const projectId = option.dataset.projectId;
                    try {
                        // Call API to update session project using PATCH endpoint
                        const resp = await fetch(`${Config.API_URL}/api/v1/sessions/${sessionId}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ project_id: projectId })
                        });
                        
                        const result = await resp.json();
                        
                        if (result.status === "success") {
                            UI.setStatus("Session assigned to project", false);
                            UI.closeInputModal();
                            // Refresh project sessions
                            const pId = State.get("selectedProjectDetailId");
                            if (pId) Projects.loadSessions(pId);
                        } else {
                            throw new Error(result.message || "Failed to assign session");
                        }
                    } catch (e) {
                        UI.setStatus("Failed to assign session: " + e.message, true);
                    }
                });
            });
        }, 100);
    },
    deleteSession: async (sessionId) => {
        try {
            // Show confirmation modal
            const confirmed = await UI.openConfirmModal({
                title: "DELETE SESSION LOG",
                message: "Permanently delete this session and its transcript?",
                warning: "⚠️ This action cannot be undone"
            });

            if (!confirmed) return;

            // Call delete API
            const resp = await fetch(`${Config.API_URL}/api/v1/sessions/${sessionId}`, {
                method: "DELETE"
            });

            const result = await resp.json();

            if (result.status === "success") {
                UI.setStatus("Session deleted");
                // Reload the project detail view to refresh session list
                let projectDetailId = State.get("selectedProjectDetailId");
                
                // Fallback to selectedProjectId if selectedProjectDetailId is not set
                if (!projectDetailId) {
                    projectDetailId = State.get("selectedProjectId");
                }
                
                if (projectDetailId) {
                    Projects.openDetail(projectDetailId);
                } else {
                    UI.setStatus("Project context lost - returning to projects list", true);
                    UI.switchView("projects");
                }
            } else {
                throw new Error(result.message || "Delete failed");
            }
        } catch (e) {
            console.error("Error deleting session:", e);
            UI.setStatus("Failed to delete session: " + e.message, true);
        }
    }
};

// Global function to view prompt result from results modal
window.viewPromptResult = async (sessionId) => {
    await Sessions.openDetail(sessionId);
    // Close the results modal
    document.getElementById("prompt-results-modal")?.classList.add("hidden");
};

// ============================================
// INITIALIZATION
// ============================================
window.Todos = Todos;
window.Projects = Projects;
window.Sessions = Sessions;

window.addIdeaFromSession = async (content, projectId) => {
    try {
        const resp = await fetch(`${Config.API_URL}/api/v1/ideas`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content, project_id: projectId })
        });
        const result = await resp.json();
        if (result.status === "success") {
            UI.setStatus("Idea saved to project");
        }
    } catch (e) {
        UI.setStatus("Failed to save idea", true);
    }
};

window.addTodoFromSession = async (content, projectId) => {
    try {
        const resp = await fetch(`${Config.API_URL}/api/v1/todos`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content, project_id: projectId })
        });
        const result = await resp.json();
        if (result.status === "success") {
            UI.setStatus("Todo saved to project");
        }
    } catch (e) {
        UI.setStatus("Failed to save todo", true);
    }
};

function initializeApp() {
    // Boot sequence log entries
    UI.appendSystemLog("SYS_INIT", "BOOT SEQUENCE STARTED");
    UI.appendSystemLog("SYS_INIT", "YAP-A-TrON v1.0 // UNIT 099-YAP");
    
    ProcessManagerUI.init();
    const { els } = UI;
    
    // Log UI elements bound
    UI.appendSystemLog("SYS_INIT", "UI ELEMENTS BOUND [OK]");
    
    els.viewSelector?.addEventListener("change", e => UI.switchView(e.target.value));
    els.homeNavigator?.addEventListener("click", () => UI.switchView("record"));
    
    // Header hide/show buttons
    els.headerHideBtn?.addEventListener("click", () => {
        els.mainHeader?.classList.add("header-hidden");
        els.headerShowBtn?.classList.add("header-shown");
    });
    
    els.headerShowBtn?.addEventListener("click", () => {
        els.mainHeader?.classList.remove("header-hidden");
        els.headerShowBtn?.classList.remove("header-shown");
    });
    
    els.recordBtn?.addEventListener("click", () => {
        const isRecording = AudioModule.getIsRecording();
        const isPaused = AudioModule.getIsPaused();
        
        if (isRecording && isPaused) {
            // Resume recording
            AudioModule.resumeRecording();
        } else if (isRecording) {
            // Stop recording
            AudioModule.stopRecording();
        } else {
            // Start recording
            AudioModule.startRecording();
        }
    });
    
    // Pause/Resume button handler
    if (UI.els.pauseResumeBtn) {
        UI.els.pauseResumeBtn.addEventListener("click", () => {
            const isRecording = AudioModule.getIsRecording();
            const isPaused = AudioModule.getIsPaused();
            
            if (isRecording && !isPaused) {
                // Pause recording - show terminal when paused
                AudioModule.pauseRecording();
                if (els.logPanelToggle && els.systemLogPanel) {
                    updateTerminalState(true);
                }
            } else if (isRecording && isPaused) {
                // Resume recording - hide terminal when resumed
                AudioModule.resumeRecording();
                if (els.logPanelToggle && els.systemLogPanel) {
                    updateTerminalState(false);
                }
            }
        });
    }
    els.magneticStorageUnit?.addEventListener("click", UI.openProjectSelector);
    document.getElementById("coverflow-prev")?.addEventListener("click", e => { e.stopPropagation(); CoverFlow.prev(); });
    document.getElementById("coverflow-next")?.addEventListener("click", e => { e.stopPropagation(); CoverFlow.next(); });

    // Process Confirmation Modal event handlers
    document.getElementById("process-confirmation-back-btn")?.addEventListener("click", () => {
        window.hideProcessConfirmationModal();
        if (State.get("inputMode") === "manual") {
            UI.setStatus("Text preserved. You can edit or process it.", false);
        } else {
            UI.setStatus("Recording preserved. Click record button to process again.", false);
        }
    });

    document.getElementById("process-confirmation-yes-btn")?.addEventListener("click", () => {
        window.hideProcessConfirmationModal();
        // User wants to process with AI - show prompt modal
        const title = State.get("inputMode") === "manual" ? "TEXT CAPTURED" : "SIGNAL CAPTURED";
        UI.showPromptModal({ title });
        Prompts.load();
    });

    document.getElementById("process-confirmation-no-btn")?.addEventListener("click", () => {
        window.hideProcessConfirmationModal();
        // User doesn't want AI processing - save as raw transcript
        const pendingText = State.get("pendingManualText");
        const selectedProjectId = State.get("selectedProjectId");
        const chunks = State.getAudioChunks();

        if (chunks && chunks.length > 0) {
            // Save raw transcript directly
            window.saveRawTranscriptDirectly(selectedProjectId);
        } else if (pendingText && pendingText.trim()) {
            // Save manual text transcript directly
            const textProjectId = State.get("selectedProjectDetailId") || State.get("selectedProjectId");
            window.saveRawTextDirectly(textProjectId);
        } else {
            UI.setStatus("No recording available", true);
        }
    });

    document.getElementById("prompt-modal-back-btn")?.addEventListener("click", () => {
        const chunks = State.getAudioChunks();
        const hasManualText =
            State.get("inputMode") === "manual" &&
            typeof State.get("pendingManualText") === "string" &&
            State.get("pendingManualText").trim().length > 0;
        if ((State.get("inputMode") === "voice" && chunks && chunks.length > 0) || hasManualText) {
            UI.hidePromptModal();
            window.showProcessConfirmationModal();
            UI.setStatus(hasManualText ? "Choose how to handle this text." : "Choose how to handle this recording.");
            return;
        }
        UI.setStatus("No input available to re-open AI decision.", true);
    });

    // Overlay click - ALWAYS save before closing to prevent data loss
    document.getElementById("process-confirmation-modal-overlay")?.addEventListener("click", () => {
        const chunks = State.getAudioChunks();
        if (chunks && chunks.length > 0) {
            // Auto-save transcript to prevent data loss
            const selectedProjectId = State.get("selectedProjectId");
            window.saveRawTranscriptDirectly(selectedProjectId);
        }
        window.hideProcessConfirmationModal();
    });

    // ESC key - ALWAYS save before closing to prevent data loss
    document.addEventListener("keydown", (e) => {
        const modal = document.getElementById("process-confirmation-modal");
        if (e.key === "Escape" && modal && !modal.classList.contains("hidden")) {
            const chunks = State.getAudioChunks();
            if (chunks && chunks.length > 0) {
                // Auto-save transcript to prevent data loss
                const selectedProjectId = State.get("selectedProjectId");
                window.saveRawTranscriptDirectly(selectedProjectId);
            }
            window.hideProcessConfirmationModal();
        }
    });

    // CRITICAL: Prevent data loss on page unload - auto-save any unsaved recordings
    window.addEventListener("beforeunload", (e) => {
        const chunks = State.getAudioChunks();
        if (chunks && chunks.length > 0) {
            // Try to save synchronously (best effort)
            const selectedProjectId = State.get("selectedProjectId");
            const formData = new FormData();
            formData.append("file", new Blob(chunks, { type: "audio/wav" }), "rec.wav");
            formData.append("project_id", selectedProjectId || "");
            formData.append("capture_mode", State.get("activeCaptureMode") || "session_summary");
            formData.append("skip_ai_processing", "true");
            
            // Fire-and-forget save attempt
            navigator.sendBeacon(`${Config.API_URL}/api/v1/process`, formData);
            
            // Show warning to user
            e.preventDefault();
            e.returnValue = "You have an unsaved recording. It will be saved automatically.";
            return e.returnValue;
        }
    });

    // CRITICAL: Also save when navigating away within the app
    window.addEventListener("popstate", () => {
        const chunks = State.getAudioChunks();
        if (chunks && chunks.length > 0) {
            const selectedProjectId = State.get("selectedProjectId");
            window.saveRawTranscriptDirectly(selectedProjectId);
        }
    });

    document.getElementById("create-project-btn")?.addEventListener("click", Projects.openCreateModal);
    els.toggleVoiceMode?.addEventListener("click", () => UI.switchInputMode("voice"));
    els.toggleManualMode?.addEventListener("click", () => UI.switchInputMode("manual"));
    
    // Manual text input - enable/disable confirm button
    els.manualTextInput?.addEventListener("input", () => {
        const text = els.manualTextInput.value.trim();
        const hasText = text.length > 0;
        
        // Update live word count
        if (els.manualWordCount) {
            els.manualWordCount.textContent = Utils.countWords(text);
        }

        if (els.manualConfirmBtn) {
            els.manualConfirmBtn.disabled = !hasText;
            els.manualConfirmBtn.classList.toggle("opacity-40", !hasText);
            els.manualConfirmBtn.classList.toggle("opacity-100", hasText);
            els.manualConfirmBtn.classList.toggle("cursor-not-allowed", !hasText);
            els.manualConfirmBtn.classList.toggle("cursor-pointer", hasText);
        }
    });
    
    els.manualClearBtn?.addEventListener("click", () => { 
        els.manualTextInput.value = ""; 
        if (els.manualWordCount) els.manualWordCount.textContent = "0";
        UI.setStatus("Cleared");
        if (els.manualConfirmBtn) {
            els.manualConfirmBtn.disabled = true;
            els.manualConfirmBtn.classList.add("opacity-40", "cursor-not-allowed");
            els.manualConfirmBtn.classList.remove("opacity-100", "cursor-pointer");
        }
    });

    // Manual confirm button - opens process confirmation modal
    els.manualConfirmBtn?.addEventListener("click", () => {
        const text = els.manualTextInput.value.trim();
        if (!text) {
            UI.setStatus("Please enter text to process", true);
            return;
        }

        // Set destination to currently selected project
        const selectedProjectId = State.get("selectedProjectDetailId") || State.get("selectedProjectId");
        State.set("promptDestinationProjectId", selectedProjectId);
        State.set("promptDestinationMode", selectedProjectId ? "existing_project" : "no_project_auto");

        State.set("pendingManualText", text);
        window.showProcessConfirmationModal();
        // Hide prompt options for manual input (only quick actions shown) once prompt modal opens
        State.set("hidePromptOptions", true);
    });

    // Font Size Controls for Manual Input Terminal (+/- buttons)
    const fontSizeIncreaseBtn = document.getElementById("font-size-increase-btn");
    const fontSizeDecreaseBtn = document.getElementById("font-size-decrease-btn");
    const manualTextInput = document.getElementById("manual-text-input");
    const fontSizeLevels = [
        "14px",  // Level 1 - smallest
        "16px",  // Level 2
        "20px",  // Level 3 - default (text-xl)
        "24px",  // Level 4
        "28px"   // Level 5 - largest
    ];

    function updateFontSize(level) {
        // Clamp level between 1 and 5
        const clampedLevel = Math.max(1, Math.min(5, level));
        State.set("manualTextFontSize", clampedLevel);
        localStorage.setItem("manualTextFontSize", clampedLevel);

        // Update textarea font size
        if (manualTextInput) {
            manualTextInput.style.fontSize = fontSizeLevels[clampedLevel - 1];
        }
    }

    // Initialize font size on page load
    updateFontSize(State.get("manualTextFontSize"));

    // Increase font size button
    fontSizeIncreaseBtn?.addEventListener("click", () => {
        const currentLevel = State.get("manualTextFontSize");
        updateFontSize(currentLevel + 1);
    });

    // Decrease font size button
    fontSizeDecreaseBtn?.addEventListener("click", () => {
        const currentLevel = State.get("manualTextFontSize");
        updateFontSize(currentLevel - 1);
    });

    // Copy button for manual input
    const manualCopyBtn = document.getElementById("manual-copy-btn");
    manualCopyBtn?.addEventListener("click", async () => {
        const text = manualTextInput?.value;
        if (text && text.trim()) {
            try {
                await navigator.clipboard.writeText(text);
                UI.setStatus("Text copied to clipboard", false);
            } catch (err) {
                UI.setStatus("Failed to copy text", true);
            }
        }
    });

    // Multi-select prompt functions
    window.togglePromptSelection = (id) => {
        const selectedIds = State.get("selectedPromptIds") || [];
        const index = selectedIds.indexOf(id);
        if (index > -1) {
            selectedIds.splice(index, 1);
        } else {
            selectedIds.push(id);
        }
        State.set("selectedPromptIds", selectedIds);

        // Update UI to reflect selection state
        const btn = document.querySelector(`.prompt-select-btn[data-prompt-id="${id}"]`);
        if (btn) {
            btn.classList.toggle("active", selectedIds.includes(id));
            const indicator = btn.querySelector(".selected-indicator");
            if (indicator) {
                indicator.style.opacity = selectedIds.includes(id) ? "1" : "0";
            }
        }

        // Update counter badge
        window.updatePromptCounter();
    };

    window.deletePromptFromSelection = async (promptId) => {
        if (await UI.openConfirmModal({ title: "DELETE PROMPT", message: "Permanently delete this prompt template?" })) {
            try {
                const resp = await fetch(`${Config.API_URL}/api/v1/prompts/${promptId}`, { method: "DELETE" });
                const result = await resp.json();
                if (result.status === "success") {
                    UI.setStatus("Prompt deleted");
                    // Remove from selection if present
                    const selectedIds = State.get("selectedPromptIds") || [];
                    const index = selectedIds.indexOf(promptId);
                    if (index > -1) {
                        selectedIds.splice(index, 1);
                        State.set("selectedPromptIds", selectedIds);
                    }
                    // Reload prompts to reflect deletion
                    if (typeof PromptsSettings.load === 'function') {
                        PromptsSettings.load();
                    }
                    if (typeof Prompts.load === 'function') {
                        Prompts.load();
                    }
                } else {
                    throw new Error(result.message || result.detail);
                }
            } catch (e) {
                UI.setStatus("Delete failed: " + e.message, true);
            }
        }
    };

    window.getSelectedPromptsCount = () => {
        return (State.get("selectedPromptIds") || []).length;
    };

    window.clearPromptSelection = () => {
        State.set("selectedPromptIds", []);
        document.querySelectorAll(".prompt-select-btn").forEach(btn => {
            btn.classList.remove("active");
            const indicator = btn.querySelector(".selected-indicator");
            if (indicator) indicator.style.opacity = "0";
        });
        window.updatePromptCounter();
    };

    window.updatePromptCounter = () => {
        const count = window.getSelectedPromptsCount();
        const badge = document.getElementById("prompt-counter-badge");
        if (badge) {
            badge.textContent = count;
            badge.style.display = count > 0 ? "inline-flex" : "none";
        }
    };

    // Multi-Destination functions
    window.toggleDestinationSelection = (actionType) => {
        const selected = State.get("selectedDestinations") || [];
        const index = selected.indexOf(actionType);
        if (index > -1) {
            selected.splice(index, 1);
        } else {
            selected.push(actionType);
        }
        State.set("selectedDestinations", selected);
        window.updateDestinationUI();
    };

    window.getSelectedDestinationsCount = () => {
        return (State.get("selectedDestinations") || []).length;
    };

    window.clearDestinationSelection = () => {
        State.set("selectedDestinations", []);
        document.querySelectorAll(".quick-action-btn").forEach(btn => btn.classList.remove("active"));
        window.updateDestinationUI();
    };

    window.updateDestinationUI = () => {
        const selected = State.get("selectedDestinations") || [];
        const count = selected.length;
        const badge = document.getElementById("destination-counter-badge");

        // Update button active states
        document.querySelectorAll(".quick-action-btn").forEach(btn => {
            const action = btn.dataset.action;
            btn.classList.toggle("active", selected.includes(action));
        });

        // Update counter badge
        if (badge) {
            badge.textContent = count;
            badge.style.display = count > 0 ? "inline-flex" : "none";
        }

        // Update description based on selection
        const description = document.getElementById("prompt-modal-description");
        if (description) {
            if (count === 0) {
                description.textContent = "";
            } else if (count === 1) {
                const action = selected[0];
                const labels = {
                    prompt: "Process with AI prompt",
                    ideas: "Add to Ideas",
                    todos: "Add to Todos",
                    project: "Add to Project notes"
                };
                description.textContent = labels[action] || "";
            } else {
                description.textContent = `${count} destinations selected`;
            }
        }
    };

    window.handlePromptSelection = async (id) => {
        UI.hidePromptModal();

        // Check the current capture mode for quick actions
        const captureMode = State.get("activeCaptureMode");

        // Handle quick actions (ideas, todos, project) - direct add without LLM processing
        if (captureMode === "idea" || captureMode === "todo" || captureMode === "project_note") {
            const text = State.get("pendingManualText");
            const projectId = State.get("promptDestinationProjectId") || State.get("selectedProjectId");

            if (captureMode === "idea" && text) {
                // Add directly to ideas
                await API.createIdea({ content: text, project_id: projectId });
                UI.setStatus("Added to ideas");
                State.set("pendingManualText", null);
                // Reload ideas if that view is active
                if (State.get("currentView") === "ideas") {
                    Ideas.load(projectId);
                }
                return;
            } else if (captureMode === "todo" && text) {
                // Add directly to todos
                await API.createTodo({ content: text, project_id: projectId, priority: "medium" });
                UI.setStatus("Added to todos");
                State.set("pendingManualText", null);
                // Reload todos if that view is active
                if (State.get("currentView") === "todos") {
                    Todos.load();
                }
                return;
            } else if (captureMode === "project_note" && text) {
                // For project notes, we create a session without LLM processing
                UI.setStatus("Project note captured");
                State.set("pendingManualText", null);
                return;
            }
        }

        // Check if we're reprocessing a session
        const reprocessingSessionId = State.get("reprocessingSessionId");
        if (reprocessingSessionId) {
            // Reprocess the session with the selected prompt
            await Sessions.processReprocess(reprocessingSessionId, id);
        } else {
            // Check if quick save mode is enabled
            const quickSaveMode = State.get("quickSaveMode");

            if (State.get("inputMode") === "voice") {
                if (quickSaveMode) {
                    // Quick save - skip AI processing
                    const selectedProjectId = State.get("selectedProjectId");
                    await window.saveRawTranscriptDirectly(selectedProjectId);
                } else {
                    await AudioModule.processAudioWithPrompt(id);
                }
            } else {
                if (quickSaveMode) {
                    // Quick save - skip AI processing
                    const selectedProjectId = State.get("selectedProjectDetailId") || State.get("selectedProjectId");
                    await window.saveRawTextDirectly(selectedProjectId);
                } else {
                    await AudioModule.processTextWithPrompt(id);
                }
            }
        }
    };

    // Quick action buttons for destination selection
    const quickActionPrompt = document.getElementById("quick-action-prompt");
    const quickActionIdeas = document.getElementById("quick-action-ideas");
    const quickActionTodos = document.getElementById("quick-action-todos");
    const quickActionProject = document.getElementById("quick-action-project");
    const destinationContainer = document.getElementById("prompt-destination-container");
    const destinationSelect = document.getElementById("prompt-destination-project-select");
    const processWithPromptBtn = document.getElementById("process-with-prompt-btn");
    const discardRecordingBtn = document.getElementById("discard-recording-btn");

    // Handle quick action selection
    [quickActionPrompt, quickActionIdeas, quickActionTodos, quickActionProject].forEach(btn => {
        btn?.addEventListener("click", () => {
            const action = btn.dataset.action;
            window.toggleDestinationSelection(action);

            // Get updated selected destinations after toggle
            const selected = State.get("selectedDestinations") || [];
            
            // Show prompt options ONLY if "prompt" is in selected destinations
            const hasPromptSelected = selected.includes("prompt");
            State.set("hidePromptOptions", !hasPromptSelected);
            
            // Update capture mode based on what's selected (for processing logic)
            if (hasPromptSelected) {
                State.set("activeCaptureMode", "session_summary");
                State.set("promptDestinationMode", "no_project");
            } else if (selected.includes("ideas")) {
                State.set("activeCaptureMode", "idea");
                State.set("promptDestinationMode", "no_project");
            } else if (selected.includes("todos")) {
                State.set("activeCaptureMode", "todo");
                State.set("promptDestinationMode", "no_project");
            } else if (selected.includes("project")) {
                State.set("activeCaptureMode", "project_note");
                State.set("promptDestinationMode", "existing_project");
            }

            // Show destination selector for non-prompt modes
            if (destinationContainer) {
                destinationContainer.classList.toggle("hidden", hasPromptSelected);
            }

            // Update project select options
            updateDestinationProjectSelect();

            // Reload prompts to update visibility
            Prompts.load();
        });
    });

    // Quick Save Toggle
    const quickSaveToggle = document.getElementById("quick-save-toggle");
    quickSaveToggle?.addEventListener("click", () => {
        const isQuickSave = State.get("quickSaveMode");
        State.set("quickSaveMode", !isQuickSave);
        
        // Toggle visual state
        quickSaveToggle.classList.toggle("toggle-active", !isQuickSave);
        
        // Show/hide prompt options based on quick save mode
        const promptOptionsContainer = document.getElementById("prompt-options");
        if (promptOptionsContainer) {
            if (!isQuickSave) {
                // Turning on quick save - hide prompt options
                promptOptionsContainer.classList.add("hidden");
            } else {
                // Turning off quick save - show prompt options
                const hidePromptOptions = State.get("hidePromptOptions");
                const captureMode = State.get("activeCaptureMode");
                const isQuickAction = captureMode === "idea" || captureMode === "todo" || captureMode === "project_note";
                if (!hidePromptOptions && !isQuickAction) {
                    promptOptionsContainer.classList.remove("hidden");
                }
            }
        }
        
        UI.setStatus(!isQuickSave ? "Quick Save enabled - AI processing will be skipped" : "Quick Save disabled - AI processing enabled");
    });

    function updateDestinationProjectSelect() {
        if (!destinationSelect) return;
        const currentValue = destinationSelect.value;
        API.getProjects().then(d => {
            const projects = d.data || [];
            const options = [
                '<option value="">No Project (Save Globally)</option>',
                '<option value="__ai__">AI Create New Project</option>',
                '<option value="__new__">+ New Project (Manual)</option>',
                ...projects.map(p => `<option value="${p.id}">${Utils.escapeHtml(p.name)}</option>`)
            ];
            destinationSelect.innerHTML = options.join("");
            // Prefer currently selected project from magnetic storage
            const selectedProjectId = State.get("selectedProjectId");
            if (selectedProjectId && options.some(opt => opt.includes(`value="${selectedProjectId}"`))) {
                destinationSelect.value = selectedProjectId;
            } else if (currentValue && options.some(opt => opt.includes(`value="${currentValue}"`))) {
                destinationSelect.value = currentValue;
            }
        });
    }

    // Handle destination project selection change
    destinationSelect?.addEventListener("change", async () => {
        const selectedValue = destinationSelect.value;
        
        // Update destination mode based on selection
        if (selectedValue === "") {
            State.set("promptDestinationMode", "no_project");
        } else if (selectedValue === "__ai__") {
            State.set("promptDestinationMode", "ai_create_project");
        } else if (selectedValue === "__new__") {
            // Open full project creation modal instead of simple prompt
            // Pre-populate with auto-generated data if we have a recording
            const hasRecording = State.getAudioChunks() && State.getAudioChunks().length > 0;
            const hasManualText = State.get("pendingManualText");

            // If we have content, generate project metadata first
            if (hasRecording || hasManualText) {
                UI.setStatus("Generating project suggestion...", false);

                try {
                    const contentToAnalyze = hasManualText ? hasManualText : "audio recording";
                    const [suggestedTitle, suggestedDesc] = await (async () => {
                        if (hasManualText) {
                            const resp = await fetch(`${Config.API_URL}/api/v1/generate_project_metadata`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ text: hasManualText })
                            });
                            const data = await resp.json();
                            return [data.title || "New Project", data.description || ""];
                        } else {
                            // For audio, we'll use placeholder - user can edit
                            return ["New Project", "Project created from voice recording"];
                        }
                    })();

                    // Pre-fill the create project modal
                    if (UI.els.newProjectName) UI.els.newProjectName.value = suggestedTitle;
                    if (UI.els.newProjectDescription) UI.els.newProjectDescription.value = suggestedDesc;

                } catch (e) {
                    console.error("Error generating metadata:", e);
                }
            }

            // Open the create project modal
            Projects.openCreateModal();
            
            // Reset the dropdown selection
            destinationSelect.value = "";
        } else {
            State.set("selectedProjectId", selectedValue || null);
        }
    });

    // Processing cancel button
    UI.els.processingCancelBtn?.addEventListener("click", () => {
        // Abort the polling
        const controller = State.get("processingPollingController");
        if (controller) {
            controller.abort();
        }
        
        // Hide processing stages
        UI.hideProcessingStages();
        UI.setStatus("Processing cancelled - recording preserved. Select a prompt to retry.");
        
        // Keep audio chunks for retry - don't clear them
        // User must explicitly click "Discard" or start new recording to clear
    });

    // Process button - use selected prompts and/or destinations
    processWithPromptBtn?.addEventListener("click", async () => {
        const selectedIds = State.get("selectedPromptIds") || [];
        const selectedDestinations = State.get("selectedDestinations") || [];
        const isVoice = State.get("inputMode") === "voice";

        // For voice recordings, ALWAYS ensure transcript is saved
        // If no prompts selected but voice recording exists, auto-select tidy_transcript
        if (isVoice && selectedIds.length === 0 && selectedDestinations.length === 0) {
            console.log("[Process button] Voice recording detected with no selections - auto-selecting tidy_transcript");
            // Auto-select tidy_transcript to ensure transcript is saved
            State.set("selectedPromptIds", ["tidy_transcript"]);
            window.showPromptConfirmationModal();
            return;
        }

        // Check if we have any selections
        if (selectedIds.length === 0 && selectedDestinations.length === 0) {
            UI.setStatus("Please select prompts or destinations", true);
            return;
        }

        // If both prompts and destinations are selected, process both in parallel
        if (selectedIds.length > 0 && selectedDestinations.length > 0) {
            // Show unified confirmation with both sections
            window.showUnifiedConfirmationModal();
            return;
        }

        // Only prompts selected
        if (selectedIds.length > 0) {
            window.showPromptConfirmationModal();
            return;
        }

        // Only destinations selected
        if (selectedDestinations.length > 0) {
            window.showDestinationConfirmationModal();
            return;
        }
    });

    // Prompt Confirmation Modal functions
    window.showPromptConfirmationModal = async () => {
        const modal = document.getElementById("prompt-confirmation-modal");
        const overlay = document.getElementById("prompt-confirmation-overlay");
        const countSpan = document.getElementById("confirm-prompt-count");

        if (!modal || !overlay || !countSpan) return;

        const selectedIds = State.get("selectedPromptIds") || [];
        countSpan.textContent = selectedIds.length;

        // Fetch all prompts to get names
        const d = await API.getPrompts();
        const prompts = d.data || [];
        const selectedPrompts = prompts.filter(p => selectedIds.includes(p.prompt_id));

        // Render list
        const listContainer = document.getElementById("confirm-prompt-list");
        if (listContainer) {
            listContainer.innerHTML = selectedPrompts.map(p => `
                <div class="prompt-confirm-item p-3 border border-[var(--brass)]/20 bg-[var(--brass)]/5 rounded flex justify-between items-center gap-3 hover:bg-[var(--brass)]/10 transition-all" data-prompt-id="${p.prompt_id}">
                    <div class="flex-1 min-w-0">
                        <b class="display-font text-sm">${Utils.escapeHtml(p.name)}</b>
                        <p class="text-xs opacity-60 truncate">${Utils.escapeHtml(p.description || '')}</p>
                    </div>
                    <button onclick="window.removePromptFromConfirmation('${p.prompt_id}')" class="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded border border-[var(--brass)]/30 hover:bg-red-500/20 hover:border-red-500/50 transition-all" title="Remove">
                        <span class="material-symbols-outlined text-sm">close</span>
                    </button>
                </div>
            `).join("");
        }

        modal.classList.remove("hidden");
    };

    window.refreshConfirmationModal = async () => {
        const selectedIds = State.get("selectedPromptIds") || [];

        if (selectedIds.length === 0) {
            // Close modal if no prompts left
            window.closePromptConfirmationModal();
            return;
        }

        await window.showPromptConfirmationModal();
    };

    window.removePromptFromConfirmation = (promptId) => {
        window.togglePromptSelection(promptId);
        window.refreshConfirmationModal();
    };

    window.closePromptConfirmationModal = () => {
        const modal = document.getElementById("prompt-confirmation-modal");
        if (modal) modal.classList.add("hidden");
    };

    window.confirmProcessSelectedPrompts = async () => {
        const selectedIds = State.get("selectedPromptIds") || [];
        if (selectedIds.length === 0) {
            window.closePromptConfirmationModal();
            return;
        }

        const quickSaveMode = State.get("quickSaveMode");
        const isVoice = State.get("inputMode") === "voice";

        // Check if we're reprocessing a session
        const reprocessingSessionId = State.get("reprocessingSessionId");

        // Close the prompt modal first
        UI.hidePromptModal();
        window.closePromptConfirmationModal();

        // Clear selection after confirmation
        window.clearPromptSelection();

        // Process each prompt in parallel with timeout
        const TIMEOUT_MS = 120000; // 2 minutes per prompt
        const processingPromises = selectedIds.map(promptId => {
            const promise = (async () => {
                try {
                    if (reprocessingSessionId) {
                        await Sessions.processReprocess(reprocessingSessionId, promptId);
                    } else if (quickSaveMode) {
                        if (isVoice) {
                            const selectedProjectId = State.get("selectedProjectId");
                            await window.saveRawTranscriptDirectly(selectedProjectId);
                        } else {
                            const selectedProjectId = State.get("selectedProjectDetailId") || State.get("selectedProjectId");
                            await window.saveRawTextDirectly(selectedProjectId);
                        }
                    } else {
                        if (isVoice) {
                            await AudioModule.processAudioWithPrompt(promptId);
                        } else {
                            await AudioModule.processTextWithPrompt(promptId);
                        }
                    }
                } catch (error) {
                    console.error(`Error processing with prompt ${promptId}:`, error);
                    throw error;
                }
            })();

            // Add timeout
            return Promise.race([
                promise,
                new Promise((_, reject) =>
                    setTimeout(() => reject(new Error(`Prompt processing timed out after ${TIMEOUT_MS/1000}s`)), TIMEOUT_MS)
                )
            ]);
        });

        try {
            await Promise.all(processingPromises);
            UI.setStatus(`Successfully processed ${selectedIds.length} prompt(s)`);
        } catch (error) {
            UI.setStatus(`Error: ${error.message}`, true);
        }
    };

    // Wire up confirmation modal buttons
    document.getElementById("confirm-cancel-btn")?.addEventListener("click", () => {
        window.closePromptConfirmationModal();
    });

    document.getElementById("confirm-process-btn")?.addEventListener("click", () => {
        window.confirmProcessSelectedPrompts();
    });

    document.getElementById("prompt-confirmation-overlay")?.addEventListener("click", () => {
        window.closePromptConfirmationModal();
    });

    // Unified Confirmation Modal functions (Prompts + Destinations)
    window.showUnifiedConfirmationModal = async () => {
        const modal = document.getElementById("unified-confirmation-modal");
        const overlay = document.getElementById("unified-confirmation-overlay");
        const totalCountSpan = document.getElementById("unified-total-count");
        const promptCountSpan = document.getElementById("unified-prompt-count");
        const destCountSpan = document.getElementById("unified-destination-count");
        const promptsSection = document.getElementById("unified-prompts-section");
        const destSection = document.getElementById("unified-destinations-section");

        if (!modal || !overlay) return;

        const selectedIds = State.get("selectedPromptIds") || [];
        const selectedDestinations = State.get("selectedDestinations") || [];
        const projectId = State.get("promptDestinationProjectId") || State.get("selectedProjectId");

        // Update counts
        totalCountSpan.textContent = selectedIds.length + selectedDestinations.length;
        promptCountSpan.textContent = selectedIds.length;
        destCountSpan.textContent = selectedDestinations.length;

        // Show/hide sections
        if (promptsSection) promptsSection.classList.toggle("hidden", selectedIds.length === 0);
        if (destSection) destSection.classList.toggle("hidden", selectedDestinations.length === 0);

        // Render prompts section
        if (selectedIds.length > 0) {
            const d = await API.getPrompts();
            const prompts = d.data || [];
            const selectedPrompts = prompts.filter(p => selectedIds.includes(p.prompt_id));
            const promptList = document.getElementById("unified-prompt-list");
            if (promptList) {
                promptList.innerHTML = selectedPrompts.map(p => `
                    <div class="prompt-confirm-item p-3 border border-[var(--brass)]/20 bg-[var(--brass)]/5 rounded flex justify-between items-center gap-3 hover:bg-[var(--brass)]/10 transition-all" data-prompt-id="${p.prompt_id}">
                        <div class="flex-1 min-w-0">
                            <b class="display-font text-sm">${Utils.escapeHtml(p.name)}</b>
                            <p class="text-xs opacity-60 truncate">${Utils.escapeHtml(p.description || '')}</p>
                        </div>
                        <button onclick="window.removePromptFromUnifiedConfirmation('${p.prompt_id}')" class="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded border border-[var(--brass)]/30 hover:bg-red-500/20 hover:border-red-500/50 transition-all" title="Remove">
                            <span class="material-symbols-outlined text-sm">close</span>
                        </button>
                    </div>
                `).join("");
            }
        }

        // Render destinations section
        if (selectedDestinations.length > 0) {
            const destList = document.getElementById("unified-destination-list");
            if (destList) {
                // Get project name if projectId exists
                let projectNameText = '';
                if (projectId) {
                    const projects = State.get("projects") || [];
                    const project = projects.find(p => p.id === projectId || p.prompt_id === projectId);
                    if (project) {
                        projectNameText = `<p class="text-xs opacity-60 truncate">Project: ${Utils.escapeHtml(project.name)}</p>`;
                    }
                }
                
                destList.innerHTML = selectedDestinations.map(destType => {
                    const labels = {
                        prompt: "Process with AI Prompts",
                        ideas: "Add to Ideas",
                        todos: "Add to Todos",
                        project: "Add to Project Notes"
                    };
                    const icons = {
                        prompt: "auto_awesome",
                        ideas: "lightbulb",
                        todos: "check_circle",
                        project: "folder"
                    };
                    return `
                        <div class="destination-confirm-item p-3 border border-[var(--brass)]/20 bg-[var(--brass)]/5 rounded flex justify-between items-center gap-3 hover:bg-[var(--brass)]/10 transition-all" data-destination-type="${destType}">
                            <div class="flex items-center gap-3 flex-1">
                                <span class="material-symbols-outlined text-2xl text-[var(--brass)]">${icons[destType]}</span>
                                <div>
                                    <b class="display-font text-sm">${labels[destType]}</b>
                                    ${projectNameText}
                                </div>
                            </div>
                            <button onclick="window.removeDestinationFromUnifiedConfirmation('${destType}')" class="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded border border-[var(--brass)]/30 hover:bg-red-500/20 hover:border-red-500/50 transition-all" title="Remove">
                                <span class="material-symbols-outlined text-sm">close</span>
                            </button>
                        </div>
                    `;
                }).join("");
            }
        }

        modal.classList.remove("hidden");
    };

    window.removePromptFromUnifiedConfirmation = (promptId) => {
        const selectedIds = State.get("selectedPromptIds") || [];
        State.set("selectedPromptIds", selectedIds.filter(id => id !== promptId));
        window.showUnifiedConfirmationModal();
    };

    window.removeDestinationFromUnifiedConfirmation = (destType) => {
        window.toggleDestinationSelection(destType);
        window.showUnifiedConfirmationModal();
    };

    window.closeUnifiedConfirmationModal = () => {
        const modal = document.getElementById("unified-confirmation-modal");
        if (modal) modal.classList.add("hidden");
    };

    window.confirmProcessUnifiedDestinations = async () => {
        const selectedIds = State.get("selectedPromptIds") || [];
        const selectedDestinations = State.get("selectedDestinations") || [];
        
        if (selectedIds.length === 0 && selectedDestinations.length === 0) {
            window.closeUnifiedConfirmationModal();
            return;
        }

        const projectId = State.get("promptDestinationProjectId") || State.get("selectedProjectId");
        const quickSaveMode = State.get("quickSaveMode");
        const isVoice = State.get("inputMode") === "voice";

        // Close modal and clear selections
        UI.hidePromptModal();
        window.closeUnifiedConfirmationModal();
        window.clearDestinationSelection();
        window.clearPromptSelection();

        // Process all in parallel
        const processingPromises = [];

        // Process prompts
        for (const promptId of selectedIds) {
            processingPromises.push((async () => {
                try {
                    if (quickSaveMode) {
                        if (isVoice) {
                            await window.saveRawTranscriptDirectly(projectId);
                        } else {
                            await window.saveRawTextDirectly(projectId);
                        }
                    } else {
                        if (isVoice) {
                            await AudioModule.processAudioWithPrompt(promptId);
                        } else {
                            await AudioModule.processTextWithPrompt(promptId);
                        }
                    }
                } catch (e) {
                    console.error(`[Unified] Prompt ${promptId} error:`, e);
                    UI.setStatus(`Prompt error: ${e.message}`, true);
                }
            })());
        }

        // Process destinations
        for (const destType of selectedDestinations) {
            processingPromises.push((async () => {
                try {
                    const text = State.get("pendingManualText");
                    const isVoice = State.get("inputMode") === "voice";
                    
                    // Voice recordings ALWAYS need to be processed/transcribed first
                    if (isVoice) {
                        console.log("[confirmProcessUnifiedDestinations] Voice recording detected - processing with tidy_transcript");
                        // Process voice recording to save transcript
                        await AudioModule.processAudioWithPrompt("tidy_transcript");
                        
                        // Then handle the destination type
                        if (destType === "ideas") {
                            // Get the transcript from the result and create idea
                            const pendingData = State.get("pendingPromptData");
                            const transcriptText = pendingData?.raw_transcript || pendingData?.transcript || "";
                            if (transcriptText) {
                                await API.createIdea({ content: transcriptText, project_id: projectId });
                                UI.appendSystemLog("IDEA_CREATED", "Added to Ideas from voice");
                            }
                        } else if (destType === "todos") {
                            const pendingData = State.get("pendingPromptData");
                            const transcriptText = pendingData?.raw_transcript || pendingData?.transcript || "";
                            if (transcriptText) {
                                await API.createTodo({ content: transcriptText, project_id: projectId, priority: "medium" });
                                UI.appendSystemLog("TODO_CREATED", "Added to Todos from voice");
                            }
                        } else if (destType === "project") {
                            const pendingData = State.get("pendingPromptData");
                            const transcriptText = pendingData?.raw_transcript || pendingData?.transcript || "";
                            if (transcriptText) {
                                // Create session from voice transcript
                                UI.setStatus("Project note captured from voice", false);
                            }
                        }
                    } else if (destType === "ideas" && text) {
                        await API.createIdea({ content: text, project_id: projectId });
                        UI.appendSystemLog("IDEA_CREATED", "Added to Ideas");
                    } else if (destType === "todos" && text) {
                        await API.createTodo({ content: text, project_id: projectId, priority: "medium" });
                        UI.appendSystemLog("TODO_CREATED", "Added to Todos");
                    } else if (destType === "project" && text) {
                        UI.setStatus("Project note captured", false);
                    }
                } catch (e) {
                    console.error(`[Unified] Destination ${destType} error:`, e);
                    UI.setStatus(`${destType} error: ${e.message}`, true);
                }
            })());
        }

        // Wait for all to complete
        await Promise.all(processingPromises);
        
        UI.setStatus("All destinations processed", false);
        State.set("pendingManualText", null);
        
        // Reload views if active
        const currentView = State.get("currentView");
        if (selectedDestinations.includes("ideas") && currentView === "ideas") {
            Ideas.load(projectId);
        }
        if (selectedDestinations.includes("todos") && currentView === "todos") {
            Todos.load();
        }
    };

    // Wire up unified modal buttons
    document.getElementById("unified-cancel-btn")?.addEventListener("click", () => {
        window.closeUnifiedConfirmationModal();
    });

    document.getElementById("unified-process-btn")?.addEventListener("click", () => {
        window.confirmProcessUnifiedDestinations();
    });

    document.getElementById("unified-confirmation-overlay")?.addEventListener("click", () => {
        window.closeUnifiedConfirmationModal();
    });

    // Multi-Destination Confirmation Modal functions
    window.showDestinationConfirmationModal = () => {
        const modal = document.getElementById("destination-confirmation-modal");
        const overlay = document.getElementById("destination-confirmation-overlay");
        const countSpan = document.getElementById("destination-count");

        if (!modal || !overlay || !countSpan) return;

        const selected = State.get("selectedDestinations") || [];
        const projectId = State.get("promptDestinationProjectId") || State.get("selectedProjectId");
        countSpan.textContent = selected.length;

        // Render list of selected destinations with project preview
        const listContainer = document.getElementById("destination-list");
        if (listContainer) {
            listContainer.innerHTML = selected.map(destType => {
                const labels = {
                    prompt: "Process with AI Prompts",
                    ideas: "Add to Ideas",
                    todos: "Add to Todos",
                    project: "Add to Project Notes"
                };
                const icons = {
                    prompt: "auto_awesome",
                    ideas: "lightbulb",
                    todos: "check_circle",
                    project: "folder"
                };

                // Get project name if projectId exists
                let projectNameText = '';
                if (projectId) {
                    const projects = State.get("projects") || [];
                    const project = projects.find(p => p.id === projectId || p.prompt_id === projectId);
                    if (project) {
                        projectNameText = `<p class="text-xs opacity-60 truncate">Project: ${Utils.escapeHtml(project.name)}</p>`;
                    }
                }

                return `
                    <div class="destination-confirm-item p-3 border border-[var(--brass)]/20 bg-[var(--brass)]/5 rounded flex justify-between items-center gap-3 hover:bg-[var(--brass)]/10 transition-all" data-destination-type="${destType}">
                        <div class="flex items-center gap-3 flex-1">
                            <span class="material-symbols-outlined text-2xl text-[var(--brass)]">${icons[destType]}</span>
                            <div>
                                <b class="display-font text-sm">${labels[destType]}</b>
                                ${projectNameText}
                            </div>
                        </div>
                        <button onclick="window.removeDestinationFromConfirmation('${destType}')" class="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded border border-[var(--brass)]/30 hover:bg-red-500/20 hover:border-red-500/50 transition-all" title="Remove">
                            <span class="material-symbols-outlined text-sm">close</span>
                        </button>
                    </div>
                `;
            }).join("");
        }

        modal.classList.remove("hidden");
    };

    window.removeDestinationFromConfirmation = (destType) => {
        window.toggleDestinationSelection(destType);
        window.showDestinationConfirmationModal();
    };

    window.closeDestinationConfirmationModal = () => {
        const modal = document.getElementById("destination-confirmation-modal");
        if (modal) modal.classList.add("hidden");
    };

    window.confirmProcessSelectedDestinations = async () => {
        const selected = State.get("selectedDestinations") || [];
        if (selected.length === 0) {
            window.closeDestinationConfirmationModal();
            return;
        }

        const projectId = State.get("promptDestinationProjectId") || State.get("selectedProjectId");
        const text = State.get("pendingManualText");
        const quickSaveMode = State.get("quickSaveMode");
        const isVoice = State.get("inputMode") === "voice";

        // Close modals and clear selections
        UI.hidePromptModal();
        window.closeDestinationConfirmationModal();
        window.clearDestinationSelection();
        window.clearPromptSelection();

        // Process each destination type in parallel
        const TIMEOUT_MS = 120000; // 2 minutes per destination
        const processingPromises = [];

        for (const destType of selected) {
            if (destType === "prompt") {
                // Handle prompts via existing confirmation modal
                const selectedIds = State.get("selectedPromptIds") || [];
                if (selectedIds.length > 0) {
                    for (const promptId of selectedIds) {
                        processingPromises.push((async () => {
                            try {
                                if (quickSaveMode) {
                                    if (isVoice) {
                                        await window.saveRawTranscriptDirectly(projectId);
                                    } else {
                                        await window.saveRawTextDirectly(projectId);
                                    }
                                } else {
                                    if (isVoice) {
                                        await AudioModule.processAudioWithPrompt(promptId);
                                    } else {
                                        await AudioModule.processTextWithPrompt(promptId);
                                    }
                                }
                            } catch (error) {
                                console.error(`Error processing with prompt ${promptId}:`, error);
                                throw error;
                            }
                        })());
                    }
                }
            } else if (destType === "ideas") {
                processingPromises.push((async () => {
                    try {
                        // Voice recordings need to be transcribed first
                        if (isVoice) {
                            console.log("[confirmProcessSelectedDestinations] Voice to Ideas - processing transcript");
                            await AudioModule.processAudioWithPrompt("tidy_transcript");
                            // Get transcript from result
                            const pendingData = State.get("pendingPromptData");
                            const transcriptText = pendingData?.raw_transcript || pendingData?.transcript || "";
                            if (transcriptText) {
                                await API.createIdea({ content: transcriptText, project_id: projectId });
                                UI.appendSystemLog("IDEA_CREATED", "Added to Ideas from voice");
                            }
                        } else if (text && text.trim()) {
                            await API.createIdea({ content: text, project_id: projectId });
                            UI.appendSystemLog("IDEA_CREATED", "Added to Ideas");
                        }
                    } catch (error) {
                        console.error(`Error adding to ideas:`, error);
                        throw error;
                    }
                })());
            } else if (destType === "todos") {
                processingPromises.push((async () => {
                    try {
                        // Voice recordings need to be transcribed first
                        if (isVoice) {
                            console.log("[confirmProcessSelectedDestinations] Voice to Todos - processing transcript");
                            await AudioModule.processAudioWithPrompt("tidy_transcript");
                            // Get transcript from result
                            const pendingData = State.get("pendingPromptData");
                            const transcriptText = pendingData?.raw_transcript || pendingData?.transcript || "";
                            if (transcriptText) {
                                await API.createTodo({ content: transcriptText, project_id: projectId, priority: "medium" });
                                UI.appendSystemLog("TODO_CREATED", "Added to Todos from voice");
                            }
                        } else if (text && text.trim()) {
                            await API.createTodo({ content: text, project_id: projectId, priority: "medium" });
                            UI.appendSystemLog("TODO_CREATED", "Added to Todos");
                        }
                    } catch (error) {
                        console.error(`Error adding to todos:`, error);
                        throw error;
                    }
                })());
            } else if (destType === "project") {
                processingPromises.push((async () => {
                    try {
                        // Voice recordings need to be transcribed first
                        if (isVoice) {
                            console.log("[confirmProcessSelectedDestinations] Voice to Project - processing transcript");
                            await AudioModule.processAudioWithPrompt("tidy_transcript");
                            UI.setStatus("Project note captured from voice", false);
                        } else if (text && text.trim()) {
                            // Create a session with the project note
                            State.set("pendingManualText", null);
                            State.clearAudioChunks();
                            UI.els.promptRestoreBtn?.classList.add("hidden");
                        }
                    } catch (error) {
                        console.error(`Error adding project note:`, error);
                        throw error;
                    }
                })());
            }
        }

        // Add timeout to each promise
        const timeoutPromises = processingPromises.map(promise =>
            Promise.race([
                promise,
                new Promise((_, reject) =>
                    setTimeout(() => reject(new Error(`Destination processing timed out after ${TIMEOUT_MS/1000}s`)), TIMEOUT_MS)
                )
            ])
        );

        try {
            await Promise.all(timeoutPromises);
            const typesAdded = selected.filter(type => {
                if (type === "prompt") {
                    const selectedIds = State.get("selectedPromptIds") || [];
                    return selectedIds.length > 0;
                }
                return text && text.trim() ? true : false;
            });

            if (typesAdded.length > 0) {
                UI.setStatus(`Successfully processed ${typesAdded.length} destination(s)`);
            } else {
                UI.setStatus("Processing complete");
            }
        } catch (error) {
            UI.setStatus(`Error: ${error.message}`, true);
        }
    };

    // Wire up destination confirmation modal buttons
    document.getElementById("destination-cancel-btn")?.addEventListener("click", () => {
        window.closeDestinationConfirmationModal();
    });

    document.getElementById("destination-process-btn")?.addEventListener("click", () => {
        window.confirmProcessSelectedDestinations();
    });

    document.getElementById("destination-confirmation-overlay")?.addEventListener("click", () => {
        window.closeDestinationConfirmationModal();
    });

    // Discard button
    discardRecordingBtn?.addEventListener("click", () => {
        UI.hidePromptModal();
        UI.hideProcessingStages();
        
        // Cancel any ongoing processing
        const controller = State.get("processingPollingController");
        if (controller) {
            controller.abort();
        }
        
        State.set("pendingManualText", null);
        State.clearAudioChunks();
        UI.els.promptRestoreBtn?.classList.add("hidden");
        UI.setStatus("Discarded");
    });

    // Prompt modal minimize button
    UI.els.promptModalMinimize?.addEventListener("click", () => {
        UI.hidePromptModal();
        State.set("minimizedPromptModal", true);
        UI.els.promptRestoreBtn?.classList.remove("hidden");
        UI.setStatus("Prompt window minimized - click Restore to reopen");
    });

    // Prompt modal overlay click to minimize
    document.getElementById("prompt-modal-overlay")?.addEventListener("click", () => {
        UI.hidePromptModal();
        State.set("minimizedPromptModal", true);
        UI.els.promptRestoreBtn?.classList.remove("hidden");
    });

    // Restore button - restores minimized prompt modal or result
    UI.els.promptRestoreBtn?.addEventListener("click", () => {
        // Check if we need to restore the prompt result view
        if (State.get("minimizedPromptResult")) {
            State.set("minimizedPromptResult", false);
            document.getElementById("prompt-result-view")?.classList.remove("hidden");
            document.body.classList.add("popup-active");
            const resultBackdrop = document.getElementById("result-backdrop");
            if (resultBackdrop) resultBackdrop.style.display = "block";
            document.body.style.overflow = "hidden";
            UI.setStatus("Prompt result restored");
        }
        // Check if we need to restore the prompt modal
        else if (State.get("minimizedPromptModal")) {
            State.set("minimizedPromptModal", false);
            UI.showPromptModal({ title: "Select Action" });
            Prompts.load();
            UI.setStatus("Prompt window restored");
        }
        // Hide restore button
        UI.els.promptRestoreBtn?.classList.add("hidden");
    });

    // Prompt result view overlay click to minimize
    document.getElementById("prompt-result-overlay")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
    });

    // Session navigation
    els.sessionDetailBackBtn?.addEventListener("click", () => {
        const backView = State.get("lastSessionBackView") || "transcripts";
        const projectDetailId = State.get("lastSessionProjectDetailId");

        if (backView === "project-detail" && projectDetailId) {
            State.set("selectedProjectDetailId", projectDetailId);
            Projects.openDetail(projectDetailId);
        } else {
            UI.switchView(backView);
        }
    });

    // Session reprocess
    els.reprocessSessionBtn?.addEventListener("click", () => {
        const sessionId = State.get("currentSessionId");
        if (sessionId) {
            Sessions.reprocess(sessionId);
        } else {
            UI.setStatus("No session loaded", true);
        }
    });

    document.addEventListener("keydown", e => {
        if (!State.get("isProjectSelectorOpen")) return;
        if (e.key === "ArrowUp") { e.preventDefault(); CoverFlow.prev(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); CoverFlow.next(); }
        else if (e.key === "Escape") { e.preventDefault(); UI.closeProjectSelector(); }
        else if (e.key === "Enter") {
            e.preventDefault();
            CoverFlow.selectProject(CoverFlow.getSelectedIndex(), true);
            setTimeout(() => UI.closeProjectSelector(), 100);
        }
    });
    els.todoProjectFilter?.addEventListener("change", () => Todos.load());
    els.todoStatusFilter?.addEventListener("change", () => Todos.load());
    
    // Input Modal Listeners
    els.inputModalConfirm.onclick = () => {
        const val = els.inputModalTextarea.classList.contains("hidden") ? els.inputModalField.value : els.inputModalTextarea.value;
        UI.closeInputModal(val);
    };
    els.inputModalCancel.onclick = () => UI.closeInputModal(null);
    document.getElementById("input-modal-overlay").onclick = () => UI.closeInputModal(null);

    els.confirmModalConfirm.onclick = () => UI.closeConfirmModal(true);
    els.confirmModalCancel.onclick = () => UI.closeConfirmModal(false);
    document.getElementById("confirm-modal-overlay").onclick = () => UI.closeConfirmModal(false);

    els.todoPreviewConfirmBtn.onclick = () => {
        const selected = Array.from(els.todoPreviewList.querySelectorAll("input:checked")).map(i => parseInt(i.dataset.idx));
        UI.closeTodoPreviewModal(selected);
    };
    els.todoPreviewCancelBtn.onclick = () => UI.closeTodoPreviewModal(null);
    document.getElementById("todo-preview-modal-overlay").onclick = () => UI.closeTodoPreviewModal(null);
    
    // Project Detail Listeners
    els.projectDetailBackBtn?.addEventListener("click", () => UI.switchView("projects"));
    els.projectDetailRefreshBtn?.addEventListener("click", () => {
        const pId = State.get("selectedProjectDetailId");
        if (pId) Projects.openDetail(pId);
    });
    
    // Edit Project Button - Show edit form
    els.projectDetailEditBtn?.addEventListener("click", () => {
        const editForm = document.getElementById("project-detail-edit-form");
        const editBtn = document.getElementById("project-detail-edit-btn");
        
        if (editForm && editForm.classList.contains("hidden")) {
            // Populate form with current values
            document.getElementById("edit-project-name").value = UI.els.projectDetailTitle.textContent;
            document.getElementById("edit-project-description").value = UI.els.projectDetailDescription.textContent;
            
            // Show form, hide edit button
            editForm.classList.remove("hidden");
            editBtn.classList.add("hidden");
        }
    });
    
    // Cancel Edit Button
    els.projectDetailCancelBtn?.addEventListener("click", () => {
        const editForm = document.getElementById("project-detail-edit-form");
        const editBtn = document.getElementById("project-detail-edit-btn");
        
        if (editForm) {
            editForm.classList.add("hidden");
            editBtn?.classList.remove("hidden");
        }
    });
    
    // Save Project Changes
    els.projectDetailSaveBtn?.addEventListener("click", async () => {
        const projectId = State.get("selectedProjectDetailId");
        if (!projectId) return;
        
        const name = document.getElementById("edit-project-name").value.trim();
        const description = document.getElementById("edit-project-description").value.trim();
        const color = document.getElementById("edit-project-color").value;
        
        if (!name) {
            UI.setStatus("Project name is required", true);
            return;
        }
        
        try {
            await API.updateProject(projectId, { name, description, color });
            UI.setStatus("Project updated", false);
            
            // Update display
            UI.els.projectDetailTitle.textContent = name;
            UI.els.projectDetailDescription.textContent = description;
            UI.els.projectDetailTitle.style.color = color;
            UI.els.projectDetailTitle.style.textShadow = `0 0 12px ${color}40`;
            
            // Hide form, show edit button
            document.getElementById("project-detail-edit-form").classList.add("hidden");
            document.getElementById("project-detail-edit-btn").classList.remove("hidden");
            
            // Refresh project list
            Projects.load();
        } catch (e) {
            UI.setStatus("Failed to update project: " + e.message, true);
        }
    });
    
    // Add Idea to Project
    els.projectAddIdeaBtn?.addEventListener("click", async () => {
        const projectId = State.get("selectedProjectDetailId");
        if (!projectId) {
            UI.setStatus("No project selected", true);
            return;
        }
        
        UI.openInputModal({
            title: "ADD IDEA",
            subtitle: "Add a new idea to this project",
            placeholder: "Enter your idea...",
            multiline: true,
            confirmText: "Add Idea"
        });
        
        const result = await new Promise(resolve => {
            State.set("pendingInputResolver", resolve);
        });
        
        if (result && result.trim()) {
            try {
                await API.createIdea({ content: result, project_id: projectId });
                UI.setStatus("Idea added", false);
                Ideas.load(projectId, document.getElementById("project-tab-ideas"));
            } catch (e) {
                UI.setStatus("Failed to add idea: " + e.message, true);
            }
        }
    });
    
    // Add Todo to Project
    els.projectAddTodoBtn?.addEventListener("click", async () => {
        const projectId = State.get("selectedProjectDetailId");
        if (!projectId) {
            UI.setStatus("No project selected", true);
            return;
        }
        
        UI.openInputModal({
            title: "ADD TODO",
            subtitle: "Add a new todo to this project",
            placeholder: "Enter your todo...",
            multiline: true,
            confirmText: "Add Todo"
        });
        
        const result = await new Promise(resolve => {
            State.set("pendingInputResolver", resolve);
        });
        
        if (result && result.trim()) {
            try {
                await API.createTodo({ content: result, project_id: projectId, priority: "medium" });
                UI.setStatus("Todo added", false);
                Todos.load(projectId, null, document.getElementById("project-tab-todos"));
            } catch (e) {
                UI.setStatus("Failed to add todo: " + e.message, true);
            }
        }
    });

    els.projectTabButtons.forEach(btn => btn.addEventListener("click", () => Projects.switchTab(btn.dataset.tab)));

    // Add Todo button (main todos list page)
    els.addTodoBtn?.addEventListener("click", async () => {
        UI.openInputModal({
            title: "ADD TODO",
            subtitle: "Add a new todo to your list",
            placeholder: "Enter your todo...",
            multiline: true,
            confirmText: "Add Todo"
        });
        
        const result = await new Promise(resolve => {
            State.set("pendingInputResolver", resolve);
        });
        
        if (result && result.trim()) {
            try {
                await API.createTodo({ content: result, priority: "medium" });
                UI.setStatus("Todo added", false);
                Todos.load(); // Refresh list
            } catch (e) {
                UI.setStatus("Failed to add todo: " + e.message, true);
            }
        }
    });
    
    // Add Idea button (main ideas list page)
    els.addIdeaBtn?.addEventListener("click", async () => {
        UI.openInputModal({
            title: "ADD IDEA",
            subtitle: "Capture a new idea",
            placeholder: "Enter your idea...",
            multiline: true,
            confirmText: "Add Idea"
        });
        
        const result = await new Promise(resolve => {
            State.set("pendingInputResolver", resolve);
        });
        
        if (result && result.trim()) {
            try {
                await API.createIdea({ content: result });
                UI.setStatus("Idea added", false);
                Ideas.load(); // Refresh list
            } catch (e) {
                UI.setStatus("Failed to add idea: " + e.message, true);
            }
        }
    });

    // Add event listeners for bottom navigation cards
    els.captureModeCards.forEach(card => {
        card.addEventListener("click", () => {
            const route = card.dataset.route;
            const mode = card.dataset.mode;
            if (mode) State.set("activeCaptureMode", mode);
            if (route) UI.switchView(route);
        });
    });

    els.addLinkBtn?.addEventListener("click", () => Projects.addLink());

    // Event delegation for session delete buttons in project sessions tab
    document.getElementById("project-tab-sessions")?.addEventListener("click", async (e) => {
        const btn = e.target.closest(".session-delete-btn");
        if (!btn) return;

        const sessionId = btn.dataset.sessionId;
        if (!sessionId) return;

        await Sessions.deleteSession(parseInt(sessionId));
    });

    // Event delegation for remove link buttons in project attachments tab
    document.getElementById("project-tab-attachments")?.addEventListener("click", async (e) => {
        const btn = e.target.closest(".remove-link-btn");
        if (!btn) return;
        
        const linkIdx = btn.dataset.linkIdx;
        if (linkIdx === undefined) return;
        
        const projectId = State.get("selectedProjectDetailId");
        if (!projectId) return;
        
        if (!await UI.openConfirmModal({ title: "REMOVE ATTACHMENT", message: "Remove this attachment from the project?" })) {
            return;
        }
        
        try {
            const projectResp = await API.getProject(projectId);
            const project = projectResp.data;
            const links = project.links || [];
            
            if (parseInt(linkIdx) >= 0 && parseInt(linkIdx) < links.length) {
                links.splice(parseInt(linkIdx), 1);
                await API.updateProject(projectId, { links });
                UI.setStatus("Attachment removed");
                Projects.loadAttachments(projectId);
            }
        } catch (e) {
            console.error("Error removing attachment:", e);
            UI.setStatus("Failed to remove attachment", true);
        }
    });

    UI.switchInputMode(State.get("inputMode") || "voice");
    UI.switchView("record");
    
    // Log module initialization
    UI.appendSystemLog("MODULE", "RECORD MODULE ACTIVE");

    if (els.llmProviderSelect) {
        const initialProvider = State.get("llmProvider");
        els.llmProviderSelect.value = (initialProvider === "ollama" || initialProvider === "openrouter") ? initialProvider : "openrouter";
        els.llmProviderSelect.addEventListener("change", (e) => {
            const provider = e.target.value === "ollama" ? "ollama" : "openrouter";
            State.set("llmProvider", provider);
            localStorage.setItem("llmProvider", provider);
            UI.setStatus(provider === "ollama" ? "LLM provider set: Local Ollama (qwen3.5:2b)" : "LLM provider set: OpenRouter");
        });
        // Log LLM provider initialization
        const provider = els.llmProviderSelect.value;
        UI.appendSystemLog("SYS_INIT", `LLM PROVIDER: ${provider.toUpperCase()}`);
    }

    // Ollama toggle button
    if (els.ollamaToggleBtn) {
        // Initialize Ollama status polling
        OllamaModule.startPolling((isRunning, data) => {
            if (els.ollamaStatusText && els.ollamaStatusDot) {
                if (isRunning) {
                    els.ollamaStatusText.textContent = `ON (${data.model_count || 0})`;
                    els.ollamaStatusDot.style.background = '#4ade80';
                    els.ollamaStatusDot.style.boxShadow = '0 0 8px rgba(74,222,128,0.7)';
                    els.ollamaToggleBtn.disabled = false;
                    els.ollamaToggleBtn.style.color = '#f5f5e9';
                } else {
                    els.ollamaStatusText.textContent = 'OFF';
                    els.ollamaStatusDot.style.background = '#ef4444';
                    els.ollamaStatusDot.style.boxShadow = 'none';
                    els.ollamaToggleBtn.disabled = false;
                    els.ollamaToggleBtn.style.color = '#c4a882';
                }
            }
        }, 3000);

        // Toggle button click handler
        els.ollamaToggleBtn.addEventListener("click", async () => {
            const isRunning = OllamaModule.isOllamaRunning();
            // Set loading state
            els.ollamaToggleBtn.disabled = true;
            els.ollamaStatusText.textContent = '...';
            
            if (isRunning) {
                await OllamaModule.stop();
            } else {
                await OllamaModule.start();
            }
        });

        UI.appendSystemLog("OLLAMA", "Ollama toggle initialized");
    }

    // System log panel collapse toggle - centralized terminal state management
    function updateTerminalState(isOpen) {
        console.log('[updateTerminalState] Setting terminal to:', isOpen ? 'OPEN' : 'CLOSED');
        if (els.logPanelToggle && els.systemLogPanel) {
            if (isOpen) {
                els.systemLogPanel.classList.remove("collapsed");
            } else {
                els.systemLogPanel.classList.add("collapsed");
            }

            // Update button arrow
            els.logPanelToggle.textContent = isOpen ? "▸" : "◂";
            localStorage.setItem("logPanelCollapsed", !isOpen);
            UI.appendSystemLog("LOG_PANEL", isOpen ? "Expanded" : "Collapsed");
        }
    }

    if (els.logPanelToggle && els.systemLogPanel) {
        // Restore saved state
        const collapsed = localStorage.getItem("logPanelCollapsed") === "true";
        if (collapsed) {
            updateTerminalState(false);
        }

        els.logPanelToggle.addEventListener("click", () => {
            const isCurrentlyOpen = !els.systemLogPanel.classList.contains("collapsed");
            const newState = !isCurrentlyOpen;
            console.log('[log-panel-toggle] Clicked. Was:', isCurrentlyOpen ? 'OPEN' : 'CLOSED', '→ Setting to:', newState ? 'OPEN' : 'CLOSED');
            updateTerminalState(newState);
        });
    }
    // Setup project selector close handlers
    setupProjectSelectorCloseHandlers();

    // Prompt page event listeners
    els.promptsOpenCreateBtn?.addEventListener("click", () => PromptsSettings.openCreate());
    
    // Custom prompt modal event listeners
    els.customPromptModalClose?.addEventListener("click", () => UI.closeCustomPromptModal());
    els.customPromptModalOverlay?.addEventListener("click", () => UI.closeCustomPromptModal());
    els.cancelCustomPromptBtn?.addEventListener("click", () => UI.closeCustomPromptModal());
    
    // Collapsible sections toggles
    document.getElementById("prompt-schema-toggle")?.addEventListener("click", function() {
        const section = els.promptSchemaSection;
        const icon = this.querySelector(".material-symbols-outlined");
        if (section) {
            section.classList.toggle("hidden");
            icon.textContent = section.classList.contains("hidden") ? "keyboard_arrow_down" : "keyboard_arrow_up";
        }
    });
    
    document.getElementById("prompt-params-toggle")?.addEventListener("click", function() {
        const section = els.promptParamsSection;
        const icon = this.querySelector(".material-symbols-outlined");
        if (section) {
            section.classList.toggle("hidden");
            icon.textContent = section.classList.contains("hidden") ? "keyboard_arrow_down" : "keyboard_arrow_up";
        }
    });
    
    document.getElementById("prompt-examples-toggle")?.addEventListener("click", function() {
        const section = els.promptExamplesSection;
        const icon = this.querySelector(".material-symbols-outlined");
        if (section) {
            section.classList.toggle("hidden");
            icon.textContent = section.classList.contains("hidden") ? "keyboard_arrow_down" : "keyboard_arrow_up";
        }
    });
    
    // Temperature slider display update
    els.customPromptTemperature?.addEventListener("input", function() {
        document.getElementById("temperature-value").textContent = this.value;
    });

    // Placeholder insertion button
    document.getElementById("insert-input-placeholder-btn")?.addEventListener("click", () => {
        insertPlaceholderAtCursor(els.customPromptInstruction, "{{INPUT}}");
    });

    // Add example button
    els.addPromptExampleBtn?.addEventListener("click", () => {
        UI.addPromptExample();
    });

    // Field Builder Listeners
    document.getElementById("add-schema-field-btn")?.addEventListener("click", () => {
        UI.addSchemaField();
    });

    document.getElementById("toggle-advanced-schema-btn")?.addEventListener("click", () => {
        const container = document.getElementById("advanced-schema-container");
        if (container) {
            container.classList.toggle("hidden");
        }
    });

    // Schema validation
    document.getElementById("validate-schema-btn")?.addEventListener("click", () => {
        const schemaText = els.customPromptSchema.value.trim();
        const resultEl = els.schemaValidationResult;
        if (!resultEl) return;
        
        if (!schemaText) {
            resultEl.textContent = "No schema to validate";
            resultEl.className = "mt-2 mono-font text-[9px] opacity-50";
            resultEl.classList.remove("hidden");
            return;
        }
        
        try {
            JSON.parse(schemaText);
            resultEl.textContent = "✓ Schema is valid JSON";
            resultEl.className = "mt-2 mono-font text-[9px] text-green-400";
            resultEl.classList.remove("hidden");
        } catch (e) {
            resultEl.textContent = "✗ Invalid JSON: " + e.message;
            resultEl.className = "mt-2 mono-font text-[9px] text-red-400";
            resultEl.classList.remove("hidden");
        }
    });
    
    // Save custom prompt
    els.saveCustomPromptBtn?.addEventListener("click", async () => {
        const name = els.customPromptName.value.trim();
        const instruction = els.customPromptInstruction.value.trim();

        console.log("[saveCustomPrompt] Raw values - name:", name, "instruction length:", instruction?.length);
        console.log("[saveCustomPrompt] Element values:", {
            nameVal: els.customPromptName.value,
            instructionVal: els.customPromptInstruction.value
        });

        if (!name || !instruction) {
            UI.setStatus("Name and instruction are required", true);
            return;
        }

        // Generate a prompt_id from the name if creating new
        const editingId = State.get("editingPromptId");
        const promptId = editingId || name.toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 30);
        
        console.log("[saveCustomPrompt] Generated promptId:", promptId, "from editingId:", editingId);
        
        // Parse schema if provided, prefer field builder if advanced mode is hidden
        let schema = null;
        const advancedContainer = document.getElementById("advanced-schema-container");
        const isAdvancedVisible = advancedContainer && !advancedContainer.classList.contains("hidden");

        if (isAdvancedVisible) {
            const schemaText = els.customPromptSchema.value.trim();
            if (schemaText) {
                try {
                    schema = JSON.parse(schemaText);
                } catch (e) {
                    UI.setStatus("Invalid JSON in schema", true);
                    return;
                }
            }
        } else {
            schema = UI.getSchemaFromFields();
        }

        const promptData = {
            prompt_id: promptId,
            name: name,
            description: els.customPromptDescription.value.trim(),
            schema: schema,
            prompt_text: instruction,
            examples: UI.getPromptExamples(),
            is_default: false
        };

        console.log("[saveCustomPrompt] Full promptData:", JSON.stringify(promptData, null, 2));

        try {
            const editingId = State.get("editingPromptId");
            const url = editingId ? `${Config.API_URL}/api/v1/prompts/${editingId}` : `${Config.API_URL}/api/v1/prompts`;
            const method = editingId ? "PATCH" : "POST";

            console.log("[saveCustomPrompt] Sending to:", url, "Method:", method);

            const resp = await fetch(url, {
                method: method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(promptData)
            });

            const result = await resp.json();
            console.log("[saveCustomPrompt] Response status:", resp.status, "Response:", result);

            if (result.status === "success") {
                UI.setStatus(editingId ? "Prompt updated" : "Prompt created");
                UI.closeCustomPromptModal();
                PromptsSettings.load();
            } else {
                const errorMsg = result.message || result.detail || "Unknown error";
                console.error("[saveCustomPrompt] Server error:", errorMsg);
                throw new Error(errorMsg);
            }
        } catch (e) {
            console.error("[saveCustomPrompt] Error:", e);
            UI.setStatus("Save failed: " + e.message, true);
        }
    });
    
    // Prompt test modal event listeners
    els.promptTestModalClose?.addEventListener("click", () => UI.closePromptTestModal());
    els.promptTestModalOverlay?.addEventListener("click", () => UI.closePromptTestModal());
    els.promptTestCancelBtn?.addEventListener("click", () => UI.closePromptTestModal());

    // Prompt results modal event listeners
    document.getElementById("prompt-results-modal-close")?.addEventListener("click", () => {
        document.getElementById("prompt-results-modal")?.classList.add("hidden");
    });
    document.getElementById("prompt-results-modal-overlay")?.addEventListener("click", () => {
        document.getElementById("prompt-results-modal")?.classList.add("hidden");
    });

    // Prompt test run button
    els.promptTestRunBtn?.addEventListener("click", async () => {
        const testInput = els.promptTestInput.value.trim();
        const promptId = State.get("testingPromptId");
        
        if (!testInput || !promptId) {
            UI.setStatus("No test input or prompt selected", true);
            return;
        }
        
        try {
            const formData = new FormData();
            formData.append("text", testInput);
            formData.append("prompt_id", promptId);
            formData.append("llm_provider", State.get("llmProvider") || "openrouter");

            const resp = await fetch(`${Config.API_URL}/api/v1/process_text`, {
                method: "POST",
                body: formData
            });
            
            const result = await resp.json();
            
            if (result.status === "success") {
                const output = result.data?.output || result.data?.summary || "No output generated";
                els.promptTestOutput.textContent = output;
            } else {
                throw new Error(result.message);
            }
        } catch (e) {
            els.promptTestOutput.textContent = "Error: " + e.message;
        }
    });

    els.sessionAddAllTodos?.addEventListener("click", async () => {
        const sessionId = State.get("currentSessionId");
        if (!sessionId) return;
        
        try {
            const resp = await fetch(`${Config.API_URL}/api/v1/sessions/${sessionId}`);
            const result = await resp.json();
            const session = result.data?.session;
            if (!session) return;
            
            const todos = session.generated_todos || [];
            const projectId = session.project_id;
            
            if (todos.length === 0) {
                UI.setStatus("No todos to add", true);
                return;
            }
            
            UI.setStatus(`Adding ${todos.length} todos...`);
            for (const content of todos) {
                await window.addTodoFromSession(content, projectId);
            }
            UI.setStatus(`Successfully added ${todos.length} todos`);
        } catch (e) {
            UI.setStatus("Failed to add all todos", true);
        }
    });

    els.sessionAddAllIdeas?.addEventListener("click", async () => {
        const sessionId = State.get("currentSessionId");
        if (!sessionId) return;
        
        try {
            const resp = await fetch(`${Config.API_URL}/api/v1/sessions/${sessionId}`);
            const result = await resp.json();
            const session = result.data?.session;
            if (!session) return;
            
            const ideas = session.extracted_ideas || [];
            const projectId = session.project_id;
            
            if (ideas.length === 0) {
                UI.setStatus("No ideas to add", true);
                return;
            }
            
            UI.setStatus(`Adding ${ideas.length} ideas...`);
            for (const content of ideas) {
                await window.addIdeaFromSession(content, projectId);
            }
            UI.setStatus(`Successfully added ${ideas.length} ideas`);
        } catch (e) {
            UI.setStatus("Failed to add all ideas", true);
        }
    });
    
    // Delegate event listeners for prompt card buttons (test, edit, delete, results)
    els.promptsGrid?.addEventListener("click", (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;

        const promptId = btn.dataset.promptId;
        if (!promptId) return;

        if (btn.classList.contains("prompt-test-btn")) {
            PromptsSettings.openTest(promptId);
        } else if (btn.classList.contains("prompt-edit-btn")) {
            PromptsSettings.openEdit(promptId);
        } else if (btn.classList.contains("prompt-delete-btn")) {
            PromptsSettings.delete(promptId);
        } else if (btn.classList.contains("prompt-results-btn")) {
            PromptsSettings.showResults(promptId);
        }
    });

    // Attachments page event listeners
    els.addAttachmentBtn?.addEventListener("click", () => Attachments.openAddModal());

    // Project attachments tab - add attachment button
    els.projectAddAttachmentBtn?.addEventListener("click", () => {
        // Check both selectedProjectDetailId (project detail view) and selectedProjectId (coverflow)
        const currentProjectId = State.get("selectedProjectDetailId") || State.get("selectedProjectId");
        if (currentProjectId) {
            Attachments.openAddModal(currentProjectId);
        } else {
            Attachments.openAddModal();
        }
    });

    // Attachment modal event listeners
    els.attachmentModalClose?.addEventListener("click", () => Attachments.closeAddModal());
    els.attachmentModalOverlay?.addEventListener("click", () => Attachments.closeAddModal());
    els.attachmentModalCancel?.addEventListener("click", () => Attachments.closeAddModal());
    els.attachmentModalConfirm?.addEventListener("click", () => Attachments.add());

    // Transcript Add to Session Modal event listeners
    els.transcriptAddSessionModalClose?.addEventListener("click", () => Transcripts.closeAddSessionModal());
    els.transcriptAddSessionModalOverlay?.addEventListener("click", () => Transcripts.closeAddSessionModal());
    els.transcriptAddSessionModalCancel?.addEventListener("click", () => Transcripts.closeAddSessionModal());
    els.transcriptAddSessionModalConfirm?.addEventListener("click", () => Transcripts.confirmAddSession());

    // Attachment filter change events
    els.attachmentProjectFilter?.addEventListener("change", () => Attachments.render(Attachments.allAttachments));
    els.attachmentTypeFilter?.addEventListener("change", () => Attachments.render(Attachments.allAttachments));
    
    // Delegate event listeners for attachment card delete buttons
    els.attachmentsGrid?.addEventListener("click", (e) => {
        const btn = e.target.closest(".attachment-delete-btn");
        if (!btn) return;

        const attachmentId = btn.dataset.attachmentId;
        if (attachmentId) {
            Attachments.delete(attachmentId);
        }
    });

    // Create Project Modal event listeners
    els.createProjectModalClose?.addEventListener("click", () => Projects.closeCreateModal());
    els.createProjectModalOverlay?.addEventListener("click", () => Projects.closeCreateModal());
    els.createProjectModalCancel?.addEventListener("click", () => Projects.closeCreateModal());
    els.createProjectModalConfirm?.addEventListener("click", () => Projects.createFromModal());

    // Color picker for create project modal
    els.newProjectColorPicker?.addEventListener("click", (e) => {
        const colorOption = e.target.closest(".color-option");
        if (!colorOption) return;

        // Update selected color
        const color = colorOption.dataset.color;
        if (els.newProjectColor) {
            els.newProjectColor.value = color;
            console.log("Color selected:", color);
        }

        // Update visual selection
        const colorOptions = els.newProjectColorPicker.querySelectorAll(".color-option");
        colorOptions.forEach(opt => opt.classList.remove("selected"));
        colorOption.classList.add("selected");
    });

    // Initialize first color as selected
    const firstColorOption = els.newProjectColorPicker?.querySelector(".color-option");
    if (firstColorOption) {
        firstColorOption.classList.add("selected");
    }
    
    // Color picker for edit project form
    document.getElementById("edit-project-color-picker")?.addEventListener("click", (e) => {
        const colorOption = e.target.closest(".color-option");
        if (!colorOption) return;
        
        const color = colorOption.dataset.color;
        const colorInput = document.getElementById("edit-project-color");
        if (colorInput) {
            colorInput.value = color;
        }
        
        // Update visual selection
        const colorOptions = document.querySelectorAll("#edit-project-color-picker .color-option");
        colorOptions.forEach(opt => opt.classList.remove("selected"));
        colorOption.classList.add("selected");
    });
    
    // Initialize first color as selected for edit form
    const firstEditColorOption = document.querySelector("#edit-project-color-picker .color-option");
    if (firstEditColorOption) {
        firstEditColorOption.classList.add("selected");
        const colorInput = document.getElementById("edit-project-color");
        if (colorInput) {
            colorInput.value = firstEditColorOption.dataset.color;
        }
    }

    // Projects page - New Project button
    els.addProjectNavBtn?.addEventListener("click", () => Projects.openCreateModal());

    // Quick Actions Settings
    document.getElementById("quick-actions-settings-btn")?.addEventListener("click", () => {
        QuickActionsSettings.open();
    });

    document.getElementById("quick-actions-settings-close")?.addEventListener("click", () => {
        QuickActionsSettings.close();
    });

    document.getElementById("quick-actions-settings-modal-overlay")?.addEventListener("click", () => {
        QuickActionsSettings.close();
    });

    document.getElementById("quick-actions-settings-save")?.addEventListener("click", () => {
        QuickActionsSettings.save();
    });

    document.getElementById("quick-actions-settings-reset")?.addEventListener("click", () => {
        QuickActionsSettings.reset();
    });

    // Render dashboard with configured quick actions
    renderDashboard();

    // Start live clock in system log footer
    startLogFooterClock();
    
    // Final ready signal
    UI.appendSystemLog("SYS_INIT", "SYSTEM READY // SIGNAL PATH VERIFIED [OK]");
}

// Start live clock in system log footer
function startLogFooterClock() {
    const clockEl = document.getElementById('log-footer-clock');
    if (!clockEl) return;
    
    function updateClock() {
        const now = new Date();
        const ts = `${String(now.getHours()).padStart(2,'0')}:` +
                   `${String(now.getMinutes()).padStart(2,'0')}:` +
                   `${String(now.getSeconds()).padStart(2,'0')}`;
        clockEl.textContent = ts;
    }
    
    updateClock(); // initial update
    setInterval(updateClock, 1000); // update every second
}

// Render quick actions dashboard based on user configuration
function renderDashboard() {
    const container = document.getElementById("quick-actions-container");
    if (!container) return;

    const config = QuickActionsConfig.getEnabled();
    const count = config.length;
    
    // Calculate optimal column count based on number of actions
    // Ensure actions fill the screen width perfectly
    let gridClass = "grid-cols-2"; // default for mobile
    if (count === 1) gridClass = "grid-cols-1";
    else if (count === 2) gridClass = "grid-cols-2";
    else if (count === 3) gridClass = "grid-cols-3";
    else if (count === 4) gridClass = "grid-cols-4";
    else if (count === 5) gridClass = "grid-cols-5";
    else if (count === 6) gridClass = "grid-cols-6";
    else if (count >= 7) gridClass = "grid-cols-7";
    
    container.className = `grid ${gridClass} gap-4`;
    
    container.innerHTML = config.map(action => `
        <button class="capture-mode-card quick-action-card p-6 flex flex-col gap-4 text-left opacity-60 w-full" data-mode="${action.id}" data-route="${getRouteForAction(action.id)}">
            <span class="mono-font text-[10px] text-[var(--brass)]">${action.ref}</span>
            <div><h4 class="display-font text-xl font-bold">${action.label}</h4></div>
        </button>
    `).join("");

    // Re-attach click handlers for the new cards
    attachQuickActionHandlers();
}

function getRouteForAction(id) {
    const routes = {
        record: "record",
        idea: "ideas",
        todo: "todos",
        project_note: "projects",
        attachments: "attachments",
        transcripts: "transcripts",
        prompts: "prompts"
    };
    return routes[id] || "record";
}

function attachQuickActionHandlers() {
    document.querySelectorAll(".capture-mode-card").forEach(card => {
        card.onclick = () => {
            const mode = card.dataset.mode;
            const route = card.dataset.route;

            // Special handling for record action - switch to voice mode
            if (mode === "record") {
                UI.switchInputMode("voice");
            }

            // Set capture mode
            State.set("activeCaptureMode", mode);

            // Switch to the appropriate view
            UI.switchView(route);
        };
    });
}

document.addEventListener("DOMContentLoaded", initializeApp);

// Log when app is ready
console.log("[YAP-A-TrON] Application initialized successfully");
