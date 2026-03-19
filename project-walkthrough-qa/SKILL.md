---
name: project-walkthrough-qa
description: Perform a comprehensive project-wide walkthrough to ensure functionality, high-quality user experience (UX), and robustness across edge cases. Use this skill when the user asks for a "full check," "QA audit," or "walkthrough" of the project's features and overall quality.
---

# Project Walkthrough & QA Audit

This skill provides a structured workflow to audit the entire project for quality, usability, and technical integrity.

## Workflow

To perform a thorough audit, follow these steps in order:

### 1. Pre-Check: System Audit
Validate the environment before testing features.
- Check `.env` for required keys (OpenAI, Groq, etc.).
- Verify database connectivity (SQLite `productivity.db`).
- Check dependencies: `pip install -r requirements.txt` and `npm install`.

### 2. Functional Walkthrough
Execute the core user loop and verify each component:
1. **Audio Recording**: Start and stop recording. Verify `.wav` file creation.
2. **Transcription**: Pass the recording to Whisper. Confirm text output.
3. **LLM Processing**: Send transcription to the LLM (OpenAI/Groq). Verify the structured response (summary, action items).
4. **Data Persistence**: Ensure the results are saved correctly in the SQLite database.
5. **Frontend/API Link**: Verify the frontend correctly displays the state and final results.

### 3. UX & Quality of Life (QoL) Review
Evaluate the application from a user's perspective:
- **Responsiveness**: Is there immediate feedback for long-running tasks (e.g., loading spinners)?
- **Clarity**: Are labels, buttons, and output text clear and professional?
- **Friction**: Identify any steps that feel clunky or unnecessary.

### 4. Edge Case Stress Test
Attempt to "break" the app with these scenarios:
- **Micro-recordings**: Test with < 1 second of audio.
- **Empty input**: Try to process without a recording.
- **API Timeout**: Simulate a network failure during transcription.
- **Duplicate triggers**: Click "Stop Recording" or "Process" multiple times rapidly.

## Guidelines
- **Always refer to the [qa-checklist.md](references/qa-checklist.md)** for a detailed list of points to verify.
- **Create reproduction scripts** for any bugs found during the audit.
- **Document findings** in a structured QA report if requested.

## Resources
- **references/qa-checklist.md**: The master list of items to verify during the walkthrough.
