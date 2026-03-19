"""
Convex-backed data layer for YAP-A-TrON.

This module provides the same API as the original SQLite-based database.py
but uses Convex as the backend storage instead.

All functions maintain backward compatibility with the existing API.
"""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime
from typing import Any, Dict, List, Optional, Union

from dotenv import load_dotenv

try:
    from convex import ConvexClient
    CONVEX_AVAILABLE = True
except ImportError:
    CONVEX_AVAILABLE = False

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

CONVEX_URL = os.getenv("CONVEX_URL", "")
logger = logging.getLogger(__name__)

# Global client instance
_client: Optional[ConvexClient] = None


def _get_client() -> Optional[ConvexClient]:
    """Get or create the Convex client instance."""
    global _client
    if not CONVEX_URL:
        return None
    if _client is None and CONVEX_AVAILABLE:
        _client = ConvexClient(CONVEX_URL)
    return _client


def _utc_now_iso() -> str:
    return datetime.utcnow().isoformat()


def _normalize_convex_item(item: Dict[str, Any]) -> Dict[str, Any]:
    """Convert Convex _id to id for API consistency."""
    if item and isinstance(item, dict) and "_id" in item:
        item["id"] = item["_id"]
    return item


def _normalize_convex_items(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Convert Convex _id to id for API consistency in lists."""
    return [_normalize_convex_item(item) for item in items]


# ============== IDEAS ==============
def create_idea(content: str, tags: Optional[List[str]] = None, project_id: Optional[str] = None, legacy_id: Optional[int] = None) -> int:
    client = _get_client()
    if client:
        args = {"content": content, "tags": tags or [], "project_id": project_id}
        if legacy_id is not None:
            args["legacy_id"] = legacy_id
        return client.mutation("ideas:createIdea", args)
    # Fallback to SQLite if Convex not configured
    from database_sqlite import create_idea as sqlite_create_idea
    return sqlite_create_idea(content, tags, project_id)


def get_ideas(archived: bool = False, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        args = {"archived": archived}
        if project_id is not None:
            args["project_id"] = project_id
        ideas = client.query("ideas:getIdeas", args)
        return _normalize_convex_items(ideas)
    from database_sqlite import get_ideas as sqlite_get_ideas
    return sqlite_get_ideas(archived, project_id)


def update_idea(idea_id: str, content: Optional[str] = None, tags: Optional[List[str]] = None, project_id: Optional[str] = None) -> bool:
    client = _get_client()
    if client:
        return client.mutation(
            "ideas:updateIdea",
            {"idea_id": idea_id, "content": content, "tags": tags, "project_id": project_id}
        )
    from database_sqlite import update_idea as sqlite_update_idea
    return sqlite_update_idea(idea_id, content, tags)


def delete_idea(idea_id: str) -> bool:
    client = _get_client()
    if client:
        return client.mutation("ideas:deleteIdea", {"idea_id": idea_id})
    from database_sqlite import delete_idea as sqlite_delete_idea
    return sqlite_delete_idea(idea_id)


# ============== TODOS ==============
def create_todo(content: str, priority: str = "medium", project_id: Optional[str] = None, legacy_id: Optional[int] = None) -> int:
    client = _get_client()
    if client:
        args = {"content": content, "priority": priority, "project_id": project_id}
        if legacy_id is not None:
            args["legacy_id"] = legacy_id
        return client.mutation("todos:createTodo", args)
    from database_sqlite import create_todo as sqlite_create_todo
    return sqlite_create_todo(content, priority, project_id)


def get_todos(project_id: Optional[str] = None, completed: Optional[bool] = None) -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        # Build args dict only with non-None values
        args = {}
        if project_id is not None:
            args["project_id"] = project_id
        if completed is not None:
            args["completed"] = completed
        todos = client.query("todos:getTodos", args)
        return _normalize_convex_items(todos)
    from database_sqlite import get_todos as sqlite_get_todos
    return sqlite_get_todos(project_id, completed)


def update_todo(
    todo_id: str,
    content: Optional[str] = None,
    completed: Optional[bool] = None,
    priority: Optional[str] = None,
    project_id: Optional[str] = None,
) -> bool:
    client = _get_client()
    if client:
        return client.mutation(
            "todos:updateTodo",
            {"todo_id": todo_id, "content": content, "completed": completed, "priority": priority, "project_id": project_id}
        )
    from database_sqlite import update_todo as sqlite_update_todo
    return sqlite_update_todo(todo_id, content, completed, priority)


def toggle_todo(todo_id: str) -> bool:
    client = _get_client()
    if client:
        return client.mutation("todos:toggleTodo", {"todo_id": todo_id})
    from database_sqlite import toggle_todo as sqlite_toggle_todo
    return sqlite_toggle_todo(todo_id)


def delete_todo(todo_id: str) -> bool:
    client = _get_client()
    if client:
        return client.mutation("todos:deleteTodo", {"todo_id": todo_id})
    from database_sqlite import delete_todo as sqlite_delete_todo
    return sqlite_delete_todo(todo_id)


# ============== PROJECTS ==============
def create_project(name: str, description: str = "", color: str = "#6366f1", links: Optional[List[Dict[str, Any]]] = None) -> int:
    client = _get_client()
    if client:
        return client.mutation(
            "projects:createProject",
            {"name": name, "description": description, "color": color, "links": links or []}
        )
    from database_sqlite import create_project as sqlite_create_project
    return sqlite_create_project(name, description, color, links)


def get_projects(active_only: bool = False) -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        projects = client.query("projects:getProjects", {"active_only": active_only})
        return _normalize_convex_items(projects)
    from database_sqlite import get_projects as sqlite_get_projects
    return sqlite_get_projects(active_only)


def get_project(project_id: str) -> Optional[Dict[str, Any]]:
    client = _get_client()
    if client:
        project = client.query("projects:getProjectById", {"_id": project_id})
        return _normalize_convex_item(project) if project else None
    from database_sqlite import get_project as sqlite_get_project
    return sqlite_get_project(project_id)


def delete_project(project_id: str) -> bool:
    client = _get_client()
    if client:
        return client.mutation("projects:deleteProjectById", {"_id": project_id})
    from database_sqlite import delete_project as sqlite_delete_project
    return sqlite_delete_project(project_id)


def update_project(
    project_id: str,
    name: Optional[str] = None,
    description: Optional[str] = None,
    color: Optional[str] = None,
    is_active: Optional[bool] = None,
    links: Optional[List[Dict[str, Any]]] = None,
) -> bool:
    client = _get_client()
    if client:
        return client.mutation(
            "projects:updateProjectById",
            {
                "_id": project_id,
                "name": name,
                "description": description,
                "color": color,
                "is_active": is_active,
                "links": links,
            }
        )
    from database_sqlite import update_project as sqlite_update_project
    return sqlite_update_project(project_id, name, description, color, is_active, links)


# ============== NOTES ==============
def create_note(content: str, transcript_id: Optional[str] = None, project_id: Optional[str] = None) -> int:
    client = _get_client()
    if client:
        return client.mutation(
            "notes:createNote",
            {"content": content, "transcript_id": transcript_id, "project_id": project_id}
        )
    from database_sqlite import create_note as sqlite_create_note
    return sqlite_create_note(content, transcript_id, project_id)


def get_notes(project_id: Optional[str] = None) -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        args = {}
        if project_id is not None:
            args["project_id"] = project_id
        notes = client.query("notes:getNotes", args)
        return _normalize_convex_items(notes)
    from database_sqlite import get_notes as sqlite_get_notes
    return sqlite_get_notes(project_id)


# ============== TAGS ==============
def get_all_tags() -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        tags = client.query("notes:getAllTags", {})
        return _normalize_convex_items(tags)
    from database_sqlite import get_all_tags as sqlite_get_all_tags
    return sqlite_get_all_tags()


def create_tag(name: str, color: str = "#6366f1") -> bool:
    client = _get_client()
    if client:
        return client.mutation("notes:createTag", {"name": name, "color": color})
    from database_sqlite import create_tag as sqlite_create_tag
    return sqlite_create_tag(name, color)


# ============== TRANSCRIPTS ==============
def save_transcript(
    audio_path: str,
    text: str,
    segments: List[Dict[str, Any]],
    metadata: Optional[Dict[str, Any]] = None,
    project_id: Optional[str] = None,
    capture_mode: Optional[str] = None,
) -> int:
    client = _get_client()
    if client:
        return client.mutation(
            "transcripts:saveTranscript",
            {
                "audio_path": audio_path,
                "text": text,
                "segments": segments,
                "metadata_json": metadata or {},
                "project_id": project_id,
                "capture_mode": capture_mode,
            }
        )
    from database_sqlite import save_transcript as sqlite_save_transcript
    return sqlite_save_transcript(audio_path, text, segments, metadata, project_id, capture_mode)


def get_transcripts(limit: int = 50, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        args = {"limit": limit}
        if project_id is not None:
            args["project_id"] = project_id
        transcripts = client.query("transcripts:getTranscripts", args)
        return _normalize_convex_items(transcripts)
    from database_sqlite import get_transcripts as sqlite_get_transcripts
    return sqlite_get_transcripts(limit, project_id)


def get_transcript(transcript_id: str) -> Optional[Dict[str, Any]]:
    client = _get_client()
    if client:
        transcript = client.query("transcripts:getTranscript", {"transcript_id": transcript_id})
        return _normalize_convex_item(transcript) if transcript else None
    from database_sqlite import get_transcript as sqlite_get_transcript
    return sqlite_get_transcript(transcript_id)


def update_transcript(transcript_id: str, project_id: Optional[str] = None) -> bool:
    client = _get_client()
    if client:
        return client.mutation(
            "transcripts:updateTranscript",
            {"transcript_id": transcript_id, "project_id": project_id}
        )
    from database_sqlite import update_transcript as sqlite_update_transcript
    return sqlite_update_transcript(transcript_id, project_id)


# ============== SESSION RESULTS ==============
def save_session_result(
    project_id: Optional[str],
    transcript_id: Union[str, int],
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
    client = _get_client()
    if client:
        return client.mutation(
            "session_results:saveSessionResult",
            {
                "project_id": project_id,
                "transcript_id": transcript_id,
                "main_goal": main_goal,
                "summary_human": summary_human,
                "key_points": key_points,
                "extracted_ideas": extracted_ideas,
                "generated_todos": generated_todos,
                "structured_data": structured_data,
                "confidence_overall": confidence_overall,
                "capture_mode": capture_mode,
                "prompt_id": prompt_id,
            }
        )
    from database_sqlite import save_session_result as sqlite_save_session_result
    return sqlite_save_session_result(
        project_id, transcript_id, main_goal, summary_human,
        key_points, extracted_ideas, generated_todos, structured_data,
        confidence_overall, capture_mode, prompt_id
    )


def update_session_result(session_id: str, data: Dict[str, Any]) -> bool:
    client = _get_client()
    if client:
        return client.mutation("session_results:updateSessionResult", {"session_id": session_id, "data": data})
    from database_sqlite import update_session_result as sqlite_update_session_result
    return sqlite_update_session_result(session_id, data)


def get_session_result(session_id: str) -> Optional[Dict[str, Any]]:
    client = _get_client()
    if client:
        result = client.query("session_results:getSessionResult", {"session_id": session_id})
        return _normalize_convex_item(result) if result else None
    from database_sqlite import get_session_result as sqlite_get_session_result
    return sqlite_get_session_result(session_id)


def get_session_result_by_transcript(transcript_id: str) -> Optional[Dict[str, Any]]:
    client = _get_client()
    if client:
        result = client.query("session_results:getSessionResultByTranscript", {"transcript_id": transcript_id})
        return _normalize_convex_item(result) if result else None
    from database_sqlite import get_session_result_by_transcript as sqlite_get_session_result_by_transcript
    return sqlite_get_session_result_by_transcript(transcript_id)


def get_session_results_by_project(project_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        args = {"project_id": project_id, "limit": limit}
        results = client.query("session_results:getSessionResults", args)
        return _normalize_convex_items(results)
    from database_sqlite import get_session_results_by_project as sqlite_get_session_results_by_project
    return sqlite_get_session_results_by_project(project_id, limit)


def get_project_sessions(project_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    # This function combines transcripts and session results
    # Keep the original logic but use Convex-backed functions
    transcripts = get_transcripts(limit=limit, project_id=project_id)
    results = get_session_results_by_project(project_id, limit=limit)
    by_transcript = {row["transcript_id"]: row for row in results}
    sessions: List[Dict[str, Any]] = []
    for transcript in transcripts:
        t_id = transcript.get("id")
        result = by_transcript.get(t_id)
        sessions.append(
            {
                "transcript_id": t_id,
                "session_id": result.get("id") if result else None,
                "created_at": transcript.get("created_at"),
                "audio_path": transcript.get("audio_path"),
                "text_preview": (transcript.get("text") or "")[:220],
                "summary_human": result.get("summary_human") if result else None,
                "main_goal": result.get("main_goal") if result else None,
                "confidence_overall": result.get("confidence_overall") if result else None,
            }
        )
    return sessions


def assign_session_to_project(session_id: str, project_id: str) -> bool:
    client = _get_client()
    if client:
        return client.mutation("session_results:assignSessionToProject", {"session_id": session_id, "project_id": project_id})
    from database_sqlite import assign_session_to_project as sqlite_assign_session_to_project
    return sqlite_assign_session_to_project(session_id, project_id)


def delete_session(session_id: str) -> bool:
    client = _get_client()
    if client:
        return client.mutation("session_results:deleteSession", {"session_id": session_id})
    from database_sqlite import delete_session as sqlite_delete_session
    return sqlite_delete_session(session_id)


# ============== PROMPTS ==============
def get_prompts() -> List[Dict[str, Any]]:
    client = _get_client()
    if client:
        prompts = client.query("prompts:getPrompts", {})
        return _normalize_convex_items(prompts)
    from database_sqlite import get_prompts as sqlite_get_prompts
    return sqlite_get_prompts()


def get_prompt(prompt_id: str) -> Optional[Dict[str, Any]]:
    client = _get_client()
    if client:
        prompt = client.query("prompts:getPrompt", {"prompt_id": prompt_id})
        return _normalize_convex_item(prompt) if prompt else None
    from database_sqlite import get_prompt as sqlite_get_prompt
    return sqlite_get_prompt(prompt_id)


def create_prompt(
    prompt_id: str,
    name: str,
    description: str,
    schema: Dict[str, Any],
    prompt_text: str = "",
    examples: Optional[List[Dict[str, str]]] = None,
    is_default: bool = False
) -> int:
    client = _get_client()
    if client:
        return client.mutation(
            "prompts:createPrompt",
            {
                "prompt_id": prompt_id,
                "name": name,
                "description": description,
                "schema": schema,
                "prompt_text": prompt_text,
                "examples": examples or [],
                "is_default": is_default,
            }
        )
    from database_sqlite import create_prompt as sqlite_create_prompt
    return sqlite_create_prompt(prompt_id, name, description, schema, prompt_text, examples, is_default)


def delete_prompt(prompt_id: str) -> bool:
    client = _get_client()
    if client:
        return client.mutation("prompts:deletePrompt", {"prompt_id": prompt_id})
    from database_sqlite import delete_prompt as sqlite_delete_prompt
    return sqlite_delete_prompt(prompt_id)


def update_prompt(
    prompt_id: str,
    name: Optional[str] = None,
    description: Optional[str] = None,
    prompt_text: Optional[str] = None,
    schema: Optional[Dict[str, Any]] = None,
    examples: Optional[List[Dict[str, str]]] = None,
    is_default: Optional[bool] = None,
) -> bool:
    client = _get_client()
    if client:
        return client.mutation(
            "prompts:updatePrompt",
            {
                "prompt_id": prompt_id,
                "name": name,
                "description": description,
                "prompt_text": prompt_text,
                "schema": schema,
                "examples": examples,
                "is_default": is_default,
            }
        )
    from database_sqlite import update_prompt as sqlite_update_prompt
    return sqlite_update_prompt(prompt_id, name, description, prompt_text, schema, examples, is_default)
