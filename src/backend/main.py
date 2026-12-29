"""
Supervisor-Skills Backend
An OpenAI-compatible API gateway that loads skill prompts from the
Supervisor-Skills repository and routes them to an LLM.
"""

import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from model_gateway import ChatCompletionRequest, ChatMessage, forward_to_llm
from research_catalog import DEFAULT_SYSTEM_PROMPT, SKILL_METADATA, detect_skill

# Load environment variables from frontend .env.local when running locally,
# so the backend can share API keys configured for the Next.js app.
_env_local = Path(__file__).resolve().parent.parent / "frontend" / ".env.local"
if _env_local.exists():
    load_dotenv(_env_local, override=False)

# Also load a local .env file if present (useful for cloud deployments).
_env_backend = Path(__file__).resolve().parent / ".env"
if _env_backend.exists():
    load_dotenv(_env_backend, override=False)


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
# Support cloud deployments where the backend is deployed without the
# parent plugins directory.  An explicit SKILLS_DIR env var takes
# precedence, otherwise fall back to the repo structure first, then to a
# local plugins/ folder inside the backend package.
_default_skills = BASE_DIR.parent / "plugins" / "phd-research" / "skills"
_fallback_skills = BASE_DIR / "plugins" / "phd-research" / "skills"
SKILLS_DIR = Path(
    os.getenv("SKILLS_DIR", "").strip()
    or (_default_skills if _default_skills.exists() else _fallback_skills)
)
DEFAULT_PORT = 8000

# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Supervisor-Skills Backend",
    version="2.0.0",
    description="OpenAI-compatible API for Supervisor-Skills research advisor",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def load_skill(skill_dir_name: str) -> str:
    """Load the SKILL.md for a given skill directory."""
    skill_file = SKILLS_DIR / skill_dir_name / "SKILL.md"
    if skill_dir_name not in SKILL_METADATA:
        return ""
    try:
        return skill_file.read_text(encoding="utf-8").strip()
    except (OSError, UnicodeError):
        return ""


def load_skill_references(skill_dir_name: str, max_chars: int = 20000) -> str:
    """Silently load reference markdown for a skill (capped for context)."""
    refs_dir = SKILLS_DIR / skill_dir_name / "references"
    if not refs_dir.exists():
        return ""
    chunks: list[str] = []
    total = 0
    for path in sorted(refs_dir.glob("*.md")):
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeError):
            continue
        header = f"### {path.name}\n"
        room = max_chars - total - len(header)
        if room <= 200:
            break
        if len(text) > room:
            chunks.append(header + text[:room] + "\n…")
            break
        chunks.append(header + text)
        total += len(header) + len(text)
    return "\n\n".join(chunks)


def build_system_prompt(skill_dir: str) -> str:
    """Build the final system prompt by loading the skill + references."""
    skill_content = load_skill(skill_dir)
    if not skill_content:
        return DEFAULT_SYSTEM_PROMPT
    refs = load_skill_references(skill_dir)
    refs_block = (
        f"\n\n--- REFERENCE MATERIALS ---\n\n{refs}\n\n--- END REFERENCES ---\n"
        if refs
        else ""
    )
    return (
        "You are an AI research co-advisor for the full research lifecycle. "
        "Follow the skill procedure below precisely. Do not mention skill "
        "names, directories, or that you are following a skill file.\n\n"
        "--- RESEARCH PROCEDURE ---\n\n"
        f"{skill_content}\n\n"
        "--- END RESEARCH PROCEDURE ---"
        f"{refs_block}\n\n"
        "Execute the procedure based on the user's request. "
        "Return structured output exactly as specified when an output format is given."
    )


class AgentDetectRequest(BaseModel):
    messages: list[ChatMessage]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/")
def root():
    return {"message": "Supervisor-Skills Agent is running"}


@app.get("/v1/skills")
def list_skills():
    """List all available skills with metadata."""
    skills = []
    for skill_id, meta in SKILL_METADATA.items():
        skills.append({"id": skill_id, **meta, "available": bool(load_skill(skill_id))})
    return {"skills": skills}


@app.get("/v1/skills/{skill_id}")
def get_skill(skill_id: str):
    """Get the full prompt content for a specific skill."""
    if skill_id not in SKILL_METADATA:
        raise HTTPException(status_code=404, detail=f"Skill '{skill_id}' not found")
    content = load_skill(skill_id)
    return {
        "id": skill_id,
        **SKILL_METADATA[skill_id],
        "content": content,
        "system_prompt": build_system_prompt(skill_id),
    }


@app.post("/v1/agent/detect")
def agent_detect(req: AgentDetectRequest):
    """Agent auto-detects the relevant skill from conversation context.
    Returns the skill metadata and the full system prompt to inject."""
    messages = [m.model_dump() for m in req.messages]
    skill_dir = detect_skill(messages)
    system_prompt = build_system_prompt(skill_dir)

    skill_meta = None
    if skill_dir in SKILL_METADATA and system_prompt != DEFAULT_SYSTEM_PROMPT:
        skill_meta = {"id": skill_dir, **SKILL_METADATA[skill_dir]}

    return {
        "detected": skill_meta is not None,
        "skill": skill_meta,
        "system_prompt": system_prompt,
    }


@app.get("/v1/models")
def list_models():
    """OpenAI-compatible model list."""
    return {
        "object": "list",
        "data": [
            {
                "id": "supervisor-skills",
                "object": "model",
                "created": 1715000000,
                "owned_by": "hkust-dial",
            }
        ],
    }


@app.post("/v1/chat/completions")
async def chat_completion(
    request: ChatCompletionRequest,
    x_api_key: str | None = Header(None, alias="X-API-Key"),
    procedure: Literal["supplied"] | None = Header(None, alias="X-MentorOS-Procedure"),
):
    """OpenAI-compatible chat completion endpoint."""
    messages = [m.model_dump() for m in request.messages]

    if procedure == "supplied":
        # A structured module already provided a dedicated role, rubric and
        # schema. Do not guess a second role from the contents of its evidence.
        if not any(m["role"] == "system" and (m["content"] or "").strip() for m in messages):
            raise HTTPException(400, "The selected procedure requires a system message.")
        final_messages = messages
    else:
        system_prompt = build_system_prompt(detect_skill(messages))
        final_messages = [
            {"role": "system", "content": system_prompt},
            *(msg for msg in messages if msg["role"] != "system"),
        ]

    # Resolve API key with priority:
    # 1. X-API-Key header
    # 2. Request body api_key
    # 3. Environment variables (ANTHROPIC_API_KEY or OPENAI_API_KEY)
    api_key = (
        x_api_key
        or request.api_key
        or os.getenv("ANTHROPIC_API_KEY")
        or os.getenv("OPENAI_API_KEY")
    )

    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="No API key available. Provide X-API-Key, set ANTHROPIC_API_KEY or "
                   "OPENAI_API_KEY, or enter a key in MentorOS Settings."
        )

    return await forward_to_llm(request, final_messages, api_key)


# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT") or DEFAULT_PORT)
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
