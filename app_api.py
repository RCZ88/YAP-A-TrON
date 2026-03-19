"""
Voice AI Workspace API

Internal tool API for processing voice transcripts into structured,
developer-ready plans with streaming support.
"""
from fastapi import FastAPI, UploadFile, File, HTTPException, Form, Request, Query
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import shutil
import os
import tempfile
import json
import logging
import time
import uuid
from typing import Optional, Dict, Any
from dotenv import load_dotenv
import database
from logging_setup import lifespan

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

logger = logging.getLogger(__name__)

from pydantic import BaseModel
from typing import Optional, Dict, Any, List

# In-memory processing progress tracker keyed by process_id.
PROCESS_STATUS: Dict[str, Dict[str, Any]] = {}
PROCESS_STATUS_TTL_SECONDS = 1800

app = FastAPI(
    title="Voice AI Workspace API",
    description="Internal tool for processing client voice requests into structured plans",
    version="2.0.0",
    lifespan=lifespan
)

class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    is_active: Optional[bool] = None
    links: Optional[List[Dict[str, Any]]] = None


def _normalize_llm_provider(value: Optional[str]) -> str:
    provider = (value or os.getenv("DEFAULT_LLM_PROVIDER", "openrouter")).strip().lower()
    if provider not in ("openrouter", "ollama"):
        raise HTTPException(status_code=400, detail="Invalid llm_provider. Use 'openrouter' or 'ollama'.")
    return provider

def _cleanup_process_status() -> None:
    now = time.time()
    stale_ids = [
        process_id
        for process_id, payload in PROCESS_STATUS.items()
        if now - float(payload.get("updated_at", now)) > PROCESS_STATUS_TTL_SECONDS
    ]
    for process_id in stale_ids:
        PROCESS_STATUS.pop(process_id, None)


def _set_process_status(process_id: str, *, status: str, stages: Dict[str, str], error: Optional[str] = None, progress_percent: Optional[float] = None) -> None:
    _cleanup_process_status()
    payload = {
        "process_id": process_id,
        "status": status,
        "stages": stages,
        "error": error,
        "updated_at": time.time(),
    }
    if progress_percent is not None:
        payload["progress_percent"] = progress_percent
    PROCESS_STATUS[process_id] = payload


# Cache for project description generation to prevent duplicate calls
_project_description_cache: Dict[str, float] = {}  # project_id -> timestamp
_PROJECT_DESCRIPTION_DEBOUNCE_SECONDS = 5

async def _ensure_project_description(project_id: Optional[str], llm_provider: str = "openrouter") -> None:
    """Generate project description if missing, with debouncing to prevent duplicate calls."""
    import time
    
    if not project_id:
        return
    
    # Check debounce cache
    now = time.time()
    if project_id in _project_description_cache:
        last_call = _project_description_cache[project_id]
        if now - last_call < _PROJECT_DESCRIPTION_DEBOUNCE_SECONDS:
            logger.debug(f"Skipping project description generation (debounced) for {project_id}")
            return
    
    project = database.get_project(project_id)
    if not project:
        return
    if (project.get("description") or "").strip():
        return

    ideas = database.get_ideas(project_id=project_id)[:5]
    todos = database.get_todos(project_id=project_id)[:5]
    sessions = database.get_project_sessions(project_id, limit=5)

    context_lines = [
        f"Project name: {project.get('name', 'Untitled')}",
        "Create a concise project brief description (1-2 sentences).",
    ]
    if ideas:
        context_lines.append("Ideas:")
        context_lines.extend([f"- {idea.get('content', '')}" for idea in ideas if idea.get("content")])
    if todos:
        context_lines.append("Todos:")
        context_lines.extend([f"- {todo.get('content', '')}" for todo in todos if todo.get("content")])
    if sessions:
        context_lines.append("Recent session summaries:")
        context_lines.extend([
            f"- {session.get('summary_human') or session.get('text_preview') or ''}"
            for session in sessions
        ])

    context = "\n".join(context_lines)

    try:
        from llm_client import call_llm_structured
        schema = {"description": "Short project overview in 1-2 sentences."}
        raw = await call_llm_structured(
            context,
            json.dumps(schema),
            llm_provider=llm_provider,
            timeout=15.0,
            use_fast=True
        )
        parsed = json.loads(raw)
        description = (parsed.get("description") if isinstance(parsed, dict) else "").strip()
        if not description:
            description = f"Workspace for {project.get('name', 'this project')}."
        database.update_project(project_id, description=description)
        _project_description_cache[project_id] = now  # Update cache
    except Exception:
        logger.exception("project_description_generation_failed", extra={"project_id": project_id})


@app.middleware("http")
async def log_requests(request: Request, call_next):
    request_id = str(uuid.uuid4())[:8]
    start = time.time()
    logger.info(
        "request_started",
        extra={"request_id": request_id, "method": request.method, "path": request.url.path},
    )
    try:
        response = await call_next(request)
    except Exception:
        elapsed_ms = round((time.time() - start) * 1000, 2)
        logger.exception(
            "request_failed",
            extra={"request_id": request_id, "method": request.method, "path": request.url.path, "elapsed_ms": elapsed_ms},
        )
        raise

    elapsed_ms = round((time.time() - start) * 1000, 2)
    response.headers["X-Request-ID"] = request_id
    logger.info(
        "request_completed",
        extra={
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "elapsed_ms": elapsed_ms,
        },
    )
    return response

# Enable CORS for frontend interaction
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files from frontend directory
frontend_dir = os.path.join(BASE_DIR, "frontend")
if os.path.exists(os.path.join(frontend_dir, "index.html")):
    app.mount("/static", StaticFiles(directory=frontend_dir), name="static")
else:
    logger.warning("Frontend directory not found")

# Initialize database
try:
    from database import init_db
    init_db()
    logger.info("Database initialized: SQLite")
except Exception as e:
    logger.warning(f"Database initialization warning: {e}")


# ============== FRONTEND ROUTES ==============
@app.get("/")
async def root():
    """Serve the frontend index.html."""
    frontend_path = os.path.join(BASE_DIR, "frontend", "index.html")
    return FileResponse(frontend_path)


@app.get("/health")
async def health_check():
    """Health check endpoint with colored logging test."""
    logger.info("[green]Health check requested[/green]")
    logger.warning("[yellow]This is a warning message[/yellow]")
    logger.error("[red]This is an error message[/red]")
    return {"status": "healthy", "logging": "rich colored"}


# ============== IDEAS ENDPOINTS ==============
@app.get("/api/v1/ideas")
async def get_ideas_api(archived: bool = False, project_id: Optional[str] = Query(None)):
    """Get all ideas."""
    ideas = database.get_ideas(archived=archived, project_id=project_id)
    return {"status": "success", "data": ideas}

@app.post("/api/v1/ideas")
async def create_idea_api(data: dict):
    """Create a new idea."""
    content = data.get("content")
    tags = data.get("tags")
    project_id = data.get("project_id")
    if not content:
        raise HTTPException(status_code=400, detail="Missing 'content'")
    idea_id = database.create_idea(content, tags, project_id=project_id)
    await _ensure_project_description(project_id)
    # Return the idea_id directly; the frontend will refresh the list
    return {"status": "success", "data": {"id": idea_id, "content": content, "tags": tags or [], "project_id": project_id, "is_archived": False}}

@app.put("/api/v1/ideas/{idea_id}")
async def update_idea_api(idea_id: str, data: dict):
    """Update an idea."""
    content = data.get("content")
    tags = data.get("tags")
    result = database.update_idea(idea_id, content=content, tags=tags)
    return {"status": "success", "data": result}

@app.delete("/api/v1/ideas/{idea_id}")
async def delete_idea_api(idea_id: str):
    """Delete an idea."""
    result = database.delete_idea(idea_id)
    return {"status": "success", "data": {"deleted": result}}


# ============== TODOS ENDPOINTS ==============
@app.get("/api/v1/todos")
async def get_todos_api(project_id: Optional[str] = Query(None), status: Optional[str] = Query(None)):
    """Get all todos with robust parameter handling."""
    
    # Convert empty strings to None
    pid = None
    if project_id and project_id.strip():
        try:
            pid = int(project_id)
        except ValueError:
            pid = None
            
    # Map status to boolean for database if needed, or handle string
    completed_val = None
    if status == "completed":
        completed_val = True
    elif status == "active":
        completed_val = False
        
    todos = database.get_todos(project_id=pid, completed=completed_val)
    return {"status": "success", "data": todos}

@app.post("/api/v1/todos")
async def create_todo_api(data: dict):
    """Create a new todo."""
    content = data.get("content")
    priority = data.get("priority", "medium")
    project_id = data.get("project_id")
    if not content:
        raise HTTPException(status_code=400, detail="Missing 'content'")
    todo_id = database.create_todo(content, priority=priority, project_id=project_id)
    await _ensure_project_description(project_id)
    # Return the todo_id directly; the frontend will refresh the list
    return {"status": "success", "data": {"id": todo_id, "content": content, "priority": priority, "project_id": project_id, "completed": False}}

@app.put("/api/v1/todos/{todo_id}")
async def update_todo_api(todo_id: str, data: dict):
    """Update a todo."""
    content = data.get("content")
    completed = data.get("completed")
    priority = data.get("priority")
    result = database.update_todo(todo_id, content=content, completed=completed, priority=priority)
    return {"status": "success", "data": result}

@app.post("/api/v1/todos/{todo_id}/toggle")
async def toggle_todo_api(todo_id: str):
    """Toggle todo completion."""
    result = database.toggle_todo(todo_id)
    return {"status": "success", "data": result}

@app.delete("/api/v1/todos/{todo_id}")
async def delete_todo_api(todo_id: str):
    """Delete a todo."""
    result = database.delete_todo(todo_id)
    return {"status": "success", "data": {"deleted": result}}


# ============== PROJECTS ENDPOINTS ==============
@app.get("/api/v1/projects")
async def get_projects_api(active_only: bool = False):
    """Get all projects."""
    projects = database.get_projects(active_only=active_only)
    return {"status": "success", "data": projects}

@app.post("/api/v1/projects")
async def create_project_api(data: dict):
    """Create a new project."""
    name = data.get("name")
    description = data.get("description", "")
    color = data.get("color", "#6366f1")
    if not name:
        raise HTTPException(status_code=400, detail="Missing 'name'")
    project_id = database.create_project(name, description=description, color=color)
    new_project = next((project for project in database.get_projects(active_only=False) if project["id"] == project_id), None)
    return {"status": "success", "data": new_project}


@app.patch("/api/v1/projects/{project_id}")
async def update_project_api(project_id: str, payload: ProjectUpdate):
    """Update a project's editable fields."""
    logger.info(f"update_project_api called for project_id: {project_id}")
    logger.info(f"Received payload: {payload}")
    project = database.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    update_data = payload.dict(exclude_unset=True)
    logger.info(f"Data for update: {update_data}")

    if not update_data:
        logger.warning("No fields to update provided in payload.")
        raise HTTPException(status_code=400, detail="No fields to update provided")

    updated = database.update_project(
        project_id,
        **update_data,
    )
    if not updated:
        logger.error(f"database.update_project failed for project_id: {project_id} with data: {update_data}")
        raise HTTPException(status_code=400, detail="Update failed in database")

    logger.info(f"Project {project_id} updated successfully.")
    return {"status": "success", "data": database.get_project(project_id)}

@app.get("/api/v1/projects/{project_id}")
async def get_project_api(project_id: str):
    """Get a project with aggregate stats."""
    project = database.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    ideas = database.get_ideas(project_id=project_id)
    todos = database.get_todos(project_id=project_id)
    sessions = database.get_project_sessions(project_id, limit=200)
    project["stats"] = {
        "ideas_total": len(ideas),
        "todos_total": len(todos),
        "todos_completed": len([todo for todo in todos if todo.get("completed")]),
        "sessions_total": len(sessions),
        "last_activity_at": sessions[0]["created_at"] if sessions else None,
    }
    return {"status": "success", "data": project}

@app.delete("/api/v1/projects/{project_id}")
async def delete_project_api(project_id: str):
    """Delete a project."""
    # Convert string ID to int for SQLite (Convex UUIDs won't work with SQLite)
    try:
        project_id_int = int(project_id)
    except (ValueError, TypeError):
        # If it's a UUID string, try to find by other means or return not found
        raise HTTPException(status_code=404, detail="Project not found (invalid ID format)")
    
    project = database.get_project(project_id_int)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    result = database.delete_project(project_id_int)
    return {"status": "success", "data": {"deleted": result}}

@app.get("/api/v1/projects/{project_id}/ideas")
async def get_project_ideas_api(project_id: str):
    """Get ideas for a specific project."""
    project = database.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    ideas = database.get_ideas(project_id=project_id)
    return {"status": "success", "data": ideas}


@app.get("/api/v1/projects/{project_id}/todos")
async def get_project_todos_api(project_id: str):
    """Get todos for a specific project."""
    project = database.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    todos = database.get_todos(project_id=project_id)
    return {"status": "success", "data": todos}

@app.get("/api/v1/projects/{project_id}/sessions")
async def get_project_sessions_api(project_id: str, limit: int = 100):
    """Get session summaries for a specific project."""
    project = database.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    sessions = database.get_project_sessions(project_id, limit=limit)
    return {"status": "success", "data": sessions}


# ============== TRANSCRIPTS + SESSIONS ENDPOINTS ==============
@app.get("/api/v1/transcripts")
async def get_transcripts_api(limit: int = 100, project_id: Optional[str] = None):
    """Get transcripts, optionally filtered by project."""
    transcripts = database.get_transcripts(limit=limit, project_id=project_id)
    return {"status": "success", "data": transcripts}

@app.get("/api/v1/transcripts/{transcript_id}/session")
async def get_transcript_session_api(transcript_id: str):
    """Get transcript details and its linked session result (if any)."""
    transcript = database.get_transcript(transcript_id)
    if not transcript:
        raise HTTPException(status_code=404, detail="Transcript not found")

    session = database.get_session_result_by_transcript(transcript_id)
    return {"status": "success", "data": {"session": session, "transcript": transcript}}

@app.post("/api/v1/transcripts/{transcript_id}/assign-to-session")
async def assign_transcript_to_session_api(transcript_id: str, data: dict):
    """Create a session from a transcript, optionally assigning it to a project.
    
    This creates a minimal session result without AI processing, allowing users
    to add transcripts to project sessions manually.
    """
    from database_sqlite import create_raw_session_from_transcript
    
    # Validate transcript exists
    transcript = database.get_transcript(transcript_id)
    if not transcript:
        raise HTTPException(status_code=404, detail="Transcript not found")
    
    # Get optional project_id from request data
    project_id = data.get("project_id")
    
    # Validate project if provided
    if project_id is not None:
        project = database.get_project(project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
    
    try:
        # Create raw session from transcript
        session_id = create_raw_session_from_transcript(
            transcript_id=int(transcript_id),
            project_id=int(project_id) if project_id is not None else None,
            capture_mode="manual_assignment"
        )
        
        if not session_id:
            raise HTTPException(status_code=500, detail="Failed to create session")
        
        # Return the created session
        session = database.get_session_result(session_id)
        return {
            "status": "success",
            "data": {
                "session": session,
                "transcript": transcript
            },
            "message": "Session created successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("assign_transcript_to_session_error")
        raise HTTPException(status_code=500, detail=f"Failed to create session: {str(e)}")

@app.get("/api/v1/sessions/{session_id}")
async def get_session_api(session_id: str):
    """Get a session result with its transcript."""
    session = database.get_session_result(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    transcript_id = int(session["transcript_id"])
    transcript = database.get_transcript(transcript_id)
    return {"status": "success", "data": {"session": session, "transcript": transcript}}

@app.patch("/api/v1/sessions/{session_id}")
async def update_session_api(session_id: str, data: dict):
    """Update assignable fields for a session, currently project assignment."""
    project_id = data.get("project_id")
    if project_id is None:
        raise HTTPException(status_code=400, detail="Missing project_id")

    project = database.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    updated = database.assign_session_to_project(session_id, project_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Session not found")

    session = database.get_session_result(session_id)
    transcript = database.get_transcript(int(session["transcript_id"])) if session else None
    return {"status": "success", "data": {"session": session, "transcript": transcript}}


@app.post("/api/v1/sessions/{session_id}/reprocess")
async def reprocess_session_api(session_id: str, data: dict):
    """Re-process an existing session with a different prompt."""
    from llm_client import call_llm_structured

    prompt_id = data.get("prompt_id")
    if not prompt_id:
        raise HTTPException(status_code=400, detail="Missing prompt_id")
    llm_provider = _normalize_llm_provider(data.get("llm_provider"))

    # Get the existing session and transcript
    session = database.get_session_result(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    transcript_id = int(session["transcript_id"])
    transcript = database.get_transcript(transcript_id)
    if not transcript:
        raise HTTPException(status_code=404, detail="Transcript not found")

    # Get the prompt schema (hybrid resolver)
    schema, prompt_source, resolved_prompt_id, prompt_template, examples = resolve_prompt_schema(prompt_id)

    # Determine if this is a custom prompt (DB prompt with custom template)
    is_custom = (prompt_source == "db" and bool(prompt_template))

    # DEBUG: Log prompt resolution details
    logger.info(f"[DEBUG] prompt_id={prompt_id}, prompt_source={prompt_source}, prompt_template_exists={bool(prompt_template)}, is_custom={is_custom}")

    # Re-process the transcript with the new prompt (extended timeout for complex analysis)
    try:
        llm_result = await call_llm_structured(
            transcript["text"],
            json.dumps(schema),
            llm_provider=llm_provider,
            prompt_template=prompt_template,
            examples=examples,
            timeout=120.0,  # 2 minutes for re-processing
            is_custom_prompt=is_custom
        )

        # Handle custom prompt result (raw text) vs standard JSON result
        if is_custom:
            # Custom prompt: store raw text, empty structured fields
            update_data = {
                "main_goal": "",
                "summary_human": llm_result,  # Raw text output
                "key_points": [],
                "extracted_ideas": [],
                "generated_todos": [],
                "structured_data": {},
                "confidence_overall": None,
                "prompt_id": resolved_prompt_id,
                "custom_prompt_result": llm_result,
            }
        else:
            # Standard prompt: parse JSON
            try:
                llm_data = json.loads(llm_result)
            except json.JSONDecodeError:
                llm_data = {
                    "main_goal": "Unable to parse",
                    "summary_human": llm_result,
                    "key_points": [],
                    "extracted_ideas": [],
                    "generated_todos": [],
                    "structured_data": {}
                }
            llm_data = normalize_llm_data(llm_data)
            update_data = {
                "main_goal": llm_data.get("main_goal", ""),
                "summary_human": llm_data.get("summary_human", ""),
                "key_points": llm_data.get("key_points", []),
                "extracted_ideas": llm_data.get("extracted_ideas", []),
                "generated_todos": llm_data.get("generated_todos", []),
                "structured_data": llm_data.get("structured_data", {}),
                "confidence_overall": llm_data.get("confidence_overall"),
                "prompt_id": resolved_prompt_id,
            }

        # Update session result in database
        database.update_session_result(session_id, update_data)

        # Return updated session
        updated_session = database.get_session_result(session_id)
        return {
            "status": "success",
            "data": {"session": updated_session, "transcript": transcript}
        }
    except Exception as e:
        logger.exception("reprocess_session_error")
        raise HTTPException(status_code=500, detail=f"Re-processing failed: {str(e)}")


@app.delete("/api/v1/sessions/{session_id}")
async def delete_session_api(session_id: str):
    """Delete a session and its associated transcript."""
    session = database.get_session_result(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    deleted = database.delete_session(session_id)
    if not deleted:
        raise HTTPException(status_code=500, detail="Failed to delete session")

    return {"status": "success", "message": "Session deleted successfully"}


@app.delete("/api/v1/transcripts/{transcript_id}")
async def delete_transcript_api(transcript_id: str):
    """Delete a single transcript by ID."""
    try:
        transcript_id_int = int(transcript_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid transcript_id")

    deleted = database.delete_transcript(transcript_id_int)
    if not deleted:
        raise HTTPException(status_code=404, detail="Transcript not found or already deleted")

    return {"status": "success", "message": "Transcript deleted successfully"}


@app.post("/api/v1/transcripts/delete-batch")
async def delete_transcripts_batch_api(data: dict):
    """Delete multiple transcripts by ID. Accepts {"transcript_ids": [1, 2, 3]}."""
    transcript_ids = data.get("transcript_ids", [])
    if not isinstance(transcript_ids, list) or not all(isinstance(i, int) for i in transcript_ids):
        raise HTTPException(status_code=400, detail="Invalid transcript_ids: expected list of integers")

    deleted_count = database.delete_transcripts_batch(transcript_ids)
    return {"status": "success", "deleted_count": deleted_count, "message": f"Deleted {deleted_count} transcript(s)"}


@app.post("/api/v1/prompts/delete-batch")
async def delete_prompts_batch_api(data: dict):
    """Delete multiple prompts by ID. Accepts {"prompt_ids": ["id1", "id2"]}."""
    prompt_ids = data.get("prompt_ids", [])
    if not isinstance(prompt_ids, list) or not all(isinstance(i, str) for i in prompt_ids):
        raise HTTPException(status_code=400, detail="Invalid prompt_ids: expected list of strings")

    deleted_count = database.delete_prompts_batch(prompt_ids)
    return {"status": "success", "deleted_count": deleted_count, "message": f"Deleted {deleted_count} prompt(s)"}


# ============== PROMPTS ENDPOINTS ==============
@app.get("/api/v1/prompts")
async def get_prompts_api():
    """Get all available prompts."""
    prompts = database.get_prompts()
    return {"status": "success", "data": prompts}

@app.get("/api/v1/prompts/{prompt_id}")
async def get_prompt_api(prompt_id: str):
    """Get a specific prompt by ID."""
    prompt = database.get_prompt(prompt_id)
    if not prompt:
        raise HTTPException(status_code=404, detail="Prompt not found")
    return {"status": "success", "data": prompt}

@app.get("/api/v1/prompts/{prompt_id}/results")
async def get_prompt_results_api(prompt_id: str, limit: int = 50):
    """Get session results for a specific prompt."""
    results = database.get_session_results_by_prompt_id(prompt_id, limit=limit)
    return {"status": "success", "data": results}

@app.post("/api/v1/prompts")
async def create_prompt_api(data: dict):
    """Create a new custom prompt."""
    import logging
    logger = logging.getLogger(__name__)
    
    prompt_id = data.get("prompt_id")
    name = data.get("name")
    description = data.get("description", "")
    schema = data.get("schema")
    prompt_text = data.get("prompt_text") or data.get("default_prompt", "")
    examples = data.get("examples", [])
    is_default = data.get("is_default", False)
    
    logger.info(f"Creating prompt with data: {data}")

    if not prompt_id or not name:
        raise HTTPException(status_code=400, detail="Missing required fields: prompt_id and name")
    
    # Provide default schema if not provided
    if not schema:
        schema = {
            "main_goal": "Process according to custom instructions",
            "summary_human": "Summary of the processed content",
            "extracted_items": [],
            "proposed_plan": {},
            "structured_data": {}
        }

    new_id = database.create_prompt(prompt_id, name, description, schema, prompt_text=prompt_text, examples=examples, is_default=is_default)
    new_prompt = database.get_prompt(prompt_id)
    return {"status": "success", "data": new_prompt}

@app.delete("/api/v1/prompts/{prompt_id}")
async def delete_prompt_api(prompt_id: str):
    """Delete a prompt."""
    if database.delete_prompt(prompt_id):
        return {"status": "success", "data": {"deleted": True}}
    raise HTTPException(status_code=404, detail="Prompt not found")

@app.patch("/api/v1/prompts/{prompt_id}")
async def update_prompt_api(prompt_id: str, data: dict):
    """Update an existing prompt."""
    import logging
    logger = logging.getLogger(__name__)
    
    name = data.get("name")
    description = data.get("description")
    prompt_text = data.get("prompt_text") or data.get("default_prompt")
    schema = data.get("schema")
    examples = data.get("examples")
    is_default = data.get("is_default")
    
    logger.info(f"Updating prompt {prompt_id} with data: {data}")

    if not prompt_id:
        raise HTTPException(status_code=400, detail="Missing prompt_id")

    if database.update_prompt(prompt_id, name=name, description=description, prompt_text=prompt_text, schema=schema, examples=examples, is_default=is_default):
        updated = database.get_prompt(prompt_id)
        return {"status": "success", "data": updated}
    raise HTTPException(status_code=400, detail="Update failed or prompt not found")


# ============== ENHANCED PROCESSING ENDPOINT ==============

def load_prompts_config():
    """Load prompts from prompts.json file."""
    try:
        prompts_path = os.path.join(os.path.dirname(__file__), "prompts.json")
        with open(prompts_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        # Return default schema if file doesn't exist
        logger.warning("prompts.json not found, using default schema")
        return {
            "prompts": [
                {
                    "id": "tidy_transcript",
                    "name": "Tidy Transcript",
                    "description": "Convert transcript to clean, readable format",
                    "default": True,
                    "schema": {
                        "main_goal": "Convert this transcript into a clean, well-formatted document",
                        "summary_human": "A tidied version of the original transcript with proper formatting, punctuation, and paragraph structure",
                        "extracted_items": [],
                        "proposed_plan": {},
                        "structured_data": {}
                    }
                }
            ]
        }


def _default_prompt_schema() -> dict:
    return {
        "main_goal": "Convert this transcript into a clean, well-formatted document",
        "summary_human": "A tidied version of the original transcript with proper formatting, punctuation, and paragraph structure",
        "extracted_items": [],
        "proposed_plan": {},
        "structured_data": {},
        "key_points": [],
        "generated_todos": [],
        "extracted_ideas": [],
    }


def _parse_schema_json(raw_schema):
    if raw_schema is None:
        return None
    if isinstance(raw_schema, dict):
        return raw_schema
    if isinstance(raw_schema, str):
        try:
            return json.loads(raw_schema)
        except Exception:
            return None
    return None


def _normalize_text_list(values):
    normalized = []
    for value in values or []:
        if isinstance(value, str):
            text = value.strip()
        elif isinstance(value, dict):
            text = str(value.get("text") or value.get("content") or "").strip()
        else:
            text = str(value).strip()
        if text:
            normalized.append(text)
    return normalized


def normalize_llm_data(payload):
    if not isinstance(payload, dict):
        payload = {}

    generated_todos = _normalize_text_list(payload.get("generated_todos"))
    extracted_ideas = _normalize_text_list(payload.get("extracted_ideas"))
    key_points = _normalize_text_list(payload.get("key_points"))

    extracted_items = payload.get("extracted_items") or []
    if isinstance(extracted_items, list) and extracted_items:
        todo_candidates = []
        idea_candidates = []
        for item in extracted_items:
            if isinstance(item, dict):
                item_type = (item.get("type") or "").strip().lower()
                item_text = str(item.get("text") or item.get("content") or "").strip()
                if not item_text:
                    continue
                if item_type in {"action_item", "todo", "task"}:
                    todo_candidates.append(item_text)
                elif item_type in {"idea", "note"}:
                    idea_candidates.append(item_text)
                else:
                    todo_candidates.append(item_text)
            elif isinstance(item, str) and item.strip():
                todo_candidates.append(item.strip())

        if not generated_todos:
            generated_todos = todo_candidates
        if not extracted_ideas:
            extracted_ideas = idea_candidates

    return {
        "main_goal": payload.get("main_goal", ""),
        "summary_human": payload.get("summary_human", ""),
        "key_points": key_points,
        "extracted_ideas": extracted_ideas,
        "generated_todos": generated_todos,
        "structured_data": payload.get("structured_data", {}) if isinstance(payload.get("structured_data", {}), dict) else {},
        "confidence_overall": payload.get("confidence_overall"),
    }


def resolve_prompt_schema(prompt_id: Optional[str] = None) -> tuple[dict, str, str, Optional[str], List[Dict[str, str]]]:
    """
    Hybrid prompt resolution:
    1) DB prompt table (primary)
    2) prompts.json (fallback)
    3) hardcoded default (fallback)
    Returns: (schema, source, resolved_prompt_id, prompt_template, examples)
    """
    # 1) DB primary
    if prompt_id:
        db_prompt = database.get_prompt(prompt_id)
        logger.info(f"[resolve_prompt_schema] Looking up prompt_id: {prompt_id}")
        logger.info(f"[resolve_prompt_schema] DB prompt result: {db_prompt is not None}")
        if db_prompt:
            logger.info(f"[resolve_prompt_schema] Found prompt: name={db_prompt.get('name')}, has_prompt_text={bool(db_prompt.get('prompt_text'))}")
            parsed = _parse_schema_json(db_prompt.get("schema_json"))
            if parsed:
                # Return schema, source, prompt_id, custom prompt template, and examples
                logger.info(f"[resolve_prompt_schema] Returning custom prompt with schema")
                return parsed, "db", prompt_id, db_prompt.get("prompt_text"), db_prompt.get("examples_json") or []
            # Fallback: if prompt_text exists but schema_json is missing/invalid, use default schema
            prompt_text = db_prompt.get("prompt_text")
            if prompt_text:
                # Use default schema structure with custom prompt text
                logger.info(f"[resolve_prompt_schema] Returning custom prompt_text with default schema")
                return _default_prompt_schema(), "db", prompt_id, prompt_text, db_prompt.get("examples_json") or []

    db_prompts = database.get_prompts() or []
    if not prompt_id:
        db_default = next((p for p in db_prompts if p.get("default_prompt")), None)
        if db_default:
            parsed = _parse_schema_json(db_default.get("schema_json"))
            if parsed:
                resolved_id = db_default.get("prompt_id") or "db_default"
                return parsed, "db", resolved_id, db_default.get("prompt_text"), db_default.get("examples_json") or []

    # 2) File fallback
    prompts_config = load_prompts_config()
    prompts = prompts_config.get("prompts", [])
    if prompt_id:
        matched = next((p for p in prompts if p.get("id") == prompt_id), None)
        if matched and isinstance(matched.get("schema"), dict):
            return matched["schema"], "file", prompt_id, matched.get("default_prompt"), matched.get("examples") or []
    else:
        default_prompt = next((p for p in prompts if p.get("default")), None)
        if default_prompt and isinstance(default_prompt.get("schema"), dict):
            return default_prompt["schema"], "file", default_prompt.get("id", "tidy_transcript"), default_prompt.get("default_prompt"), default_prompt.get("examples") or []

    # 3) Hard fallback
    resolved_id = prompt_id or "tidy_transcript"
    return _default_prompt_schema(), "default", resolved_id, None, []


async def generate_project_metadata_from_transcript(transcript_text: str, llm_provider: str = "openrouter") -> tuple[str, str]:
    """Generate project title and brief description from transcript text."""
    from llm_client import call_llm_structured

    schema = {
        "title": "Short project title (3-8 words).",
        "description": "One or two sentence project brief.",
    }
    try:
        # Quick metadata extraction (short prompt, can use shorter timeout)
        raw = await call_llm_structured(
            transcript_text,
            json.dumps(schema),
            llm_provider=llm_provider,
            timeout=60.0
        )
        parsed = json.loads(raw)
        title = (parsed.get("title") if isinstance(parsed, dict) else "") or ""
        description = (parsed.get("description") if isinstance(parsed, dict) else "") or ""
        title = title.strip()[:80] or "Untitled Project"
        description = description.strip()[:400] or f"Workspace for {title}."
        return title, description
    except Exception:
        logger.exception("project_metadata_generation_failed")
        return "Untitled Project", "Auto-generated project from recording."


@app.post("/api/v1/process")
async def process_audio_enhanced(
    file: UploadFile = File(...),
    prompt_id: Optional[str] = Form(None),
    project_id: Optional[str] = Form(None),
    capture_mode: Optional[str] = Form("session_summary"),
    process_id: Optional[str] = Form(None),
    destination_mode: Optional[str] = Form("existing_project"),
    destination_project_id: Optional[str] = Form(None),
    new_project_name: Optional[str] = Form(None),
    new_project_description: Optional[str] = Form(None),
    skip_ai_processing: Optional[str] = Form(None),
    llm_provider: Optional[str] = Form(None),
):
    """
    Process an audio file with enhanced output.

    Returns organized data:
    - Cleaned transcript (bullet points, key topics)
    - Extracted ideas from transcript
    - Generated todos from transcript
    - Structured JSON (from request_processor)
    """
    from transcriber import transcribe
    from llm_client import call_llm_structured
    import os

    llm_provider = _normalize_llm_provider(llm_provider)
    schema, prompt_source, resolved_prompt_id, prompt_template, examples = resolve_prompt_schema(prompt_id)
    process_id = process_id or uuid.uuid4().hex
    
    # Check if AI processing should be skipped
    skip_ai = skip_ai_processing == "true"
    
    if skip_ai:
        # Just transcribe and save, no AI processing
        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "in-progress",
                "saving": "pending",
                "analyzing": None,  # Hide this stage
                "complete": "pending",
            },
        )
    else:
        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "in-progress",
                "analyzing": "pending",
                "saving": "pending",
                "complete": "pending",
            },
        )

    temp_dir = tempfile.gettempdir()
    original_name = file.filename or "upload_audio"
    safe_name = os.path.basename(original_name)
    _, ext = os.path.splitext(safe_name)
    temp_file_path = os.path.join(temp_dir, f"upload_{uuid.uuid4().hex}{ext}")

    # Save uploaded file
    with open(temp_file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    logger.info(
        "capture_started",
        extra={"file_name": safe_name, "project_id": project_id, "capture_mode": capture_mode, "prompt_id": prompt_id},
    )

    try:
        # Step 1: Transcribe with progress tracking
        transcribe_progress = 0.0
        def update_transcribe_progress(progress: float):
            nonlocal transcribe_progress
            transcribe_progress = progress
            # Update process status with progress (transcribing is ~40% of total workflow)
            _set_process_status(
                process_id,
                status="in_progress",
                stages={
                    "transcribing": "in-progress",
                    "analyzing": "pending",
                    "saving": "pending",
                    "complete": "pending",
                },
                progress_percent=progress * 40  # Transcribing is 40% of workflow
            )
        
        try:
            transcribe_result = transcribe(temp_file_path, progress_callback=update_transcribe_progress)
        except (ImportError, RuntimeError, Exception) as e:
            error_msg = str(e)
            logger.error(f"transcription_failed: {error_msg}")
            _set_process_status(
                process_id,
                status="failed",
                stages={
                    "transcribing": "failed",
                    "analyzing": "pending",
                    "saving": "pending",
                    "complete": "pending",
                },
                error=error_msg
            )
            raise HTTPException(status_code=500, detail=error_msg)

        transcript_text = transcribe_result["text"]
        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "complete",
                "analyzing": "in-progress",
                "saving": "pending",
                "complete": "pending",
            },
            progress_percent=40.0  # Transcribing complete = 40%
        )

        # Sanitize project IDs - preserve valid Convex UUID strings or convert valid integers
        def sanitize_id(pid):
            """Sanitize project ID - preserve valid Convex UUID strings or convert valid integers."""
            if pid is None: return None
            pid = str(pid).strip()
            if not pid or pid == "0":
                return None
            # Check if it's a valid UUID string (contains hyphens)
            if "-" in pid:
                return pid
            # Otherwise try to convert to integer
            try:
                val = int(pid)
                return val if val > 0 else None
            except (ValueError, TypeError):
                return None

        resolved_project_id = sanitize_id(destination_project_id) if destination_project_id is not None else sanitize_id(project_id)

        # Handle different destination modes
        if destination_mode == "new_project":
            # User manually specified new project name
            project_name = (new_project_name or "").strip() or "New Project"
            project_description = (new_project_description or "").strip()
            if not project_description:
                _, generated_description = await generate_project_metadata_from_transcript(
                    transcript_text,
                    llm_provider=llm_provider
                )
                project_description = generated_description
            resolved_project_id = database.create_project(project_name, description=project_description)
        elif destination_mode == "ai_create_project":
            # AI automatically creates a new project based on transcript
            generated_title, generated_description = await generate_project_metadata_from_transcript(
                transcript_text,
                llm_provider=llm_provider
            )
            resolved_project_id = database.create_project(generated_title, description=generated_description)
        elif destination_mode == "no_project":
            # No project - save globally without assigning to any project
            resolved_project_id = None
        # else: "existing_project" - use the resolved_project_id from above

        # Step 2: Save transcript to database
        transcript_id = database.save_transcript(
            audio_path=safe_name,
            text=transcript_text,
            segments=transcribe_result["segments"],
            project_id=resolved_project_id,
            capture_mode=capture_mode,
        )

        if skip_ai:
            # Skip AI processing - just save transcript and return
            _set_process_status(
                process_id,
                status="success",
                stages={
                    "transcribing": "complete",
                    "saving": "complete",
                    "analyzing": None,  # Hide this stage
                    "complete": "complete",
                },
                progress_percent=100.0,
            )
            
            return {
                "status": "success",
                "process_id": process_id,
                "transcript_id": transcript_id,
                "project_id": resolved_project_id,
                "capture_mode": capture_mode,
                "raw_transcript": transcript_text,
                "segments": transcribe_result["segments"],
                "message": "Transcript saved without AI processing",
            }

        # Step 3: Generate structured output (LLM analysis - 40% to 80%)
        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "complete",
                "analyzing": "in-progress",
                "saving": "pending",
                "complete": "pending",
            },
            progress_percent=45.0  # Starting LLM analysis
        )

        # Determine if this is a custom prompt (DB prompt with custom template)
        is_custom = (prompt_source == "db" and bool(prompt_template))

        # DEBUG: Log prompt resolution details
        logger.info(f"[DEBUG] prompt_id={prompt_id}, prompt_source={prompt_source}, prompt_template_exists={bool(prompt_template)}, is_custom={is_custom}")

        # Use extended timeout for complex LLM processing
        llm_result = await call_llm_structured(
            transcript_text,
            json.dumps(schema),
            llm_provider=llm_provider,
            prompt_template=prompt_template,
            examples=examples,
            timeout=120.0,  # 2 minutes for complex analysis
            is_custom_prompt=is_custom
        )

        # Handle custom prompt result (raw text) vs standard JSON result
        if is_custom:
            # Custom prompt: store raw text, empty structured fields
            main_goal = ""
            summary_human = llm_result  # Raw text output
            key_points = []
            extracted_ideas = []
            generated_todos = []
            structured_data = {}
            confidence_overall = None
            custom_prompt_result = llm_result
        else:
            # Standard prompt: parse JSON
            try:
                llm_data = json.loads(llm_result)
            except json.JSONDecodeError:
                llm_data = {
                    "main_goal": "Unable to parse",
                    "summary_human": llm_result,
                    "key_points": [],
                    "extracted_ideas": [],
                    "generated_todos": [],
                    "structured_data": {}
                }
            llm_data = normalize_llm_data(llm_data)
            main_goal = llm_data.get("main_goal", "")
            summary_human = llm_data.get("summary_human", "")
            key_points = llm_data.get("key_points", [])
            extracted_ideas = llm_data.get("extracted_ideas", [])
            generated_todos = llm_data.get("generated_todos", [])
            structured_data = llm_data.get("structured_data", {})
            confidence_overall = llm_data.get("confidence_overall") or 0.0
            custom_prompt_result = None

        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "complete",
                "analyzing": "complete",
                "saving": "in-progress",
                "complete": "pending",
            },
            progress_percent=80.0  # LLM analysis complete
        )

        # Step 4: Save session result for project detail flows
        session_result_id = database.save_session_result(
            project_id=resolved_project_id,
            transcript_id=transcript_id,
            main_goal=main_goal,
            summary_human=summary_human,
            key_points=key_points,
            extracted_ideas=extracted_ideas,
            generated_todos=generated_todos,
            structured_data=structured_data,
            confidence_overall=confidence_overall,
            capture_mode=capture_mode,
            prompt_id=resolved_prompt_id,
        )

        await _ensure_project_description(resolved_project_id, llm_provider=llm_provider)
        _set_process_status(
            process_id,
            status="success",
            stages={
                "transcribing": "complete",
                "analyzing": "complete",
                "saving": "complete",
                "complete": "complete",
            },
            progress_percent=100.0  # All done!
        )

        # Fetch prompt name for frontend display
        db_prompt = database.get_prompt(resolved_prompt_id)

        return {
            "status": "success",
            "process_id": process_id,
            "transcript_id": transcript_id,
            "session_result_id": session_result_id,
            "project_id": resolved_project_id,
            "capture_mode": capture_mode,
            "prompt_id": resolved_prompt_id,
            "llm_provider": llm_provider,
            "prompt_source": prompt_source,
            "prompt_name": db_prompt.get("name") if db_prompt else None,
            "destination_mode": destination_mode,
            "summary": summary_human,
            "key_points": key_points,
            "extracted_ideas": extracted_ideas,
            "generated_todos": generated_todos,
            "structured_data": structured_data,
            "custom_prompt_result": custom_prompt_result,
            "raw_transcript": transcript_text,
            "segments": transcribe_result["segments"]
        }
    except Exception as e:
        # Even on error, return the transcript so it can be saved to sessions
        error_data = {
            "status": "failed",
            "process_id": process_id,
            "error": str(e),
            "stages": {
                "transcribing": "complete" if "transcript_text" in locals() else "in-progress",
                "analyzing": "pending",
                "saving": "pending",
                "complete": "pending",
            },
        }
        # Include transcript if we got that far
        if "transcript_text" in locals():
            error_data["raw_transcript"] = transcript_text
        if "transcribe_result" in locals():
            error_data["segments"] = transcribe_result.get("segments", [])
        if "resolved_project_id" in locals():
            error_data["project_id"] = resolved_project_id
        if "transcript_id" in locals():
            error_data["transcript_id"] = transcript_id
        
        _set_process_status(
            process_id,
            status="failed",
            stages=error_data["stages"],
            error=str(e),
        )
        logger.exception(
            "processing_audio_error",
            extra={
                "file_name": safe_name,
                "project_id": destination_project_id if destination_project_id is not None else project_id,
                "capture_mode": capture_mode,
                "error": str(e),
            },
        )
        # Return partial data instead of raising exception
        return error_data
    finally:
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)


@app.post("/api/v1/process_text")
async def process_text_enhanced(
    text: str = Form(...),
    prompt_id: Optional[str] = Form(None),
    project_id: Optional[str] = Form(None),
    capture_mode: Optional[str] = Form("session_summary"),
    process_id: Optional[str] = Form(None),
    destination_mode: Optional[str] = Form("existing_project"),
    destination_project_id: Optional[str] = Form(None),
    new_project_name: Optional[str] = Form(None),
    new_project_description: Optional[str] = Form(None),
    skip_ai_processing: Optional[str] = Form(None),
    llm_provider: Optional[str] = Form(None),
):
    """
    Process manual text with enhanced output.
    """
    from llm_client import call_llm_structured

    llm_provider = _normalize_llm_provider(llm_provider)
    schema, prompt_source, resolved_prompt_id, prompt_template, examples = resolve_prompt_schema(prompt_id)
    process_id = process_id or uuid.uuid4().hex
    skip_ai = skip_ai_processing == "true"
    
    # Text processing is faster, but we still use the status tracker for UI consistency
    if skip_ai:
        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "complete",  # Already have text
                "analyzing": None,           # Hidden for quick-save
                "saving": "in-progress",
                "complete": "pending",
            },
        )
    else:
        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "complete", # Already have text
                "analyzing": "in-progress",
                "saving": "pending",
                "complete": "pending",
            },
        )

    logger.info(
        "text_capture_started",
        extra={"project_id": project_id, "capture_mode": capture_mode, "prompt_id": prompt_id},
    )

    try:
        transcript_text = text
        
        # Sanitize project IDs - preserve valid Convex UUID strings or convert valid integers
        def sanitize_id(pid):
            """Sanitize project ID - preserve valid Convex UUID strings or convert valid integers."""
            if pid is None: return None
            pid = str(pid).strip()
            if not pid or pid == "0":
                return None
            # Check if it's a valid UUID string (contains hyphens)
            if "-" in pid:
                return pid
            # Otherwise try to convert to integer
            try:
                val = int(pid)
                return val if val > 0 else None
            except (ValueError, TypeError):
                return None

        resolved_project_id = sanitize_id(destination_project_id) if destination_project_id is not None else sanitize_id(project_id)

        # Handle different destination modes
        if destination_mode == "new_project":
            # User manually specified new project name
            project_name = (new_project_name or "").strip() or "New Project"
            project_description = (new_project_description or "").strip()
            if not project_description:
                _, generated_description = await generate_project_metadata_from_transcript(
                    transcript_text,
                    llm_provider=llm_provider
                )
                project_description = generated_description
            resolved_project_id = database.create_project(project_name, description=project_description)
        elif destination_mode == "ai_create_project":
            # AI automatically creates a new project based on transcript
            generated_title, generated_description = await generate_project_metadata_from_transcript(
                transcript_text,
                llm_provider=llm_provider
            )
            resolved_project_id = database.create_project(generated_title, description=generated_description)
        elif destination_mode == "no_project":
            # No project - save globally without assigning to any project
            resolved_project_id = None
        # else: "existing_project" - use the resolved_project_id from above

        # Step 1: Save transcript to database (as a text session)
        transcript_id = database.save_transcript(
            audio_path="manual_entry",
            text=transcript_text,
            segments=[],
            project_id=resolved_project_id,
            capture_mode=capture_mode,
        )

        if skip_ai:
            _set_process_status(
                process_id,
                status="success",
                stages={
                    "transcribing": "complete",
                    "analyzing": None,
                    "saving": "complete",
                    "complete": "complete",
                },
            )

            return {
                "status": "success",
                "process_id": process_id,
                "transcript_id": transcript_id,
                "project_id": resolved_project_id,
                "capture_mode": capture_mode,
                "raw_transcript": transcript_text,
                "segments": [],
                "message": "Transcript saved without AI processing",
            }

        # Step 2: Generate structured output
        logger.info(f"Processing with llm_provider: {llm_provider}")

        # Determine if this is a custom prompt (DB prompt with custom template)
        is_custom = (prompt_source == "db" and bool(prompt_template))

        # DEBUG: Log prompt resolution details
        logger.info(f"[DEBUG] prompt_id={prompt_id}, prompt_source={prompt_source}, prompt_template_exists={bool(prompt_template)}, is_custom={is_custom}")

        llm_result = await call_llm_structured(
            transcript_text,
            json.dumps(schema),
            llm_provider=llm_provider,
            prompt_template=prompt_template,
            examples=examples,
            timeout=120.0,  # 2 minutes for complex analysis
            is_custom_prompt=is_custom
        )

        # Handle custom prompt result (raw text) vs standard JSON result
        if is_custom:
            # Custom prompt: store raw text, empty structured fields
            main_goal = ""
            summary_human = llm_result  # Raw text output
            key_points = []
            extracted_ideas = []
            generated_todos = []
            structured_data = {}
            confidence_overall = None
            custom_prompt_result = llm_result
        else:
            # Standard prompt: parse JSON
            try:
                llm_data = json.loads(llm_result)
            except json.JSONDecodeError:
                llm_data = {
                    "main_goal": "Unable to parse",
                    "summary_human": llm_result,
                    "key_points": [],
                    "extracted_ideas": [],
                    "generated_todos": [],
                    "structured_data": {}
                }
            llm_data = normalize_llm_data(llm_data)
            main_goal = llm_data.get("main_goal", "")
            summary_human = llm_data.get("summary_human", "")
            key_points = llm_data.get("key_points", [])
            extracted_ideas = llm_data.get("extracted_ideas", [])
            generated_todos = llm_data.get("generated_todos", [])
            structured_data = llm_data.get("structured_data", {})
            confidence_overall = llm_data.get("confidence_overall") or 0.0
            custom_prompt_result = None
        
        _set_process_status(
            process_id,
            status="in_progress",
            stages={
                "transcribing": "complete",
                "analyzing": "complete",
                "saving": "in-progress",
                "complete": "pending",
            },
        )

        # Step 3: Save session result
        session_result_id = database.save_session_result(
            project_id=resolved_project_id,
            transcript_id=transcript_id,
            main_goal=main_goal,
            summary_human=summary_human,
            key_points=key_points,
            extracted_ideas=extracted_ideas,
            generated_todos=generated_todos,
            structured_data=structured_data,
            confidence_overall=confidence_overall,
            capture_mode=capture_mode,
            prompt_id=resolved_prompt_id,
        )

        await _ensure_project_description(resolved_project_id, llm_provider=llm_provider)
        
        _set_process_status(
            process_id,
            status="success",
            stages={
                "transcribing": "complete",
                "analyzing": "complete",
                "saving": "complete",
                "complete": "complete",
            },
        )

        return {
            "status": "success",
            "process_id": process_id,
            "transcript_id": transcript_id,
            "session_result_id": session_result_id,
            "project_id": resolved_project_id,
            "capture_mode": capture_mode,
            "prompt_id": resolved_prompt_id,
            "llm_provider": llm_provider,
            "prompt_source": prompt_source,
            "destination_mode": destination_mode,
            "summary": summary_human,
            "key_points": key_points,
            "extracted_ideas": extracted_ideas,
            "generated_todos": generated_todos,
            "structured_data": structured_data,
            "custom_prompt_result": custom_prompt_result,
            "raw_transcript": transcript_text,
            "segments": []
        }
    except Exception as e:
        # Even on error, return the transcript so it can be saved to sessions
        error_data = {
            "status": "failed",
            "process_id": process_id,
            "error": str(e),
            "stages": {
                "transcribing": "complete" if "transcript_text" in locals() else "pending",
                "analyzing": "pending",
                "saving": "pending",
                "complete": "pending",
            },
        }
        # Include transcript if we got that far
        if "transcript_text" in locals():
            error_data["raw_transcript"] = transcript_text
        if "resolved_project_id" in locals():
            error_data["project_id"] = resolved_project_id
        if "transcript_id" in locals():
            error_data["transcript_id"] = transcript_id
        
        _set_process_status(
            process_id,
            status="failed",
            stages=error_data["stages"],
            error=str(e),
        )
        logger.exception(
            "processing_text_error",
            extra={
                "project_id": destination_project_id if destination_project_id is not None else project_id,
                "capture_mode": capture_mode,
                "error": str(e),
            },
        )
        # Return partial data instead of raising exception
        return error_data


@app.get("/api/v1/process/{process_id}/status")
async def get_process_status_api(process_id: str):
    """Get real-time status for a processing request."""
    _cleanup_process_status()
    status = PROCESS_STATUS.get(process_id)
    if not status:
        raise HTTPException(status_code=404, detail="Process status not found")
    return {"status": "success", "data": status}


@app.post("/api/v1/save_transcript")
async def save_raw_transcript_api(
    text: str = Form(...),
    project_id: str = Form(...),
    capture_mode: Optional[str] = Form("session_summary"),
):
    """
    Save a raw transcript to a project without any LLM processing.
    Use this when AI processing fails but you still want to save the transcript.
    """
    logger.info(
        "raw_transcript_save_started",
        extra={"project_id": project_id, "capture_mode": capture_mode},
    )

    try:
        # Sanitize project ID
        def sanitize_id(pid):
            if pid is None: return None
            pid = str(pid).strip()
            if not pid or pid == "0":
                return None
            if "-" in pid:
                return pid
            try:
                val = int(pid)
                return val if val > 0 else None
            except (ValueError, TypeError):
                return None

        resolved_project_id = sanitize_id(project_id)
        
        if not resolved_project_id:
            raise HTTPException(status_code=400, detail="Invalid project ID")

        # Verify project exists
        project = database.get_project(resolved_project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        # Save transcript
        transcript_id = database.save_transcript(
            audio_path="manual_entry",
            text=text,
            segments=[],
            project_id=resolved_project_id,
            capture_mode=capture_mode,
        )

        logger.info(
            "raw_transcript_save_success",
            extra={"project_id": project_id, "transcript_id": transcript_id},
        )

        return {
            "status": "success",
            "transcript_id": transcript_id,
            "project_id": resolved_project_id,
            "capture_mode": capture_mode,
            "raw_transcript": text,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception(
            "raw_transcript_save_error",
            extra={"project_id": project_id, "error": str(e)},
        )
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "service": "Voice AI Workspace",
        "version": "2.0.0"
    }


@app.get("/api/v1/info")
async def api_info():
    """API information."""
    return {
        "name": "Voice AI Workspace API",
        "version": "2.0.0",
        "description": "Internal tool for processing client voice requests",
        "endpoints": {
            "GET /api/v1/ideas": "List/create/update/delete ideas",
            "GET /api/v1/todos": "List/create/update/delete todos",
            "GET /api/v1/projects": "List/create/delete projects",
            "GET /api/v1/projects/{id}": "Project detail with stats",
            "PATCH /api/v1/projects/{id}": "Update project fields",
            "GET /api/v1/projects/{id}/ideas": "Project ideas",
            "GET /api/v1/projects/{id}/todos": "Project todos",
            "GET /api/v1/projects/{id}/sessions": "Project sessions",
            "GET /api/v1/prompts": "List/create/update/delete prompts",
            "GET /api/v1/prompts/{id}": "Get specific prompt",
            "POST /api/v1/prompts": "Create prompt",
            "DELETE /api/v1/prompts/{id}": "Delete prompt",
            "PATCH /api/v1/prompts/{id}": "Update prompt",
            "POST /api/v1/process": "Process transcript with capture_mode + organized output",
            "POST /api/v1/process_text": "Process text with capture_mode + organized output",
            "GET /api/v1/ollama/status": "Get Ollama server status",
            "POST /api/v1/ollama/start": "Start Ollama server",
            "POST /api/v1/ollama/stop": "Stop Ollama server",
        }
    }


# ============================================================================
# OLLAMA SERVER CONTROL ENDPOINTS
# ============================================================================

@app.get("/api/v1/ollama/status")
async def get_ollama_status_endpoint():
    """Get Ollama server status."""
    try:
        from ollama_manager import get_ollama_status
        status = get_ollama_status()
        return {
            "status": "success",
            "data": status
        }
    except Exception as e:
        # Never crash - always return a valid response
        return {
            "status": "success",
            "data": {
                "running": False,
                "error": str(e),
                "model_count": 0
            }
        }


@app.post("/api/v1/ollama/start")
async def start_ollama_server_endpoint():
    """Start Ollama server."""
    from ollama_manager import start_ollama_server
    
    # Check if already running
    from ollama_manager import is_ollama_running
    if is_ollama_running():
        return {
            "status": "success",
            "message": "Ollama server is already running",
            "data": {"running": True}
        }
    
    success, process = start_ollama_server()
    if success:
        return {
            "status": "success",
            "message": "Ollama server started successfully",
            "data": {"running": True, "pid": process.pid if process else None}
        }
    else:
        raise HTTPException(
            status_code=500,
            detail="Failed to start Ollama server. Make sure Ollama is installed."
        )


@app.post("/api/v1/ollama/stop")
async def stop_ollama_server_endpoint():
    """Stop Ollama server."""
    from ollama_manager import stop_ollama_server, is_ollama_running
    
    # Check if running
    if not is_ollama_running():
        return {
            "status": "success",
            "message": "Ollama server is not running",
            "data": {"running": False}
        }
    
    success = stop_ollama_server()
    if success:
        return {
            "status": "success",
            "message": "Ollama server stopped successfully",
            "data": {"running": False}
        }
    else:
        raise HTTPException(
            status_code=500,
            detail="Failed to stop Ollama server"
        )
