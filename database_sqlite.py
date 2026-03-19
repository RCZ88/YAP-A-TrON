"""
SQLite-backed data layer for ideas, todos, projects, notes, tags, transcripts, and session results.
Local-first storage intended for desktop/offline usage.
"""
from __future__ import annotations

import json
import logging
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

SQLITE_PATH = os.getenv("SQLITE_PATH") or os.path.join(BASE_DIR, "productivity.db")
logger = logging.getLogger(__name__)


def _utc_now_iso() -> str:
    return datetime.utcnow().isoformat()


def _db_path() -> Path:
    return Path(SQLITE_PATH)


def _json_dumps(value: Any) -> str:
    return json.dumps(value if value is not None else [])


def _json_loads(value: Any, fallback: Any) -> Any:
    if value is None:
        return fallback
    if isinstance(value, (list, dict)):
        return value
    if isinstance(value, str):
        try:
            return json.loads(value)
        except Exception:
            return fallback
    return fallback


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    item = dict(row)
    json_array_fields = {"tags", "segments", "key_points", "extracted_ideas", "generated_todos", "ai_suggestions", "links", "examples_json"}
    json_object_fields = {"metadata_json", "structured_data"}
    for field in json_array_fields:
        if field in item:
            item[field] = _json_loads(item[field], [])
    for field in json_object_fields:
        if field in item:
            item[field] = _json_loads(item[field], {})

    if "completed" in item:
        item["completed"] = bool(item["completed"])
    if "is_archived" in item:
        item["is_archived"] = bool(item["is_archived"])
    if "is_active" in item:
        item["is_active"] = bool(item["is_active"])
    if "default_prompt" in item:
        item["default_prompt"] = bool(item["default_prompt"])
    return item


def _connect() -> sqlite3.Connection:
    db_file = _db_path()
    db_file.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_file))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def _column_exists(conn: sqlite3.Connection, table: str, column: str) -> bool:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return any(row["name"] == column for row in rows)


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, ddl_suffix: str) -> None:
    if not _column_exists(conn, table, column):
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl_suffix}")


def init_db() -> None:
    with _connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                color TEXT DEFAULT '#6366f1',
                links TEXT NOT NULL DEFAULT '[]'
            );

            CREATE TABLE IF NOT EXISTS ideas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                content TEXT NOT NULL,
                tags TEXT NOT NULL DEFAULT '[]',
                is_archived INTEGER NOT NULL DEFAULT 0,
                project_id INTEGER NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS todos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                content TEXT NOT NULL,
                priority TEXT NOT NULL DEFAULT 'medium',
                completed INTEGER NOT NULL DEFAULT 0,
                project_id INTEGER NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                content TEXT NOT NULL,
                transcript_id INTEGER NULL,
                ai_suggestions TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                project_id INTEGER NULL,
                FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS tags (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                color TEXT NOT NULL DEFAULT '#6366f1',
                uses_count INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS transcripts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                audio_path TEXT NOT NULL,
                text TEXT NOT NULL,
                segments TEXT NOT NULL DEFAULT '[]',
                metadata_json TEXT NOT NULL DEFAULT '{}',
                project_id INTEGER NULL,
                capture_mode TEXT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS session_results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NULL,
                transcript_id INTEGER NOT NULL,
                main_goal TEXT NOT NULL DEFAULT '',
                summary_human TEXT NOT NULL DEFAULT '',
                key_points TEXT NOT NULL DEFAULT '[]',
                extracted_ideas TEXT NOT NULL DEFAULT '[]',
                generated_todos TEXT NOT NULL DEFAULT '[]',
                structured_data TEXT NOT NULL DEFAULT '{}',
                confidence_overall REAL NULL,
                capture_mode TEXT NULL,
                prompt_id TEXT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL,
                FOREIGN KEY(transcript_id) REFERENCES transcripts(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS prompts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                prompt_id TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                prompt_text TEXT DEFAULT '',
                schema_json TEXT NOT NULL DEFAULT '{}',
                examples_json TEXT NOT NULL DEFAULT '[]',
                default_prompt INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            """
        )

        # In-place upgrades for pre-existing local DB files with older schemas.
        _ensure_column(conn, "projects", "description", "TEXT DEFAULT ''")
        _ensure_column(conn, "projects", "is_active", "INTEGER NOT NULL DEFAULT 1")
        _ensure_column(conn, "projects", "color", "TEXT DEFAULT '#6366f1'")
        _ensure_column(conn, "projects", "links", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "projects", "created_at", "TEXT NOT NULL DEFAULT ''")

        _ensure_column(conn, "ideas", "tags", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "ideas", "is_archived", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "ideas", "project_id", "INTEGER NULL")
        _ensure_column(conn, "ideas", "created_at", "TEXT NOT NULL DEFAULT ''")

        _ensure_column(conn, "todos", "priority", "TEXT NOT NULL DEFAULT 'medium'")
        _ensure_column(conn, "todos", "completed", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "todos", "project_id", "INTEGER NULL")
        _ensure_column(conn, "todos", "created_at", "TEXT NOT NULL DEFAULT ''")

        _ensure_column(conn, "notes", "transcript_id", "INTEGER NULL")
        _ensure_column(conn, "notes", "ai_suggestions", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "notes", "project_id", "INTEGER NULL")
        _ensure_column(conn, "notes", "created_at", "TEXT NOT NULL DEFAULT ''")

        _ensure_column(conn, "transcripts", "segments", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "transcripts", "metadata_json", "TEXT NOT NULL DEFAULT '{}'")
        _ensure_column(conn, "transcripts", "project_id", "INTEGER NULL")
        _ensure_column(conn, "transcripts", "capture_mode", "TEXT NULL")
        _ensure_column(conn, "transcripts", "created_at", "TEXT NOT NULL DEFAULT ''")

        _ensure_column(conn, "session_results", "project_id", "INTEGER NULL")
        _ensure_column(conn, "session_results", "transcript_id", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "session_results", "main_goal", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "session_results", "summary_human", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "session_results", "key_points", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "session_results", "extracted_ideas", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "session_results", "generated_todos", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "session_results", "structured_data", "TEXT NOT NULL DEFAULT '{}'")
        _ensure_column(conn, "session_results", "confidence_overall", "REAL NULL")
        _ensure_column(conn, "session_results", "capture_mode", "TEXT NULL")
        _ensure_column(conn, "session_results", "prompt_id", "TEXT NULL")
        _ensure_column(conn, "session_results", "created_at", "TEXT NOT NULL DEFAULT ''")

        _ensure_column(conn, "prompts", "prompt_id", "TEXT")
        _ensure_column(conn, "prompts", "name", "TEXT")
        _ensure_column(conn, "prompts", "description", "TEXT DEFAULT ''")
        _ensure_column(conn, "prompts", "prompt_text", "TEXT DEFAULT ''")
        _ensure_column(conn, "prompts", "schema_json", "TEXT NOT NULL DEFAULT '{}'")
        _ensure_column(conn, "prompts", "examples_json", "TEXT NOT NULL DEFAULT '[]'")
        _ensure_column(conn, "prompts", "default_prompt", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "prompts", "created_at", "TEXT NOT NULL DEFAULT ''")

        conn.execute("CREATE INDEX IF NOT EXISTS idx_ideas_project_created ON ideas(project_id, created_at DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_todos_project_completed ON todos(project_id, completed, created_at DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_transcripts_project_created ON transcripts(project_id, created_at DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_project_created ON session_results(project_id, created_at DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_transcript ON session_results(transcript_id)")


def _execute_insert(conn: sqlite3.Connection, query: str, values: tuple) -> int:
    cur = conn.execute(query, values)
    return int(cur.lastrowid)


# ============== IDEAS ==============
def create_idea(content: str, tags: Optional[List[str]] = None, project_id: Optional[int] = None) -> int:
    with _connect() as conn:
        return _execute_insert(
            conn,
            "INSERT INTO ideas (content, tags, project_id, created_at) VALUES (?, ?, ?, ?)",
            (content, _json_dumps(tags or []), project_id, _utc_now_iso()),
        )


def get_ideas(archived: bool = False, project_id: Optional[int] = None) -> List[Dict[str, Any]]:
    query = "SELECT * FROM ideas WHERE is_archived = ?"
    params: List[Any] = [1 if archived else 0]
    if project_id is not None:
        query += " AND project_id = ?"
        params.append(project_id)
    query += " ORDER BY datetime(created_at) DESC"
    with _connect() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
    return [_row_to_dict(row) for row in rows]


def update_idea(idea_id: int, content: Optional[str] = None, tags: Optional[List[str]] = None) -> bool:
    fields: List[str] = []
    values: List[Any] = []
    if content is not None:
        fields.append("content = ?")
        values.append(content)
    if tags is not None:
        fields.append("tags = ?")
        values.append(_json_dumps(tags))
    if not fields:
        return False
    values.append(idea_id)
    with _connect() as conn:
        conn.execute(f"UPDATE ideas SET {', '.join(fields)} WHERE id = ?", tuple(values))
    return True


def delete_idea(idea_id: int) -> bool:
    with _connect() as conn:
        conn.execute("DELETE FROM ideas WHERE id = ?", (idea_id,))
    return True


# ============== TODOS ==============
def create_todo(content: str, priority: str = "medium", project_id: Optional[int] = None) -> int:
    with _connect() as conn:
        return _execute_insert(
            conn,
            "INSERT INTO todos (content, priority, project_id, created_at) VALUES (?, ?, ?, ?)",
            (content, priority, project_id, _utc_now_iso()),
        )


def get_todos(project_id: Optional[int] = None, completed: Optional[bool] = None) -> List[Dict[str, Any]]:
    query = "SELECT * FROM todos WHERE 1=1"
    params: List[Any] = []
    if project_id is not None:
        query += " AND project_id = ?"
        params.append(project_id)
    if completed is not None:
        query += " AND completed = ?"
        params.append(1 if completed else 0)
    query += " ORDER BY datetime(created_at) DESC"
    with _connect() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
    return [_row_to_dict(row) for row in rows]


def update_todo(
    todo_id: int,
    content: Optional[str] = None,
    completed: Optional[bool] = None,
    priority: Optional[str] = None,
) -> bool:
    fields: List[str] = []
    values: List[Any] = []
    if content is not None:
        fields.append("content = ?")
        values.append(content)
    if completed is not None:
        fields.append("completed = ?")
        values.append(1 if completed else 0)
    if priority is not None:
        fields.append("priority = ?")
        values.append(priority)
    if not fields:
        return False
    values.append(todo_id)
    with _connect() as conn:
        conn.execute(f"UPDATE todos SET {', '.join(fields)} WHERE id = ?", tuple(values))
    return True


def toggle_todo(todo_id: int) -> bool:
    with _connect() as conn:
        row = conn.execute("SELECT completed FROM todos WHERE id = ?", (todo_id,)).fetchone()
        if not row:
            return False
        new_status = 0 if bool(row["completed"]) else 1
        conn.execute("UPDATE todos SET completed = ? WHERE id = ?", (new_status, todo_id))
    return True


def delete_todo(todo_id: int) -> bool:
    with _connect() as conn:
        conn.execute("DELETE FROM todos WHERE id = ?", (todo_id,))
    return True


# ============== PROJECTS ==============
def create_project(name: str, description: str = "", color: str = "#6366f1", links: Optional[List[Dict[str, Any]]] = None) -> int:
    with _connect() as conn:
        return _execute_insert(
            conn,
            "INSERT INTO projects (name, description, created_at, is_active, color, links) VALUES (?, ?, ?, 1, ?, ?)",
            (name, description, _utc_now_iso(), color, _json_dumps(links or [])),
        )


def get_projects(active_only: bool = False) -> List[Dict[str, Any]]:
    query = "SELECT * FROM projects"
    params: List[Any] = []
    if active_only:
        query += " WHERE is_active = 1"
    query += " ORDER BY datetime(created_at) DESC"
    with _connect() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_project(project_id: int) -> Optional[Dict[str, Any]]:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ? LIMIT 1", (project_id,)).fetchone()
    return _row_to_dict(row) if row else None


def delete_project(project_id: int) -> bool:
    with _connect() as conn:
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    return True


def update_project(
    project_id: int,
    name: Optional[str] = None,
    description: Optional[str] = None,
    color: Optional[str] = None,
    is_active: Optional[bool] = None,
    links: Optional[List[Dict[str, Any]]] = None,
) -> bool:
    fields: List[str] = []
    values: List[Any] = []
    if name is not None:
        fields.append("name = ?")
        values.append(name)
    if description is not None:
        fields.append("description = ?")
        values.append(description)
    if color is not None:
        fields.append("color = ?")
        values.append(color)
    if is_active is not None:
        fields.append("is_active = ?")
        values.append(1 if is_active else 0)
    if links is not None:
        fields.append("links = ?")
        values.append(_json_dumps(links))
    if not fields:
        return False
    values.append(project_id)
    with _connect() as conn:
        conn.execute(f"UPDATE projects SET {', '.join(fields)} WHERE id = ?", tuple(values))
    return True


# ============== NOTES ==============
def create_note(content: str, transcript_id: Optional[int] = None, project_id: Optional[int] = None) -> int:
    with _connect() as conn:
        return _execute_insert(
            conn,
            "INSERT INTO notes (content, transcript_id, ai_suggestions, created_at, project_id) VALUES (?, ?, ?, ?, ?)",
            (content, transcript_id, _json_dumps([]), _utc_now_iso(), project_id),
        )


def get_notes(project_id: Optional[int] = None) -> List[Dict[str, Any]]:
    query = "SELECT * FROM notes"
    params: List[Any] = []
    if project_id is not None:
        query += " WHERE project_id = ?"
        params.append(project_id)
    query += " ORDER BY datetime(created_at) DESC"
    with _connect() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
    return [_row_to_dict(row) for row in rows]


# ============== TAGS ==============
def get_all_tags() -> List[Dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM tags ORDER BY uses_count DESC, name ASC").fetchall()
    return [_row_to_dict(row) for row in rows]


def create_tag(name: str, color: str = "#6366f1") -> bool:
    with _connect() as conn:
        existing = conn.execute("SELECT id FROM tags WHERE name = ? LIMIT 1", (name,)).fetchone()
        if existing:
            return False
        conn.execute("INSERT INTO tags (name, color, uses_count) VALUES (?, ?, 1)", (name, color))
    return True


# ============== TRANSCRIPTS ==============
def save_transcript(
    audio_path: str,
    text: str,
    segments: List[Dict[str, Any]],
    metadata: Optional[Dict[str, Any]] = None,
    project_id: Optional[int] = None,
    capture_mode: Optional[str] = None,
) -> int:
    with _connect() as conn:
        return _execute_insert(
            conn,
            """
            INSERT INTO transcripts (audio_path, text, segments, metadata_json, project_id, capture_mode, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (audio_path, text, _json_dumps(segments or []), _json_dumps(metadata or {}), project_id, capture_mode, _utc_now_iso()),
        )


def get_transcripts(limit: int = 50, project_id: Optional[int] = None) -> List[Dict[str, Any]]:
    """Get transcripts with optional project filter, including session and project info."""
    query = """
        SELECT t.*, 
               p.name as project_name,
               CASE WHEN sr.id IS NOT NULL THEN 1 ELSE 0 END as has_session
        FROM transcripts t
        LEFT JOIN projects p ON t.project_id = p.id
        LEFT JOIN session_results sr ON t.id = sr.transcript_id
    """
    params: List[Any] = []
    where_clauses = []
    
    if project_id is not None:
        where_clauses.append("t.project_id = ?")
        params.append(project_id)
    
    if where_clauses:
        query += " WHERE " + " AND ".join(where_clauses)
    
    query += " ORDER BY datetime(t.created_at) DESC LIMIT ?"
    params.append(limit)
    
    with _connect() as conn:
        rows = conn.execute(query, tuple(params)).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_transcript(transcript_id: int) -> Optional[Dict[str, Any]]:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM transcripts WHERE id = ? LIMIT 1", (transcript_id,)).fetchone()
    return _row_to_dict(row) if row else None


def delete_transcript(transcript_id: int) -> bool:
    """Delete a single transcript by ID."""
    with _connect() as conn:
        cursor = conn.execute("DELETE FROM transcripts WHERE id = ?", (transcript_id,))
        return cursor.rowcount > 0


def delete_transcripts_batch(transcript_ids: List[int]) -> int:
    """Delete multiple transcripts by ID. Returns count of deleted records."""
    if not transcript_ids:
        return 0
    with _connect() as conn:
        placeholders = ','.join('?' * len(transcript_ids))
        cursor = conn.execute(f"DELETE FROM transcripts WHERE id IN ({placeholders})", transcript_ids)
        return cursor.rowcount


# ============== SESSION RESULTS ==============
def save_session_result(
    project_id: Optional[int],
    transcript_id: int,
    main_goal: str,
    summary_human: str,
    key_points: List[str],
    extracted_ideas: List[str],
    generated_todos: List[str],
    structured_data: Dict[str, Any],
    confidence_overall: Optional[float] = None,
    capture_mode: Optional[str] = None,
    prompt_id: Optional[str] = None,
) -> Optional[int]:
    with _connect() as conn:
        return _execute_insert(
            conn,
            """
            INSERT INTO session_results (
                project_id, transcript_id, main_goal, summary_human, key_points, extracted_ideas,
                generated_todos, structured_data, confidence_overall, capture_mode, prompt_id, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project_id,
                transcript_id,
                main_goal,
                summary_human,
                _json_dumps(key_points or []),
                _json_dumps(extracted_ideas or []),
                _json_dumps(generated_todos or []),
                _json_dumps(structured_data or {}),
                confidence_overall,
                capture_mode,
                prompt_id,
                _utc_now_iso(),
            ),
        )


def update_session_result(session_id: int, data: Dict[str, Any]) -> bool:
    if not data:
        return False
    fields: List[str] = []
    values: List[Any] = []
    json_array_fields = {"key_points", "extracted_ideas", "generated_todos"}
    json_object_fields = {"structured_data"}
    for key, value in data.items():
        if key in json_array_fields:
            fields.append(f"{key} = ?")
            values.append(_json_dumps(value or []))
        elif key in json_object_fields:
            fields.append(f"{key} = ?")
            values.append(_json_dumps(value or {}))
        else:
            fields.append(f"{key} = ?")
            values.append(value)
    values.append(session_id)
    with _connect() as conn:
        conn.execute(f"UPDATE session_results SET {', '.join(fields)} WHERE id = ?", tuple(values))
    return True


def get_session_result(session_id: int) -> Optional[Dict[str, Any]]:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM session_results WHERE id = ? LIMIT 1", (session_id,)).fetchone()
    return _row_to_dict(row) if row else None


def get_session_result_by_transcript(transcript_id: int) -> Optional[Dict[str, Any]]:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM session_results WHERE transcript_id = ? LIMIT 1", (transcript_id,)).fetchone()
    return _row_to_dict(row) if row else None


def get_session_results_by_project(project_id: int, limit: int = 50) -> List[Dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM session_results WHERE project_id = ? ORDER BY datetime(created_at) DESC LIMIT ?",
            (project_id, limit),
        ).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_session_results_by_prompt_id(prompt_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT * FROM session_results WHERE prompt_id = ? ORDER BY datetime(created_at) DESC LIMIT ?",
            (prompt_id, limit),
        ).fetchall()
    return [_row_to_dict(row) for row in rows]


def get_project_sessions(project_id: int, limit: int = 50) -> List[Dict[str, Any]]:
    transcripts = get_transcripts(limit=limit, project_id=project_id)
    results = get_session_results_by_project(project_id, limit=limit)
    by_transcript = {int(row["transcript_id"]): row for row in results}
    sessions: List[Dict[str, Any]] = []
    for transcript in transcripts:
        t_id = int(transcript["id"])
        result = by_transcript.get(t_id)
        sessions.append(
            {
                "transcript_id": t_id,
                "session_id": int(result["id"]) if result else None,
                "created_at": transcript.get("created_at"),
                "audio_path": transcript.get("audio_path"),
                "text_preview": (transcript.get("text") or "")[:220],
                "summary_human": result.get("summary_human") if result else None,
                "main_goal": result.get("main_goal") if result else None,
                "confidence_overall": result.get("confidence_overall") if result else None,
            }
        )
    return sessions


def create_raw_session_from_transcript(
    transcript_id: int,
    project_id: Optional[int] = None,
    capture_mode: Optional[str] = None,
) -> Optional[int]:
    """Create a minimal session result from a transcript without AI processing.
    
    This is used when a user wants to add a transcript to a project's sessions
    without re-processing it through the LLM.
    """
    # First get the transcript to get the text
    transcript = get_transcript(transcript_id)
    if not transcript:
        return None
    
    # Check if a session already exists for this transcript
    existing_session = get_session_result_by_transcript(transcript_id)
    if existing_session:
        # Session exists, just update the project assignment if provided
        if project_id is not None:
            with _connect() as conn:
                conn.execute(
                    "UPDATE session_results SET project_id = ? WHERE id = ?",
                    (project_id, int(existing_session["id"]))
                )
            return int(existing_session["id"])
        return int(existing_session["id"])
    
    # Create a minimal session with the transcript text as summary
    transcript_text = transcript.get("text", "")
    text_preview = transcript_text[:500] if len(transcript_text) > 500 else transcript_text
    
    with _connect() as conn:
        session_id = _execute_insert(
            conn,
            """
            INSERT INTO session_results (
                project_id, transcript_id, main_goal, summary_human, key_points,
                extracted_ideas, generated_todos, structured_data, capture_mode,
                prompt_id, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project_id,
                transcript_id,
                "Raw transcript - no AI processing",  # main_goal
                text_preview,  # summary_human (use text preview)
                _json_dumps([]),  # key_points
                _json_dumps([]),  # extracted_ideas
                _json_dumps([]),  # generated_todos
                _json_dumps({}),  # structured_data
                capture_mode or "manual_session",
                None,  # prompt_id (none for raw sessions)
                _utc_now_iso(),
            ),
        )
        return session_id


def assign_session_to_project(session_id: int, project_id: int) -> bool:
    session = get_session_result(session_id)
    if not session:
        return False
    transcript_id = int(session["transcript_id"])
    with _connect() as conn:
        conn.execute("UPDATE session_results SET project_id = ? WHERE id = ?", (project_id, session_id))
        conn.execute("UPDATE transcripts SET project_id = ? WHERE id = ?", (project_id, transcript_id))
    return True


def delete_session(session_id: int) -> bool:
    """Delete a session and its associated transcript."""
    session = get_session_result(session_id)
    if not session:
        return False
    transcript_id = int(session["transcript_id"])
    with _connect() as conn:
        # Delete session result first
        conn.execute("DELETE FROM session_results WHERE id = ?", (session_id,))
        # Delete associated transcript
        conn.execute("DELETE FROM transcripts WHERE id = ?", (transcript_id,))
    return True


# ============== PROMPTS ==============
def get_prompts() -> List[Dict[str, Any]]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM prompts ORDER BY id ASC").fetchall()
    return [_row_to_dict(row) for row in rows]


def get_prompt(prompt_id: str) -> Optional[Dict[str, Any]]:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM prompts WHERE prompt_id = ? LIMIT 1", (prompt_id,)).fetchone()
    return _row_to_dict(row) if row else None


def create_prompt(
    prompt_id: str,
    name: str,
    description: str,
    schema: Dict[str, Any],
    prompt_text: str = "",
    examples: Optional[List[Dict[str, str]]] = None,
    is_default: bool = False
) -> int:
    with _connect() as conn:
        if is_default:
            conn.execute("UPDATE prompts SET default_prompt = 0")
        return _execute_insert(
            conn,
            """
            INSERT INTO prompts (prompt_id, name, description, prompt_text, schema_json, examples_json, default_prompt, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (prompt_id, name, description, prompt_text, json.dumps(schema), json.dumps(examples or []), 1 if is_default else 0, _utc_now_iso()),
        )


def delete_prompt(prompt_id: str) -> bool:
    with _connect() as conn:
        conn.execute("DELETE FROM prompts WHERE prompt_id = ?", (prompt_id,))
    return True


def delete_prompts_batch(prompt_ids: List[str]) -> int:
    """Delete multiple prompts by ID. Returns count of deleted records."""
    if not prompt_ids:
        return 0
    with _connect() as conn:
        placeholders = ','.join('?' * len(prompt_ids))
        cursor = conn.execute(f"DELETE FROM prompts WHERE prompt_id IN ({placeholders})", prompt_ids)
        return cursor.rowcount


def update_prompt(
    prompt_id: str,
    name: Optional[str] = None,
    description: Optional[str] = None,
    prompt_text: Optional[str] = None,
    schema: Optional[Dict[str, Any]] = None,
    examples: Optional[List[Dict[str, str]]] = None,
    is_default: Optional[bool] = None,
) -> bool:
    fields: List[str] = []
    values: List[Any] = []
    if name is not None:
        fields.append("name = ?")
        values.append(name)
    if description is not None:
        fields.append("description = ?")
        values.append(description)
    if prompt_text is not None:
        fields.append("prompt_text = ?")
        values.append(prompt_text)
    if schema is not None:
        fields.append("schema_json = ?")
        values.append(json.dumps(schema))
    if examples is not None:
        fields.append("examples_json = ?")
        values.append(json.dumps(examples))
    if is_default is not None:
        if is_default:
            with _connect() as conn:
                conn.execute("UPDATE prompts SET default_prompt = 0")
        fields.append("default_prompt = ?")
        values.append(1 if is_default else 0)
    if not fields:
        return False
    values.append(prompt_id)
    with _connect() as conn:
        conn.execute(f"UPDATE prompts SET {', '.join(fields)} WHERE prompt_id = ?", tuple(values))
    return True
