# Convex Database Migration Guide

This document describes the migration from SQLite to Convex for the YAP-A-TrON project.

## Migration Status: COMPLETE ✅

All data has been successfully migrated to Convex:
- **3** projects
- **5** ideas  
- **26** todos
- **29** transcripts
- **25** session results
- **1** prompt

## Architecture Overview

### Before (SQLite)
- Local file-based database (`productivity.db`)
- Direct SQL queries via `database_sqlite.py`
- No real-time sync
- Single-device access

### After (Convex)
- Cloud-hosted database with real-time sync
- Backend functions in `convex/*.ts`
- Python client via `database_convex.py`
- Multi-device access, automatic sync

## Files Created/Modified

### New Files
```
convex/
├── schema.ts              # Database schema definition
├── projects.ts            # Project CRUD functions
├── ideas.ts               # Idea CRUD functions
├── todos.ts               # Todo CRUD functions
├── transcripts.ts         # Transcript CRUD functions
├── session_results.ts     # Session result CRUD functions
├── prompts.ts             # Prompt CRUD functions
└── notes.ts               # Notes & tags CRUD functions

tools/
└── migrate_sqlite_to_convex.py  # Data migration script

database_convex.py       # Convex client wrapper
```

### Modified Files
```
database.py              # Now a smart wrapper (auto-selects Convex/SQLite)
database_sqlite.py       # Renamed from original database.py
requirements.txt         # Added convex>=1.0.0
```

## Migration Steps

### Step 1: Install Dependencies

```bash
# Install Python Convex client
pip install -r requirements.txt
```

### Step 2: Login to Convex

```bash
npx convex login
```

### Step 3: Initialize Convex Project

```bash
npx convex dev
```

This will:
- Create a `convex/` deployment in your account
- Generate `_generated/` files with type-safe clients
- Provide a deployment URL

### Step 4: Configure Environment

Add the Convex URL to your `.env` file:

```env
CONVEX_URL=https://your-deployment-name.convex.cloud
```

### Step 5: Export SQLite Data

Run the migration script to export your data:

```bash
python tools/migrate_sqlite_to_convex.py
```

This creates JSONL files in `convex/imports/`:
- `projects.jsonl`
- `ideas.jsonl`
- `todos.jsonl`
- `notes.jsonl`
- `tags.jsonl`
- `transcripts.jsonl`
- `session_results.jsonl`
- `prompts.jsonl`

### Step 6: Import Data into Convex

With `npx convex dev` running in a separate terminal, import each table:

```bash
npx convex import --table projects convex/imports/projects.jsonl
npx convex import --table ideas convex/imports/ideas.jsonl
npx convex import --table todos convex/imports/todos.jsonl
npx convex import --table notes convex/imports/notes.jsonl
npx convex import --table tags convex/imports/tags.jsonl
npx convex import --table transcripts convex/imports/transcripts.jsonl
npx convex import --table session_results convex/imports/session_results.jsonl
npx convex import --table prompts convex/imports/prompts.jsonl
```

### Step 7: Test the Application

Start the FastAPI backend:

```bash
python -m uvicorn app_api:app --host 127.0.0.1 --port 8002
```

Or start the Electron app:

```bash
npm run electron:start
```

### Step 8: Verify Data Integrity

1. Check that all projects appear in the cover-flow selector
2. Verify ideas, todos, and sessions are visible
3. Test creating new items and confirm they sync
4. Check the Convex dashboard for your deployment

## Fallback to SQLite

If you need to revert to SQLite:

1. Remove or comment out `CONVEX_URL` in `.env`
2. The application will automatically use `database_sqlite.py`

## API Compatibility

All existing API endpoints remain unchanged. The `database.py` wrapper automatically routes calls to either Convex or SQLite based on the `CONVEX_URL` environment variable.

## Benefits of Convex

- **Real-time sync**: Changes propagate instantly across all clients
- **Cloud backup**: Your data is automatically backed up
- **Multi-device**: Access your workspace from anywhere
- **Type safety**: Generated TypeScript types for all functions
- **Built-in caching**: Automatic optimization of queries
- **Scalability**: Grows with your usage

## Troubleshooting

### "Module not found: convex"
```bash
pip install convex
```

### "CONVEX_URL not set"
Ensure your `.env` file contains the correct URL from `npx convex dev`

### Import fails with schema errors
Make sure `npx convex dev` has generated the `_generated/` files before importing

### Data not syncing
Check that:
1. `CONVEX_URL` is set in `.env`
2. `npx convex dev` is running
3. Your internet connection is active

## Next Steps

After successful migration:

1. **Backup**: Your data is now in the cloud, but consider exporting regularly
2. **Deploy**: Use `npx convex deploy` for production deployment
3. **Optimize**: Add indexes for frequently queried fields
4. **Monitor**: Use the Convex dashboard to track usage and performance
