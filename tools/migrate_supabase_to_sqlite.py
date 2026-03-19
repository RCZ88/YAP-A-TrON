"""
One-time migration utility: Supabase PostgREST -> local SQLite.

Usage:
  python -m tools.migrate_supabase_to_sqlite
"""
from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Dict, List
from urllib import parse, request

from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_KEY")
SQLITE_PATH = os.getenv("SQLITE_PATH") or str(BASE_DIR / "productivity.db")

TABLES = [
    "projects",
    "ideas",
    "todos",
    "transcripts",
    "session_results",
    "prompts",
    "notes",
    "tags",
]

JSON_FIELDS = {
    "ideas": {"tags"},
    "transcripts": {"segments", "metadata_json"},
    "session_results": {"key_points", "extracted_ideas", "generated_todos", "structured_data"},
    "prompts": {"schema_json"},
    "notes": {"ai_suggestions"},
}

BOOL_FIELDS = {
    "projects": {"is_active"},
    "ideas": {"is_archived"},
    "todos": {"completed"},
    "prompts": {"default_prompt"},
}


def supabase_request(table: str, params: Dict[str, str] | None = None) -> Any:
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise RuntimeError("Missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/SUPABASE_KEY")
    query = f"?{parse.urlencode(params, safe='(),.*')}" if params else ""
    url = f"{SUPABASE_URL}/rest/v1/{table}{query}"
    req = request.Request(
        url,
        headers={
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {SUPABASE_KEY}",
            "Content-Type": "application/json",
        },
        method="GET",
    )
    with request.urlopen(req) as response:
        raw = response.read().decode("utf-8")
        return json.loads(raw) if raw else []


def normalize_value(table: str, column: str, value: Any) -> Any:
    if value is None:
        return None
    if column in JSON_FIELDS.get(table, set()):
        if isinstance(value, str):
            return value
        return json.dumps(value)
    if column in BOOL_FIELDS.get(table, set()):
        return 1 if bool(value) else 0
    return value


def get_sqlite_columns(conn: sqlite3.Connection, table: str) -> List[str]:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return [row[1] for row in rows]


def import_table(conn: sqlite3.Connection, table: str, rows: List[Dict[str, Any]]) -> int:
    sqlite_columns = set(get_sqlite_columns(conn, table))
    if not sqlite_columns:
        return 0
    conn.execute(f"DELETE FROM {table}")
    inserted = 0
    for row in rows:
        columns = [c for c in row.keys() if c in sqlite_columns]
        if not columns:
            continue
        values = [normalize_value(table, c, row.get(c)) for c in columns]
        placeholders = ",".join(["?"] * len(columns))
        conn.execute(
            f"INSERT INTO {table} ({','.join(columns)}) VALUES ({placeholders})",
            tuple(values),
        )
        inserted += 1
    return inserted


def reset_sequence(conn: sqlite3.Connection, table: str) -> None:
    row = conn.execute(f"SELECT COALESCE(MAX(id), 0) FROM {table}").fetchone()
    max_id = int(row[0]) if row else 0
    conn.execute("DELETE FROM sqlite_sequence WHERE name = ?", (table,))
    if max_id > 0:
        conn.execute("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)", (table, max_id))


def main() -> None:
    from database import init_db

    init_db()
    sqlite_file = Path(SQLITE_PATH)
    sqlite_file.parent.mkdir(parents=True, exist_ok=True)

    report: Dict[str, Dict[str, int]] = {}

    with sqlite3.connect(str(sqlite_file)) as conn:
        conn.execute("PRAGMA foreign_keys = OFF")
        for table in TABLES:
            remote_rows = supabase_request(table, {"select": "*", "order": "id.asc"})
            inserted = import_table(conn, table, remote_rows)
            reset_sequence(conn, table)
            report[table] = {"source_rows": len(remote_rows), "inserted_rows": inserted}
        conn.execute("PRAGMA foreign_keys = ON")
        conn.commit()

    print("Supabase -> SQLite migration complete")
    for table in TABLES:
        item = report[table]
        print(f"- {table}: source={item['source_rows']} inserted={item['inserted_rows']}")


if __name__ == "__main__":
    main()
