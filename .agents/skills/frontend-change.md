# Skill: Frontend Change

The entire frontend is one file: frontend/neuroquant_live.jsx
No build step. Changes are live immediately.

Before editing:
- Read the full component you're modifying
- Identify all props it receives
- Identify all state it manages

Rules:
- Never use localStorage or sessionStorage (not supported)
- All state via useState/useReducer
- Data from backend only via the existing useWebSocket and useApi hooks
- No new CDN imports without confirming availability on cdnjs.cloudflare.com

After editing:
- Verify no syntax errors
- Confirm the component still receives the same props
- List what changed and what it now displays