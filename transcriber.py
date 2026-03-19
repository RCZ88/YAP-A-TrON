import os
import shutil
import logging
from typing import Optional, Callable

logger = logging.getLogger(__name__)

# Try to import whisper, handle potential system policy blocks on DLLs
try:
    import whisper
    WHISPER_AVAILABLE = True
    IMPORT_ERROR = None
except ImportError as e:
    WHISPER_AVAILABLE = False
    IMPORT_ERROR = str(e)
    logger.error(f"Whisper import failed: {e}. Audio transcription will be unavailable.")

# Lazy load model to avoid memory issues during imports
_model = None

def get_model():
    global _model
    if not WHISPER_AVAILABLE:
        raise ImportError(f"Whisper transcription engine is unavailable on this system: {IMPORT_ERROR}")

    if _model is None:
        try:
            _model = whisper.load_model("base")
        except Exception as e:
            logger.error(f"Failed to load Whisper model: {e}")
            raise RuntimeError(f"Failed to initialize transcription engine: {e}")
    return _model

def transcribe(audio_path, progress_callback: Optional[Callable[[float], None]] = None):
    """
    Transcribe audio file to text.

    Args:
        audio_path: Path to the audio file
        progress_callback: Optional callback function that receives progress (0.0 to 1.0)

    Returns:
        Dictionary with 'text' and 'segments' keys
    """
    if not WHISPER_AVAILABLE:
        raise ImportError(
            f"Transcription engine blocked by system policy or not installed correctly. Error: {IMPORT_ERROR}. "
            "Please use Manual Entry mode instead."
        )

    if not shutil.which("ffmpeg"):
        raise RuntimeError(
            "ffmpeg is not installed or not on PATH. Install ffmpeg, then restart the server."
        )

    model = get_model()

    # Report start
    if progress_callback:
        progress_callback(0.05)  # 5% - starting

    try:
        # Get audio duration for progress estimation
        duration = None
        try:
            import wave
            with wave.open(audio_path, 'rb') as wf:
                frames = wf.getnframes()
                rate = wf.getframerate()
                duration = frames / float(rate)
        except:
            pass  # Fallback if we can't read the file

        # Report progress before transcription
        if progress_callback:
            progress_callback(0.15)  # 15% - loaded, starting transcription

        # Transcribe
        result = model.transcribe(audio_path, verbose=False)

        # Report completion
        if progress_callback:
            progress_callback(1.0)  # 100% - complete

    except FileNotFoundError as exc:
        raise RuntimeError(
            "Audio decoding failed because ffmpeg is unavailable. Install ffmpeg and retry."
        ) from exc
    except Exception as e:
        logger.error(f"Transcription error: {e}")
        raise RuntimeError(f"Transcription failed: {e}")

    # Return both text and segments for timestamps
    return {
        "text": result["text"],
        "segments": [
            {
                "start": segment["start"],
                "end": segment["end"],
                "text": segment["text"].strip()
            }
            for segment in result.get("segments", [])
        ],
        "duration": duration,
        "progress": 1.0  # Always return 100% on completion
    }

def chunk_transcript(transcript_data, chunk_size_words=100):
    """
    Splits transcript into chunks for summarization if it's too long.
    """
    text = transcript_data.get("text", "")
    words = text.split()
    chunks = []
    for i in range(0, len(words), chunk_size_words):
        chunks.append(" ".join(words[i:i + chunk_size_words]))
    return chunks
