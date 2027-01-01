"""Local Supervisor settings. Never import the frontend's PORT or storage paths."""

import os
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values


def _values(file: Path) -> dict[str, str]:
    if not file.is_file():
        return {}
    return {key: value.strip() for key, value in dotenv_values(file).items()
            if value and value.strip()}


def configure_environment(backend: Path) -> None:
    local = _values(backend / ".env")
    providers = ("ANTHROPIC", "OPENAI")
    # Keep a configured backend independent, including a backend that chooses
    # OpenAI while the frontend has a different Anthropic key.
    has_key = any(
        os.getenv(name, "").strip() or local.get(name)
        for name in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY")
    )
    if not has_key:
        shared = _values(backend.parent / "frontend" / ".env.local")
        for provider in providers:
            key = provider + "_API_KEY"
            if key not in shared:
                continue
            local[key] = shared[key]
            for field in ("_MODEL", "_BASE_URL"):
                name = provider + field
                if name in shared:
                    local[name] = shared[name]
            # The frontend uses a different variable for a compatible gateway.
            # A bare origin means /v1. Keep a configured API prefix unchanged.
            if provider == "OPENAI" and shared.get("OPENAI_API_BASE"):
                base = shared["OPENAI_API_BASE"].rstrip("/")
                local["OPENAI_BASE_URL"] = base if urlsplit(base).path else base + "/v1"

    for key, value in local.items():
        if not os.getenv(key, "").strip():
            os.environ[key] = value
