import os
import asyncio
import json
from openai import AsyncOpenAI, OpenAI
from dotenv import load_dotenv
from typing import Optional, Dict, Any, List

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

OPENROUTER_API_URL = "https://openrouter.ai/api/v1"
OLLAMA_API_URL = os.getenv("OLLAMA_API_URL", "http://localhost:11434/v1")
OLLAMA_DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen3.5:2b")

# Fast & cheap models for quick processing
FAST_MODEL = os.getenv("OPENROUTER_FAST_MODEL", "nvidia/nemotron-3-nano-30b-a3b:free")
# Default balanced model - fast and cheap
DEFAULT_MODEL = os.getenv("OPENROUTER_DEFAULT_MODEL", "nvidia/nemotron-3-nano-30b-a3b:free")

_fallback_models_raw = os.getenv(
    "OPENROUTER_FALLBACK_MODELS",
    "nvidia/nemotron-3-nano-30b-a3b:free,arcee-ai/trinity-large-preview:free",
)
FALLBACK_MODELS = [m.strip() for m in _fallback_models_raw.split(",") if m.strip()]

# Prompt template cache
_prompt_cache: Dict[str, str] = {}


def _ordered_model_candidates(model: Optional[str], use_fast: bool) -> List[str]:
    primary = model if model else (FAST_MODEL if use_fast else DEFAULT_MODEL)
    candidates = [primary, *FALLBACK_MODELS]
    # Deduplicate while preserving order
    return list(dict.fromkeys(candidates))


def _is_model_unavailable_error(exc: Exception) -> bool:
    message = str(exc).lower()
    indicators = (
        "no endpoints found",
        "model not found",
        "404",
        "invalid model",
    )
    return any(indicator in message for indicator in indicators)

def load_prompt(path="prompt.txt") -> str:
    """Load prompt template with caching."""
    if path in _prompt_cache:
        return _prompt_cache[path]
    
    base_dir = os.path.dirname(os.path.abspath(__file__))
    full_path = os.path.join(base_dir, path)
    with open(full_path, "r", encoding="utf-8") as f:
        content = f.read()
        _prompt_cache[path] = content
        return content

def call_llm(transcript, model="nvidia/nemotron-3-nano-30b-a3b:free"):
    """
    Synchronous wrapper for LLM calls (used by tkinter app).
    Collects all chunks into a single response.
    """
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise RuntimeError("OPENROUTER_API_KEY not set")

    client = OpenAI(
        base_url=OPENROUTER_API_URL,
        api_key=api_key,
    )

    system_prompt = load_prompt()

    response = client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": transcript}
        ],
        stream=True
    )

    full_response = ""
    for chunk in response:
        if chunk.choices[0].delta.content:
            full_response += chunk.choices[0].delta.content

    return full_response


async def call_llm_stream(transcript, model="nvidia/nemotron-3-nano-30b-a3b:free"):
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise RuntimeError("OPENROUTER_API_KEY not set")

    client = AsyncOpenAI(
        base_url=OPENROUTER_API_URL,
        api_key=api_key,
    )

    system_prompt = load_prompt()

    response = await client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": transcript}
        ],
        stream=True
    )

    async for chunk in response:
        if chunk.choices[0].delta.content:
            yield chunk.choices[0].delta.content

async def call_llm_structured(
    transcript,
    schema,
    model: Optional[str] = None,
    llm_provider: Optional[str] = None,
    prompt_template=None,
    examples=None,
    timeout: float = 120.0,
    use_fast: bool = False,
    is_custom_prompt: bool = False
):
    """
    Call LLM with structured output.

    Args:
        transcript: The input text/transcript to process
        schema: JSON schema for structured output
        model: Model to use (overrides use_fast if specified)
        prompt_template: Optional custom prompt template with {{INPUT}} placeholder
        examples: Optional list of example input/output pairs for few-shot prompting
        timeout: Request timeout in seconds (default 120s - increased for complex transcripts)
        use_fast: Use faster model for quick processing (default False)
        is_custom_prompt: If True, return raw text instead of forcing JSON schema (default False)

    Returns:
        JSON response from LLM (or raw text if is_custom_prompt=True)
    """
    provider = (llm_provider or os.getenv("DEFAULT_LLM_PROVIDER", "openrouter")).strip().lower()
    print(f"[DEBUG llm_client] llm_provider param received: '{llm_provider}'")
    print(f"[DEBUG llm_client] DEFAULT_LLM_PROVIDER env: '{os.getenv('DEFAULT_LLM_PROVIDER')}'")
    print(f"[DEBUG llm_client] Final selected provider: '{provider}'")
    if provider not in ("openrouter", "ollama"):
        raise RuntimeError(f"Unsupported llm_provider: {llm_provider}")

    if provider == "openrouter":
        api_key = os.getenv("OPENROUTER_API_KEY")
        if not api_key:
            raise RuntimeError("OPENROUTER_API_KEY not set")
        model_candidates = _ordered_model_candidates(model, use_fast)
        client = AsyncOpenAI(
            base_url=OPENROUTER_API_URL,
            api_key=api_key,
            timeout=timeout
        )
    else:
        # Ollama local server uses an OpenAI-compatible endpoint.
        model_candidates = [model or OLLAMA_DEFAULT_MODEL]
        client = AsyncOpenAI(
            base_url=OLLAMA_API_URL,
            api_key=os.getenv("OLLAMA_API_KEY", "ollama"),
            timeout=timeout
        )

    # Use custom prompt template if provided, otherwise use default system prompt
    if prompt_template:
        if "{{INPUT}}" in prompt_template:
            system_prompt = prompt_template.replace("{{INPUT}}", "(see below)")
        else:
            system_prompt = prompt_template
        print(f"[DEBUG llm_client] Using custom prompt_template: {system_prompt[:200]}...")
    else:
        system_prompt = load_prompt()
        print(f"[DEBUG llm_client] Using default system prompt")

    # Build messages - custom prompts return raw text, standard prompts force JSON schema
    if is_custom_prompt:
        # Custom prompt: no schema constraint, return raw text
        messages = [
            {"role": "system", "content": system_prompt},
        ]
        print(f"[DEBUG llm_client] Custom prompt mode - no JSON schema constraint")
    else:
        # Standard prompt: force JSON schema compliance
        messages = [
            {"role": "system", "content": f"{system_prompt}\n\nIMPORTANT: You must return valid JSON matching this schema: {schema}"},
        ]

    # Add examples for few-shot prompting
    if examples and isinstance(examples, list):
        for example in examples:
            ex_input = example.get("input") or example.get("text")
            ex_output = example.get("output") or example.get("response")
            if ex_input and ex_output:
                messages.append({"role": "user", "content": ex_input})
                messages.append({"role": "assistant", "content": ex_output if isinstance(ex_output, str) else json.dumps(ex_output)})

    # Final user message
    messages.append({"role": "user", "content": transcript})

    try:
        last_error: Optional[Exception] = None

        for candidate_model in model_candidates:
            try:
                if provider == "openrouter":
                    # Only force JSON format for non-custom prompts
                    response_kwargs = {
                        "model": candidate_model,
                        "messages": messages,
                    }
                    if not is_custom_prompt:
                        response_kwargs["response_format"] = {"type": "json_object"}
                    
                    response = await asyncio.wait_for(
                        client.chat.completions.create(**response_kwargs),
                        timeout=timeout
                    )
                else:
                    response = await asyncio.wait_for(
                        client.chat.completions.create(
                            model=candidate_model,
                            messages=messages,
                        ),
                        timeout=timeout
                    )
                return response.choices[0].message.content
            except Exception as e:
                last_error = e
                if _is_model_unavailable_error(e):
                    continue
                raise

        raise RuntimeError(
            f"All configured models failed. Tried: {', '.join(model_candidates)}. Last error: {last_error}"
        )
    except asyncio.TimeoutError:
        raise RuntimeError(
            f"LLM request timed out after {timeout}s. "
            f"This can happen with long transcripts or complex prompts. "
            f"Try: (1) using a shorter transcript, (2) using a simpler prompt, "
            f"or (3) passing a longer timeout value to this function."
        )
    except Exception as e:
        raise RuntimeError(f"LLM request failed: {str(e)}")

async def summarize_chunks(chunks, model="nvidia/nemotron-3-nano-30b-a3b:free"):
    """
    Summarizes multiple chunks of text into a cohesive summary.
    """
    api_key = os.getenv("OPENROUTER_API_KEY")
    client = AsyncOpenAI(base_url=OPENROUTER_API_URL, api_key=api_key)
    
    summaries = []
    for chunk in chunks:
        resp = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": "Summarize the following transcript segment concisely."},
                {"role": "user", "content": chunk}
            ]
        )
        summaries.append(resp.choices[0].message.content)
    
    # Final merge summary
    final_resp = await client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": "Combine these partial summaries into one final, structured summary with key points."},
            {"role": "user", "content": "\n\n".join(summaries)}
        ]
    )
    return final_resp.choices[0].message.content
