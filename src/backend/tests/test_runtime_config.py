"""Read only temporary fixtures. No installed key or service is required."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from runtime_config import configure_environment


class RuntimeSettingsTest(unittest.TestCase):
    def load(self, backend="", frontend="", **environment):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, environment, clear=True):
            root = Path(tmp)
            for name, filename, text in [("backend", ".env", backend), ("frontend", ".env.local", frontend)]:
                (root / name).mkdir()
                (root / name / filename).write_text(text, encoding="utf-8")
            configure_environment(root / "backend")
            return dict(os.environ)

    def test_empty_example_does_not_mask_a_configured_backend(self):
        env = self.load(
            backend="OPENAI_API_KEY=backend\nOPENAI_MODEL=fixture\nPORT=8123",
            frontend="OPENAI_API_KEY=\nPORT=3000\nSKILLS_DIR=wrong",
        )
        self.assertEqual(env["OPENAI_API_KEY"], "backend")
        self.assertEqual(env["OPENAI_MODEL"], "fixture")
        self.assertEqual(env["PORT"], "8123")
        self.assertNotIn("SKILLS_DIR", env)

    def test_a_different_frontend_provider_cannot_take_over_the_backend(self):
        env = self.load(
            backend="OPENAI_API_KEY=backend\nOPENAI_BASE_URL=http://localhost:4000/v1",
            frontend="ANTHROPIC_API_KEY=frontend\nOPENAI_API_BASE=http://localhost:5000",
        )
        self.assertNotIn("ANTHROPIC_API_KEY", env)
        self.assertEqual(env["OPENAI_BASE_URL"], "http://localhost:4000/v1")

    def test_shared_key_uses_its_own_gateway_and_does_not_import_frontend_port(self):
        for base, expected in [("http://localhost:4000/", "http://localhost:4000/v1"),
                               ("https://example.invalid/compat/", "https://example.invalid/compat")]:
            with self.subTest(base=base):
                env = self.load(
                    backend="OPENAI_API_KEY=\nOPENAI_BASE_URL=https://api.openai.com/v1",
                    frontend=f"OPENAI_API_KEY=frontend\nOPENAI_API_BASE={base}\nPORT=3000",
                )
                self.assertEqual(env["OPENAI_API_KEY"], "frontend")
                self.assertEqual(env["OPENAI_BASE_URL"], expected)
                self.assertNotIn("PORT", env)

    def test_process_settings_take_precedence_and_whitespace_is_ignored(self):
        env = self.load(
            backend="OPENAI_API_KEY=backend\nOPENAI_MODEL=custom",
            OPENAI_API_KEY="process", OPENAI_MODEL="  ",
        )
        self.assertEqual(env["OPENAI_API_KEY"], "process")
        self.assertEqual(env["OPENAI_MODEL"], "custom")
