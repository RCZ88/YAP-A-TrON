"""
Migration script: SQLite → Convex

This script exports data from the SQLite database and imports it into Convex.

Usage:
    python tools/migrate_sqlite_to_convex.py

Prerequisites:
    1. Run `npx convex dev` to start your Convex development deployment
    2. Make sure your .env file has the correct CONVEX_URL
    3. Backup your database before running this script
"""

import json
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load_dotenv(os.path.join(BASE_DIR, ".env"))

SQLITE_PATH = os.getenv("SQLITE_PATH") or os.path.join(BASE_DIR, "productivity.db")
CONVEX_URL = os.getenv("CONVEX_URL", "")


def _connect_sqlite():
    conn = sqlite3.connect(SQLITE_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _json_loads(value, fallback=None):
    if value is None:
        return fallback if fallback is not None else []
    if isinstance(value, (list, dict)):
        return value
    if isinstance(value, str):
        try:
            return json.loads(value)
        except Exception:
            return fallback if fallback is not None else []
    return fallback


def export_sqlite_to_jsonl():
    """Export all tables from SQLite to JSONL files."""
    conn = _connect_sqlite()
    export_dir = os.path.join(BASE_DIR, "convex", "imports")
    os.makedirs(export_dir, exist_ok=True)

    tables = [
        "projects",
        "ideas",
        "todos",
        "notes",
        "tags",
        "transcripts",
        "session_results",
        "prompts",
    ]

    print(f"Exporting SQLite data to {export_dir}...")

    for table in tables:
        rows = conn.execute(f"SELECT * FROM {table}").fetchall()
        output_file = os.path.join(export_dir, f"{table}.jsonl")

        with open(output_file, "w", encoding="utf-8") as f:
            for row in rows:
                item = dict(row)
                # Convert integer booleans to actual booleans
                if "is_active" in item:
                    item["is_active"] = bool(item["is_active"])
                if "is_archived" in item:
                    item["is_archived"] = bool(item["is_archived"])
                if "completed" in item:
                    item["completed"] = bool(item["completed"])
                if "default_prompt" in item:
                    item["default_prompt"] = bool(item["default_prompt"])

                # Parse JSON fields
                json_fields = {
                    "tags",
                    "segments",
                    "key_points",
                    "extracted_ideas",
                    "generated_todos",
                    "ai_suggestions",
                    "links",
                    "metadata_json",
                    "structured_data",
                    "schema_json",
                    "examples_json",
                }
                for field in json_fields:
                    if field in item:
                        item[field] = _json_loads(item[field], [] if field != "metadata_json" and field != "structured_data" and field != "schema_json" and field != "examples_json" else {})

                # Remove internal SQLite fields (Convex manages its own _id)
                if "_id" in item:
                    del item["_id"]
                
                # Keep original 'id' as 'legacy_id' for Convex
                if "id" in item:
                    item["legacy_id"] = item["id"]
                    del item["id"]
                
                # Remove null fields (Convex uses optional instead)
                item = {k: v for k, v in item.items() if v is not None}

                f.write(json.dumps(item) + "\n")

        print(f"  [{table}]: {len(rows)} records exported to {output_file}")

    conn.close()
    print(f"\nExport complete! Files saved to {export_dir}")
    return export_dir


def main():
    print("=" * 60)
    print("SQLite to Convex Migration Tool")
    print("=" * 60)

    if not os.path.exists(SQLITE_PATH):
        print(f"\nError: SQLite database not found at {SQLITE_PATH}")
        return

    if not CONVEX_URL:
        print("\nError: CONVEX_URL not set in .env file")
        print("  Please run `npx convex dev` and add the URL to your .env file")
        return

    print(f"\nSQLite database: {SQLITE_PATH}")
    print(f"Convex URL: {CONVEX_URL[:50]}...")

    # Step 1: Export SQLite to JSONL
    export_dir = export_sqlite_to_jsonl()

    # Step 2: Import to Convex
    print("\n" + "=" * 60)
    print("Step 2: Import data into Convex")
    print("=" * 60)
    print("\nTo import the exported data into Convex, run these commands:")
    print("-" * 60)

    tables = [
        "projects",
        "ideas",
        "todos",
        "notes",
        "tags",
        "transcripts",
        "session_results",
        "prompts",
    ]

    for table in tables:
        print(f'npx convex import --table {table} {os.path.join("convex", "imports", f"{table}.jsonl")}')

    print("-" * 60)
    print("\nNote: Run these commands after `npx convex dev` has generated the schema.")
    print("\n" + "=" * 60)
    print("Migration preparation complete!")
    print("=" * 60)


if __name__ == "__main__":
    main()
