import logging
import os
import sys
from contextlib import asynccontextmanager
from typing import AsyncGenerator


def _resolve_level(level_name: str) -> int:
    value = (level_name or "INFO").upper()
    return getattr(logging, value, logging.INFO)


def setup_rich_logging() -> None:
    """
    Set up Rich colored logging handler.
    Call this AFTER uvicorn has initialized its logging.
    """
    level = _resolve_level(os.getenv("LOG_LEVEL", "INFO"))

    try:
        from rich.logging import RichHandler
        from rich.console import Console
    except Exception:
        logging.basicConfig(
            level=level,
            format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
            force=True,
        )
        logging.getLogger(__name__).warning(
            "Rich is not installed; using plain Python logging formatter"
        )
        return False

    # Create a Rich console with force terminal for PyCharm compatibility
    console = Console(force_terminal=True, color_system="auto")

    # Create Rich handler with markup and traceback support
    rich_handler = RichHandler(
        console=console,
        rich_tracebacks=True,
        show_path=False,
        markup=True,
        show_time=True,
        show_level=True,
        tracebacks_show_locals=False,
    )

    # Configure root logger
    logging.basicConfig(
        level=level,
        format="%(message)s",
        handlers=[rich_handler],
        force=True,
    )

    logging.captureWarnings(True)
    
    # Override uvicorn loggers to use Rich handler
    uvicorn_loggers = ["uvicorn", "uvicorn.error", "uvicorn.access", "uvicorn.asgi"]
    for logger_name in uvicorn_loggers:
        logger = logging.getLogger(logger_name)
        logger.setLevel(level)
        # Remove existing handlers
        for handler in logger.handlers[:]:
            logger.removeHandler(handler)
        # Add Rich handler
        logger.addHandler(rich_handler)
        logger.propagate = False

    logging.getLogger(__name__).info("[green]Rich colored logging enabled[/green]")
    return True


@asynccontextmanager
async def lifespan(app) -> AsyncGenerator[None, None]:
    """
    FastAPI lifespan handler to set up Rich logging after uvicorn starts.
    Use this in your FastAPI app: app = FastAPI(lifespan=lifespan)
    """
    # Startup: Configure Rich logging
    setup_rich_logging()
    
    yield
    # Shutdown: Nothing to clean up


def configure_logging() -> None:
    """
    Legacy function - kept for backward compatibility.
    Use setup_rich_logging() with lifespan handler instead.
    """
    setup_rich_logging()

