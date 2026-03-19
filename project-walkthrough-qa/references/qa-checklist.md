# QA Checklist for YAP-A-TrON

## 1. System Audit
- [ ] **Environment Check**: Are `.env` variables set? (OPENAI_API_KEY, GROQ_API_KEY, etc.)
- [ ] **Dependency Check**: Are all packages in `requirements.txt` and `package.json` installed?
- [ ] **Database Connectivity**: Can the app connect to `productivity.db` (SQLite)?
- [ ] **Port Availability**: Are the backend (FastAPI) and frontend ports available?

## 2. Core Functional Flow
- [ ] **Recording**: Does `recorder.py` start and stop correctly?
- [ ] **Transcription**: Does `transcriber.py` correctly convert audio to text using Whisper?
- [ ] **LLM Processing**: Does `request_processor.py` correctly send transcription to the LLM (e.g., Groq/OpenAI) and get a valid response?
- [ ] **API Integration**: Does the frontend communicate correctly with `app_api.py`?
- [ ] **Persistence**: Are transcriptions and summaries correctly saved in the database?

## 3. UI/UX & Quality of Life (QoL)
- [ ] **Visual Feedback**: Does the UI show "Recording...", "Transcribing...", "Processing..."?
- [ ] **Latency**: Is the response time from the LLM acceptable?
- [ ] **Error Messaging**: If an API call fails, does the user see a helpful error message?
- [ ] **Ease of Use**: Can a new user understand how to start a session within 5 seconds?
- [ ] **Result Display**: Are the results (summaries, action items) formatted clearly?

## 4. Edge Cases
- [ ] **Empty Recording**: What happens if the user stops recording after 1 second?
- [ ] **Long Recording**: Does the app handle a 5-minute recording without crashing or timing out?
- [ ] **Background Noise**: How does the transcriber handle silence or heavy background noise?
- [ ] **Network Failure**: What happens if the internet disconnects during processing?
- [ ] **Missing API Keys**: Does the app fail gracefully if a key is missing?
- [ ] **Duplicate Requests**: Can the user accidentally trigger multiple transcriptions for the same recording?

## 5. Deployment & Packaging
- [ ] **Electron Build**: Does the app work when packaged with Electron?
- [ ] **Start Scripts**: Does `start-yap-a-tron.bat` work as expected?
