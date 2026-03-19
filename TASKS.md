# Task Backlog

## In Progress
(none)

## Pending
(none)

## Completed
- 2026-03-09 Initialize agent logging ecosystem
- 2026-03-09 **Transcript Management Features**:
  - Added expandable content dropdown for long transcripts (>500 chars)
  - Added "Add to Session" button with project selection modal
  - Added project filter dropdown to transcripts view
  - Backend: Updated `get_transcripts()` to include `project_name` and `has_session` flag
  - Backend: Added `create_raw_session_from_transcript()` function
  - Backend: Added `POST /api/v1/transcripts/{id}/assign-to-session` endpoint
  - Frontend: Added transcript-add-session modal HTML
  - Frontend: Updated Transcripts module with expand/collapse and session assignment logic
