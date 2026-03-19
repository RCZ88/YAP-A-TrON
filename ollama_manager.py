"""Ollama server management utilities."""

import subprocess
import requests
from typing import Optional


OLLAMA_BASE_URL = "http://localhost:11434"


def get_ollama_status() -> dict:
    """Get Ollama server status.

    Returns:
        dict: Status information including running state and model info
    """
    try:
        # Use very short timeout with connection pooling disabled for fast fail
        response = requests.get(
            f"{OLLAMA_BASE_URL}/api/tags",
            timeout=(0.3, 0.5),  # (connect_timeout, read_timeout)
            headers={"Connection": "close"}
        )
        if response.status_code == 200:
            data = response.json()
            models = data.get("models", [])
            return {
                "running": True,
                "models": models,
                "model_count": len(models),
                "url": OLLAMA_BASE_URL
            }
        else:
            return {
                "running": False,
                "error": f"Server returned status {response.status_code}",
                "model_count": 0,
                "url": OLLAMA_BASE_URL
            }
    except requests.exceptions.ConnectionError:
        return {
            "running": False,
            "error": "Ollama not running",
            "model_count": 0,
            "url": OLLAMA_BASE_URL
        }
    except requests.exceptions.Timeout:
        return {
            "running": False,
            "error": "Ollama not running",
            "model_count": 0,
            "url": OLLAMA_BASE_URL
        }
    except Exception as e:
        return {
            "running": False,
            "error": "Ollama not running",
            "model_count": 0,
            "url": OLLAMA_BASE_URL
        }


def start_ollama_server() -> dict:
    """Start Ollama server.
    
    Returns:
        dict: Result of the start operation
    """
    # Check if already running
    if is_ollama_running():
        return {
            "success": True,
            "message": "Ollama server is already running",
            "status": get_ollama_status()
        }
    
    try:
        # Start Ollama serve process
        process = subprocess.Popen(
            ["ollama", "serve"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, 'CREATE_NO_WINDOW') else 0
        )
        
        # Wait a moment for server to start
        import time
        time.sleep(2)
        
        # Check if it started successfully
        if is_ollama_running():
            return {
                "success": True,
                "message": "Ollama server started successfully",
                "status": get_ollama_status()
            }
        else:
            # Check if process failed
            if process.poll() is not None:
                stderr = process.stderr.read().decode() if process.stderr else "Unknown error"
                return {
                    "success": False,
                    "error": f"Server failed to start: {stderr}"
                }
            
            return {
                "success": False,
                "error": "Server started but not responding"
            }
            
    except FileNotFoundError:
        return {
            "success": False,
            "error": "Ollama not found. Please install Ollama from https://ollama.ai"
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def is_ollama_running() -> bool:
    """Check if Ollama server is running.
    
    Returns:
        bool: True if server is responding, False otherwise
    """
    try:
        response = requests.get(f"{OLLAMA_BASE_URL}/api/tags", timeout=2)
        return response.status_code == 200
    except:
        return False


def get_ollama_models() -> list:
    """Get list of available Ollama models.

    Returns:
        list: List of model names
    """
    status = get_ollama_status()
    if status.get("running"):
        models = status.get("models", [])
        return [model.get("name", "unknown") for model in models]
    return []


def stop_ollama_server() -> bool:
    """Stop Ollama server.
    
    Returns:
        bool: True if successfully stopped, False otherwise
    """
    try:
        # On Windows, use taskkill to stop ollama processes
        import subprocess
        import os
        
        if os.name == 'nt':
            # Windows: use taskkill
            subprocess.run(
                ['taskkill', '/F', '/IM', 'ollama.exe'],
                capture_output=True,
                timeout=5
            )
        else:
            # Unix-like: use pkill
            subprocess.run(
                ['pkill', '-f', 'ollama'],
                capture_output=True,
                timeout=5
            )
        
        # Wait a moment for process to terminate
        import time
        time.sleep(1)
        
        # Verify it's stopped
        return not is_ollama_running()
        
    except Exception as e:
        print(f"Error stopping Ollama: {e}")
        return False
