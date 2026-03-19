"""
Internal Tool: Client Request Processor

A reusable internal tool that processes voice transcripts into structured,
developer-ready plans and polished handoff packages.

Usage:
    from request_processor import ClientRequestProcessor

    processor = ClientRequestProcessor()
    result = await processor.process_transcript(
        transcript="text here",
        filename="meeting.wav",
        duration_seconds=120
    )
"""

import asyncio
import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional, List, Dict, Any, AsyncGenerator
from enum import Enum

from llm_client import call_llm_stream, call_llm_structured
from transcriber import transcribe, chunk_transcript


class ItemType(Enum):
    """Classification of transcript items."""
    REQUIREMENT = "requirement"
    CONSTRAINT = "constraint"
    ACCEPTANCE = "acceptance"
    BUG = "bug"
    QUESTION = "question"
    ACTION_ITEM = "action_item"
    CLARIFICATION_NEEDED = "clarification_needed"
    NOTE = "note"


class Priority(Enum):
    """Priority levels for items."""
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class Severity(Enum):
    """Severity levels for risks."""
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


@dataclass
class TranscriptSegment:
    """A segment of the transcript with timing."""
    text: str
    start: float
    end: float
    speaker: str = "USER"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "text": self.text,
            "start": self.start,
            "end": self.end,
            "speaker": self.speaker
        }


@dataclass
class ExtractedItem:
    """An item extracted from the transcript."""
    id: str
    type: ItemType
    text: str
    speaker: str
    timestamp_start: str
    timestamp_end: str
    confidence: float
    evidence: List[str]
    inferred: bool
    priority: Priority
    depends_on: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "type": self.type.value,
            "text": self.text,
            "speaker": self.speaker,
            "timestamp_start": self.timestamp_start,
            "timestamp_end": self.timestamp_end,
            "confidence": self.confidence,
            "evidence": self.evidence,
            "inferred": self.inferred,
            "priority": self.priority.value,
            "depends_on": self.depends_on
        }


@dataclass
class Milestone:
    """A milestone in the proposed plan."""
    milestone_id: str
    title: str
    description: str
    acceptance_criteria: List[str]
    estimate_hours: float

    def to_dict(self) -> Dict[str, Any]:
        return {
            "milestone_id": self.milestone_id,
            "title": self.title,
            "description": self.description,
            "acceptance_criteria": self.acceptance_criteria,
            "estimate_hours": self.estimate_hours
        }


@dataclass
class Task:
    """A task in the proposed plan."""
    task_id: str
    title: str
    assignee: str
    milestone_id: str
    description: str
    tech_notes: str
    files_or_apis: str
    estimate_hours: float
    priority: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "task_id": self.task_id,
            "title": self.title,
            "assignee": self.assignee,
            "milestone_id": self.milestone_id,
            "description": self.description,
            "tech_notes": self.tech_notes,
            "files_or_apis": self.files_or_apis,
            "estimate_hours": self.estimate_hours,
            "priority": self.priority
        }


@dataclass
class DataModel:
    """A data model in the proposed architecture."""
    name: str
    fields: List[Dict[str, str]]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "fields": self.fields
        }


@dataclass
class APIContract:
    """An API contract in the proposed plan."""
    path: str
    method: str
    request_schema: Dict[str, Any]
    response_schema: Dict[str, Any]
    auth: str
    notes: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "path": self.path,
            "method": self.method,
            "request_schema": self.request_schema,
            "response_schema": self.response_schema,
            "auth": self.auth,
            "notes": self.notes
        }


@dataclass
class OpenQuestion:
    """An open question that needs clarification."""
    q_id: str
    question: str
    why_needed: str
    suggested_phrasings: List[str]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "q_id": self.q_id,
            "question": self.question,
            "why_needed": self.why_needed,
            "suggested_phrasings": self.suggested_phrasings
        }


@dataclass
class RedFlagRisk:
    """A risk or red flag identified in the transcript."""
    risk: str
    severity: Severity
    mitigation: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "risk": self.risk,
            "severity": self.severity.value,
            "mitigation": self.mitigation
        }


@dataclass
class ProposedPlan:
    """The proposed implementation plan."""
    milestones: List[Milestone]
    tasks: List[Task]
    architecture_notes: str
    data_models: List[DataModel]
    api_contracts: List[APIContract]
    test_plan: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "milestones": [m.to_dict() for m in self.milestones],
            "tasks": [t.to_dict() for t in self.tasks],
            "architecture_notes": self.architecture_notes,
            "data_models": [d.to_dict() for d in self.data_models],
            "api_contracts": [a.to_dict() for a in self.api_contracts],
            "test_plan": self.test_plan
        }


@dataclass
class HandoffForLLM:
    """A condensed handoff package for another LLM."""
    brief_context: str
    explicit_tasks: List[str]
    constraints: List[str]
    priority_order: List[str]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "brief_context": self.brief_context,
            "explicit_tasks": self.explicit_tasks,
            "constraints": self.constraints,
            "priority_order": self.priority_order
        }


@dataclass
class TranscriptMeta:
    """Metadata about the transcript."""
    file: Optional[str]
    language: str
    duration_seconds: Optional[float]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "file": self.file,
            "language": self.language,
            "duration_seconds": self.duration_seconds
        }


@dataclass
class ProcessResult:
    """The complete processing result."""
    main_goal: str
    summary_human: str
    transcript_meta: TranscriptMeta
    extracted_items: List[ExtractedItem]
    proposed_plan: ProposedPlan
    handoff_for_llm: HandoffForLLM
    open_questions: List[OpenQuestion]
    red_flags_and_risks: List[RedFlagRisk]
    confidence_overall: float
    raw_transcript: str
    segments: List[TranscriptSegment]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "main_goal": self.main_goal,
            "summary_human": self.summary_human,
            "transcript_meta": self.transcript_meta.to_dict(),
            "extracted_items": [item.to_dict() for item in self.extracted_items],
            "proposed_plan": self.proposed_plan.to_dict(),
            "handoff_for_llm": self.handoff_for_llm.to_dict(),
            "open_questions": [q.to_dict() for q in self.open_questions],
            "red_flags_and_risks": [r.to_dict() for r in self.red_flags_and_risks],
            "confidence_overall": self.confidence_overall,
            "raw_transcript": self.raw_transcript,
            "segments": [seg.to_dict() for seg in self.segments]
        }


class ClientRequestProcessor:
    """
    Internal tool for processing client voice requests.

    Converts raw transcripts into structured, developer-ready plans
    with proper chunking for long inputs and streaming output support.
    """

    def __init__(self, model: str = "arcee-ai/trinity-large-preview:free"):
        self.model = model
        self._chunk_size_words = 300  # Words per chunk for long transcripts
        self._max_summary_tokens = 4000

    async def process_audio_file(
        self,
        audio_path: str,
        stream_chunks: bool = False
    ) -> AsyncGenerator[str, None]:
        """
        Process an audio file and yield streaming chunks of the result.

        Args:
            audio_path: Path to the audio file
            stream_chunks: Whether to stream the LLM response chunks

        Yields:
            JSON string chunks of the processing result
        """
        # Step 1: Transcribe
        transcribe_result = transcribe(audio_path)
        transcript_text = transcribe_result["text"]
        segments = transcribe_result["segments"]

        # Create segment objects
        segment_objs = [
            TranscriptSegment(
                text=seg["text"],
                start=seg["start"],
                end=seg["end"],
                speaker="USER"
            )
            for seg in segments
        ]

        yield json.dumps({"type": "transcription", "data": transcribe_result}) + "\n"

        # Step 2: Process transcript
        meta = TranscriptMeta(
            file=audio_path,
            language="en",  # Could detect language
            duration_seconds=None  # Could extract from audio
        )

        if stream_chunks:
            # Stream LLM response
            full_json = ""
            async for chunk in call_llm_stream(transcript_text):
                full_json += chunk
                yield json.dumps({"type": "llm_chunk", "data": chunk}) + "\n"

            try:
                parsed = json.loads(full_json)
                result = self._parse_llm_result(
                    parsed,
                    meta,
                    transcript_text,
                    segment_objs
                )
                yield json.dumps({"type": "final", "data": result.to_dict()}) + "\n"
            except json.JSONDecodeError:
                yield json.dumps({
                    "type": "error",
                    "data": "Failed to parse LLM response as JSON"
                }) + "\n"
        else:
            # Get full structured result
            result = await self.process_transcript(
                transcript_text,
                filename=audio_path,
                segments=segment_objs
            )
            yield json.dumps({"type": "final", "data": result.to_dict()}) + "\n"

    async def process_transcript(
        self,
        transcript: str,
        filename: Optional[str] = None,
        duration_seconds: Optional[float] = None,
        segments: Optional[List[TranscriptSegment]] = None
    ) -> ProcessResult:
        """
        Process a text transcript and return structured result.

        Args:
            transcript: The transcript text
            filename: Optional source filename
            duration_seconds: Optional duration of the recording
            segments: Optional transcript segments with timing

        Returns:
            ProcessResult with structured data
        """
        # Determine if chunking is needed
        word_count = len(transcript.split())

        if word_count > 1000:
            # Long transcript - use chunking and summarization
            return await self._process_long_transcript(
                transcript,
                filename,
                duration_seconds,
                segments
            )
        else:
            # Short transcript - direct processing
            return await self._process_short_transcript(
                transcript,
                filename,
                duration_seconds,
                segments
            )

    async def _process_short_transcript(
        self,
        transcript: str,
        filename: Optional[str],
        duration_seconds: Optional[float],
        segments: Optional[List[TranscriptSegment]]
    ) -> ProcessResult:
        """Process a short transcript directly."""
        meta = TranscriptMeta(
            file=filename,
            language="en",
            duration_seconds=duration_seconds
        )

        # Get structured JSON from LLM
        schema = self._get_output_schema()
        llm_json_str = await call_llm_structured(transcript, json.dumps(schema))

        try:
            llm_data = json.loads(llm_json_str)
        except json.JSONDecodeError:
            # Fallback: try to extract JSON from response
            llm_data = self._extract_json_from_response(llm_json_str)

        if not segments:
            # Create a single segment
            segments = [
                TranscriptSegment(
                    text=transcript,
                    start=0,
                    end=duration_seconds or 0,
                    speaker="USER"
                )
            ]

        return self._parse_llm_result(llm_data, meta, transcript, segments)

    async def _process_long_transcript(
        self,
        transcript: str,
        filename: Optional[str],
        duration_seconds: Optional[float],
        segments: Optional[List[TranscriptSegment]]
    ) -> ProcessResult:
        """Process a long transcript using chunking and summarization."""
        meta = TranscriptMeta(
            file=filename,
            language="en",
            duration_seconds=duration_seconds
        )

        if not segments:
            # Create segments from chunks
            words = transcript.split()
            chunks = chunk_transcript({"text": transcript}, self._chunk_size_words)
            segments = []
            for i, chunk in enumerate(chunks):
                segments.append(
                    TranscriptSegment(
                        text=chunk,
                        start=i * 10,  # Estimate
                        end=(i + 1) * 10,
                        speaker="USER"
                    )
                )

        # Process chunks and summarize
        from llm_client import summarize_chunks
        summary = await summarize_chunks(
            [seg.text for seg in segments],
            model=self.model
        )

        # Use the summary to get structured output
        schema = self._get_output_schema()
        llm_json_str = await call_llm_structured(summary, json.dumps(schema))

        try:
            llm_data = json.loads(llm_json_str)
        except json.JSONDecodeError:
            llm_data = self._extract_json_from_response(llm_json_str)

        return self._parse_llm_result(llm_data, meta, transcript, segments)

    def _parse_llm_result(
        self,
        llm_data: Dict[str, Any],
        meta: TranscriptMeta,
        raw_transcript: str,
        segments: List[TranscriptSegment]
    ) -> ProcessResult:
        """Parse LLM JSON response into ProcessResult."""
        return ProcessResult(
            main_goal=llm_data.get("main_goal", ""),
            summary_human=llm_data.get("summary_human", ""),
            transcript_meta=meta,
            extracted_items=self._parse_extracted_items(
                llm_data.get("extracted_items", [])
            ),
            proposed_plan=self._parse_proposed_plan(
                llm_data.get("proposed_plan", {})
            ),
            handoff_for_llm=self._parse_handoff(
                llm_data.get("handoff_for_llm", {})
            ),
            open_questions=self._parse_open_questions(
                llm_data.get("open_questions", [])
            ),
            red_flags_and_risks=self._parse_risks(
                llm_data.get("red_flags_and_risks", [])
            ),
            confidence_overall=llm_data.get("confidence_overall", 0.5),
            raw_transcript=raw_transcript,
            segments=segments
        )

    def _parse_extracted_items(self, items: List[Dict]) -> List[ExtractedItem]:
        result = []
        for item in items:
            try:
                result.append(ExtractedItem(
                    id=item.get("id", ""),
                    type=ItemType(item.get("type", "note")),
                    text=item.get("text", ""),
                    speaker=item.get("speaker", "USER"),
                    timestamp_start=item.get("timestamp_start", "0"),
                    timestamp_end=item.get("timestamp_end", "0"),
                    confidence=item.get("confidence", 0.5),
                    evidence=item.get("evidence", []),
                    inferred=item.get("inferred", False),
                    priority=Priority(item.get("priority", "medium")),
                    depends_on=item.get("depends_on", [])
                ))
            except ValueError:
                continue
        return result

    def _parse_proposed_plan(self, plan: Dict) -> ProposedPlan:
        return ProposedPlan(
            milestones=[
                Milestone(
                    milestone_id=m.get("milestone_id", ""),
                    title=m.get("title", ""),
                    description=m.get("description", ""),
                    acceptance_criteria=m.get("acceptance_criteria", []),
                    estimate_hours=m.get("estimate_hours", 0)
                )
                for m in plan.get("milestones", [])
            ],
            tasks=[
                Task(
                    task_id=t.get("task_id", ""),
                    title=t.get("title", ""),
                    assignee=t.get("assignee", ""),
                    milestone_id=t.get("milestone_id", ""),
                    description=t.get("description", ""),
                    tech_notes=t.get("tech_notes", ""),
                    files_or_apis=t.get("files_or_apis", ""),
                    estimate_hours=t.get("estimate_hours", 0),
                    priority=t.get("priority", "medium")
                )
                for t in plan.get("tasks", [])
            ],
            architecture_notes=plan.get("architecture_notes", ""),
            data_models=[
                DataModel(
                    name=d.get("name", ""),
                    fields=d.get("fields", [])
                )
                for d in plan.get("data_models", [])
            ],
            api_contracts=[
                APIContract(
                    path=a.get("path", ""),
                    method=a.get("method", ""),
                    request_schema=a.get("request_schema", {}),
                    response_schema=a.get("response_schema", {}),
                    auth=a.get("auth", ""),
                    notes=a.get("notes", "")
                )
                for a in plan.get("api_contracts", [])
            ],
            test_plan=plan.get("test_plan", "")
        )

    def _parse_handoff(self, handoff: Dict) -> HandoffForLLM:
        return HandoffForLLM(
            brief_context=handoff.get("brief_context", ""),
            explicit_tasks=handoff.get("explicit_tasks", []),
            constraints=handoff.get("constraints", []),
            priority_order=handoff.get("priority_order", [])
        )

    def _parse_open_questions(self, questions: List[Dict]) -> List[OpenQuestion]:
        return [
            OpenQuestion(
                q_id=q.get("q_id", ""),
                question=q.get("question", ""),
                why_needed=q.get("why_needed", ""),
                suggested_phrasings=q.get("suggested_phrasings", [])
            )
            for q in questions
        ]

    def _parse_risks(self, risks: List[Dict]) -> List[RedFlagRisk]:
        return [
            RedFlagRisk(
                risk=r.get("risk", ""),
                severity=Severity(r.get("severity", "medium")),
                mitigation=r.get("mitigation", "")
            )
            for r in risks
        ]

    def _extract_json_from_response(self, response: str) -> Dict[str, Any]:
        """Try to extract JSON from a possibly malformed response."""
        import re

        # Try to find JSON object in response
        match = re.search(r'\{.*\}', response, re.DOTALL)
        if match:
            try:
                return json.loads(match.group())
            except json.JSONDecodeError:
                pass

        # Return empty structure as fallback
        return {
            "main_goal": "Unable to parse response",
            "summary_human": response,
            "extracted_items": [],
            "proposed_plan": {
                "milestones": [],
                "tasks": [],
                "architecture_notes": "",
                "data_models": [],
                "api_contracts": [],
                "test_plan": ""
            },
            "handoff_for_llm": {
                "brief_context": "",
                "explicit_tasks": [],
                "constraints": [],
                "priority_order": []
            },
            "open_questions": [],
            "red_flags_and_risks": [],
            "confidence_overall": 0.0
        }

    def _get_output_schema(self) -> Dict[str, Any]:
        """Return the expected output schema for the LLM."""
        return {
            "main_goal": "One-sentence statement of the customer's highest-level intent",
            "summary_human": "2-5 paragraph human-readable summary with key points",
            "transcript_meta": {
                "file": "source filename or null",
                "language": "detected language",
                "duration_seconds": "recording duration or null"
            },
            "extracted_items": [
                {
                    "id": "unique identifier",
                    "type": "requirement|constraint|acceptance|bug|question|action_item|clarification_needed|note",
                    "text": "quoted text or paraphrase",
                    "speaker": "speaker label",
                    "timestamp_start": "timestamp",
                    "timestamp_end": "timestamp",
                    "confidence": 0.0,
                    "evidence": ["transcript snippets with timestamps"],
                    "inferred": False,
                    "priority": "critical|high|medium|low",
                    "depends_on": ["ids"]
                }
            ],
            "proposed_plan": {
                "milestones": [
                    {
                        "milestone_id": "m1",
                        "title": "string",
                        "description": "string",
                        "acceptance_criteria": ["..."],
                        "estimate_hours": 0
                    }
                ],
                "tasks": [
                    {
                        "task_id": "t1",
                        "title": "string",
                        "assignee": "role",
                        "milestone_id": "m1",
                        "description": "string",
                        "tech_notes": "string",
                        "files_or_apis": "string",
                        "estimate_hours": 0,
                        "priority": "..."
                    }
                ],
                "architecture_notes": "short overview",
                "data_models": [
                    {
                        "name": "ModelName",
                        "fields": [{"name": "field", "type": "string", "notes": "..."}]
                    }
                ],
                "api_contracts": [
                    {
                        "path": "/api/example",
                        "method": "POST",
                        "request_schema": {},
                        "response_schema": {},
                        "auth": "...",
                        "notes": "..."
                    }
                ],
                "test_plan": "bullet list of tests"
            },
            "handoff_for_llm": {
                "brief_context": "string <= 200 words",
                "explicit_tasks": ["actionable bullets"],
                "constraints": ["max latency, tech stack, security"],
                "priority_order": ["task ids in priority"]
            },
            "open_questions": [
                {
                    "q_id": "q1",
                    "question": "string",
                    "why_needed": "string",
                    "suggested_phrasings": ["short"]
                }
            ],
            "red_flags_and_risks": [
                {
                    "risk": "string",
                    "severity": "critical|high|medium|low",
                    "mitigation": "string"
                }
            ],
            "confidence_overall": 0.0
        }


# Convenience function for quick usage
async def process_request(
    transcript: str,
    filename: Optional[str] = None,
    model: str = "arcee-ai/trinity-large-preview:free"
) -> Dict[str, Any]:
    """
    Quick function to process a transcript request.

    Args:
        transcript: The transcript text to process
        filename: Optional source filename
        model: The model to use for processing

    Returns:
        Dict containing the full structured result
    """
    processor = ClientRequestProcessor(model=model)
    result = await processor.process_transcript(transcript, filename=filename)
    return result.to_dict()


# Convenience function for processing audio files
async def process_audio(
    audio_path: str,
    stream: bool = False,
    model: str = "arcee-ai/trinity-large-preview:free"
):
    """
    Quick function to process an audio file.

    Args:
        audio_path: Path to the audio file
        stream: Whether to stream results
        model: The model to use for processing

    Yields:
        Streaming chunks of the processing result if stream=True
    """
    processor = ClientRequestProcessor(model=model)
    async for chunk in processor.process_audio_file(audio_path, stream_chunks=stream):
        yield chunk
