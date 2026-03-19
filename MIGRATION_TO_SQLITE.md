# Migration to SQLite (Local-First)

## Runtime storage
The app now uses local SQLite by default.

- Default DB file: `./productivity.db`
- Override path with env var:
  - `SQLITE_PATH=/absolute/or/relative/path/to/app.db`

## One-time import from Supabase
If you want to migrate existing Supabase data into SQLite:

1. Set env vars in `.env`:
   - `SUPABASE_URL=...`
   - `SUPABASE_SERVICE_ROLE_KEY=...` (or `SUPABASE_KEY`)
2. Run:

```bash
python -m tools.migrate_supabase_to_sqlite
```

The script imports these tables:
- `projects`
- `ideas`
- `todos`
- `transcripts`
- `session_results`
- `prompts`
- `notes`
- `tags`

## Run as desktop app (Electron scaffold)

```bash
npm install
npm run electron:start
```

Electron starts the local FastAPI backend (`uvicorn app_api:app`) and opens the app at `http://127.0.0.1:8000`.
