"""
Database abstraction layer for YAP-A-TrON.

This module automatically selects the appropriate backend:
- Convex (cloud database) if CONVEX_URL is configured
- SQLite (local database) as fallback

All existing API functions are preserved for backward compatibility.
"""

import os
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

CONVEX_URL = os.getenv("CONVEX_URL", "")

# Auto-detect backend: use Convex if URL is configured, otherwise SQLite
USE_CONVEX = bool(CONVEX_URL)

# Always import init_db from SQLite (for backward compatibility)
from database_sqlite import init_db

if USE_CONVEX:
    try:
        from database_convex import (
            # Ideas
            create_idea,
            get_ideas,
            update_idea,
            delete_idea,
            # Todos
            create_todo,
            get_todos,
            update_todo,
            toggle_todo,
            delete_todo,
            # Projects
            create_project,
            get_projects,
            get_project,
            delete_project,
            update_project,
            # Notes
            create_note,
            get_notes,
            # Tags
            get_all_tags,
            create_tag,
            # Transcripts
            save_transcript,
            get_transcripts,
            get_transcript,
            delete_transcript,
            delete_transcripts_batch,
            # Session Results
            save_session_result,
            update_session_result,
            get_session_result,
            get_session_result_by_transcript,
            get_session_results_by_project,
            get_session_results_by_prompt_id,
            get_project_sessions,
            assign_session_to_project,
            delete_session,
            create_raw_session_from_transcript,
            # Prompts
            get_prompts,
            get_prompt,
            create_prompt,
            delete_prompt,
            delete_prompts_batch,
            update_prompt,
        )
    except ImportError:
        # Fallback to SQLite if Convex module not available
        from database_sqlite import (
            # Ideas
            create_idea,
            get_ideas,
            update_idea,
            delete_idea,
            # Todos
            create_todo,
            get_todos,
            update_todo,
            toggle_todo,
            delete_todo,
            # Projects
            create_project,
            get_projects,
            get_project,
            delete_project,
            update_project,
            # Notes
            create_note,
            get_notes,
            # Tags
            get_all_tags,
            create_tag,
            # Transcripts
            save_transcript,
            get_transcripts,
            get_transcript,
            delete_transcript,
            delete_transcripts_batch,
            # Session Results
            save_session_result,
            update_session_result,
            get_session_result,
            get_session_result_by_transcript,
            get_session_results_by_project,
            get_session_results_by_prompt_id,
            get_project_sessions,
            assign_session_to_project,
            delete_session,
            create_raw_session_from_transcript,
            # Prompts
            get_prompts,
            get_prompt,
            create_prompt,
            delete_prompt,
            delete_prompts_batch,
            update_prompt,
        )
        USE_CONVEX = False
else:
    from database_sqlite import (
        # Ideas
        create_idea,
        get_ideas,
        update_idea,
        delete_idea,
        # Todos
        create_todo,
        get_todos,
        update_todo,
        toggle_todo,
        delete_todo,
        # Projects
        create_project,
        get_projects,
        get_project,
        delete_project,
        update_project,
        # Notes
        create_note,
        get_notes,
        # Tags
        get_all_tags,
        create_tag,
        # Transcripts
        save_transcript,
        get_transcripts,
        get_transcript,
        delete_transcript,
        delete_transcripts_batch,
        # Session Results
        save_session_result,
        update_session_result,
        get_session_result,
        get_session_result_by_transcript,
        get_session_results_by_project,
        get_project_sessions,
        assign_session_to_project,
        delete_session,
        # Prompts
        get_prompts,
        get_prompt,
        create_prompt,
        delete_prompt,
        delete_prompts_batch,
        update_prompt,
    )

__all__ = [
    # Ideas
    "create_idea",
    "get_ideas",
    "update_idea",
    "delete_idea",
    # Todos
    "create_todo",
    "get_todos",
    "update_todo",
    "toggle_todo",
    "delete_todo",
    # Projects
    "create_project",
    "get_projects",
    "get_project",
    "delete_project",
    "update_project",
    # Notes
    "create_note",
    "get_notes",
    # Tags
    "get_all_tags",
    "create_tag",
    # Transcripts
    "save_transcript",
    "get_transcripts",
    "get_transcript",
    "delete_transcript",
    "delete_transcripts_batch",
    # Session Results
    "save_session_result",
    "update_session_result",
    "get_session_result",
    "get_session_result_by_transcript",
    "get_session_results_by_project",
    "get_session_results_by_prompt_id",
    "get_project_sessions",
    "assign_session_to_project",
    "delete_session",
    "create_raw_session_from_transcript",
    # Prompts
    "get_prompts",
    "get_prompt",
    "create_prompt",
    "delete_prompt",
    "delete_prompts_batch",
    "update_prompt",
    # Config
    "USE_CONVEX",
    # Init (SQLite only - for backward compatibility)
    "init_db",
]
