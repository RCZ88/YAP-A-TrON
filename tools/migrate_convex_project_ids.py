"""
Migration script: Fix Convex project_id references.

Convex data has project_id stored as legacy SQLite integers (e.g., 6, 7)
but queries use Convex string _ids (e.g., "k17ew53vdv1q13gx6etz4jpqan828ww7").

This script updates all project_id references to use Convex _ids.

Usage:
  python -m tools.migrate_convex_project_ids
"""
from __future__ import annotations

import os
from dotenv import load_dotenv
from convex import ConvexClient

BASE_DIR = __import__('pathlib').Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")

CONVEX_URL = os.getenv("CONVEX_URL")
if not CONVEX_URL:
    raise RuntimeError("Missing CONVEX_URL in .env")

print(f"Connecting to Convex: {CONVEX_URL[:50]}...")
client = ConvexClient(CONVEX_URL)

# Step 1: Build mapping from legacy_id to Convex _id
print("\n=== Building legacy_id -> _id mapping ===")
projects = client.query("projects:getProjects", {"active_only": False})
legacy_to_convex_id = {}
for p in projects:
    legacy_id = p.get("legacy_id")
    if legacy_id is not None:
        # Convex stores numbers as float, convert to int for comparison
        legacy_int = int(legacy_id)
        legacy_to_convex_id[legacy_int] = p["_id"]
        print(f"  legacy_id={legacy_int} -> _id={p['_id']} ({p['name']})")

print(f"\nTotal project mappings: {len(legacy_to_convex_id)}")

# Step 2: Update transcripts with numeric project_id
print("\n=== Updating transcripts ===")
transcripts = client.query("transcripts:getTranscripts", {"limit": 1000})
updated_transcripts = 0
skipped_transcripts = 0

for t in transcripts:
    project_id = t.get("project_id")
    
    # Skip if no project_id or already a string (Convex _id)
    if project_id is None:
        skipped_transcripts += 1
        continue
    if isinstance(project_id, str):
        skipped_transcripts += 1
        continue
    
    # Convert legacy integer to Convex _id
    legacy_int = int(project_id)
    convex_id = legacy_to_convex_id.get(legacy_int)
    
    if convex_id:
        # Update the transcript
        client.mutation("transcripts:updateTranscript", {
            "transcript_id": t["_id"],
            "project_id": convex_id
        })
        print(f"  Transcript {t['_id'][:20]}... project_id: {legacy_int} -> {convex_id[:20]}...")
        updated_transcripts += 1
    else:
        print(f"  WARNING: Transcript {t['_id'][:20]}... has unknown legacy_id={legacy_int}")

print(f"\nTranscripts updated: {updated_transcripts}, skipped: {skipped_transcripts}")

# Step 3: Update session_results with numeric project_id
print("\n=== Updating session_results ===")
sessions = client.query("session_results:getSessionResults", {"limit": 1000})
updated_sessions = 0
skipped_sessions = 0

for s in sessions:
    project_id = s.get("project_id")
    
    # Skip if no project_id or already a string (Convex _id)
    if project_id is None:
        skipped_sessions += 1
        continue
    if isinstance(project_id, str):
        skipped_sessions += 1
        continue
    
    # Convert legacy integer to Convex _id
    legacy_int = int(project_id)
    convex_id = legacy_to_convex_id.get(legacy_int)
    
    if convex_id:
        # Update the session result
        client.mutation("session_results:updateSessionResult", {
            "session_id": s["_id"],
            "data": {"project_id": convex_id}
        })
        print(f"  Session {s['_id'][:20]}... project_id: {legacy_int} -> {convex_id[:20]}...")
        updated_sessions += 1
    else:
        print(f"  WARNING: Session {s['_id'][:20]}... has unknown legacy_id={legacy_int}")

print(f"\nSession results updated: {updated_sessions}, skipped: {skipped_sessions}")

# Step 4: Update ideas with numeric project_id
print("\n=== Updating ideas ===")
ideas = client.query("ideas:getIdeas", {"archived": False})
updated_ideas = 0
skipped_ideas = 0

for i in ideas:
    project_id = i.get("project_id")
    
    # Skip if no project_id or already a string (Convex _id)
    if project_id is None:
        skipped_ideas += 1
        continue
    if isinstance(project_id, str):
        skipped_ideas += 1
        continue
    
    # Convert legacy integer to Convex _id
    legacy_int = int(project_id)
    convex_id = legacy_to_convex_id.get(legacy_int)
    
    if convex_id:
        # Update the idea
        client.mutation("ideas:updateIdea", {
            "idea_id": i["_id"],
            "content": i["content"],  # Required field
            "tags": i.get("tags", []),
            "project_id": convex_id
        })
        print(f"  Idea {i['_id'][:20]}... project_id: {legacy_int} -> {convex_id[:20]}...")
        updated_ideas += 1
    else:
        print(f"  WARNING: Idea {i['_id'][:20]}... has unknown legacy_id={legacy_int}")

print(f"\nIdeas updated: {updated_ideas}, skipped: {skipped_ideas}")

# Step 5: Update todos with numeric project_id
print("\n=== Updating todos ===")
todos = client.query("todos:getTodos", {})
updated_todos = 0
skipped_todos = 0

for t in todos:
    project_id = t.get("project_id")
    
    # Skip if no project_id or already a string (Convex _id)
    if project_id is None:
        skipped_todos += 1
        continue
    if isinstance(project_id, str):
        skipped_todos += 1
        continue
    
    # Convert legacy integer to Convex _id
    legacy_int = int(project_id)
    convex_id = legacy_to_convex_id.get(legacy_int)
    
    if convex_id:
        # Update the todo
        client.mutation("todos:updateTodo", {
            "todo_id": t["_id"],
            "content": t["content"],  # Required field
            "priority": t.get("priority", "medium"),
            "completed": t.get("completed", False),
            "project_id": convex_id
        })
        print(f"  Todo {t['_id'][:20]}... project_id: {legacy_int} -> {convex_id[:20]}...")
        updated_todos += 1
    else:
        print(f"  WARNING: Todo {t['_id'][:20]}... has unknown legacy_id={legacy_int}")

print(f"\nTodos updated: {updated_todos}, skipped: {skipped_todos}")

print("\n=== Migration Complete ===")
print(f"Total updates:")
print(f"  Transcripts: {updated_transcripts}")
print(f"  Session results: {updated_sessions}")
print(f"  Ideas: {updated_ideas}")
print(f"  Todos: {updated_todos}")
print(f"\nYou may need to re-deploy Convex functions if schema was updated.")
