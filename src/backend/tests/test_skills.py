"""Check local startup defaults without connecting to an LLM provider."""

import os
import unittest
from pathlib import Path
from unittest.mock import patch

from dotenv import dotenv_values
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
SAMPLE_ENV = dotenv_values(BACKEND / ".env.example")

with patch.dict(os.environ, SAMPLE_ENV), patch("dotenv.load_dotenv"):
    import main


class LocalSkillsTest(unittest.TestCase):
    def test_examples_match_local_server(self):
        frontend = dotenv_values(BACKEND.parent / "frontend" / ".env.local.example")
        url = f"http://127.0.0.1:{main.DEFAULT_PORT}"
        self.assertEqual(SAMPLE_ENV["PORT"], str(main.DEFAULT_PORT))
        self.assertEqual(frontend["SUPERVISOR_SKILLS_BACKEND_URL"], url)
        self.assertEqual(frontend["NEXT_PUBLIC_SUPERVISOR_SKILLS_BACKEND_URL"], url)

    def test_blank_directory_uses_bundled_skills(self):
        with TestClient(main.app) as client:
            response = client.get("/v1/skills")
            self.assertEqual(response.status_code, 200)
            skills = response.json()["skills"]
            self.assertTrue(skills)
            self.assertEqual([s["id"] for s in skills if not s["available"]], [])

            response = client.post(
                "/v1/agent/detect",
                json={"messages": [{"role": "user", "content": "文献综述"}]},
            )
            self.assertEqual(response.status_code, 200)
            result = response.json()
            self.assertEqual(result["skill"]["id"], "literature-review")
            self.assertNotEqual(result["system_prompt"], main.DEFAULT_SYSTEM_PROMPT)
