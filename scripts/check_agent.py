"""Exercise the frontend resolver against the bundled FastAPI app on loopback."""

import os
import subprocess
import sys
from unittest.mock import patch

from dev import SRC, local_api


def check():
    sys.path.insert(0, str(SRC / "backend"))
    # Run with the bundled files, even if local development uses custom settings.
    with patch("runtime_config.configure_environment"), patch.dict(os.environ, SKILLS_DIR=""):
        from main import app

    with local_api(app) as port:
        subprocess.run(
            ["node", "scripts/check-agent.cjs", str(port)],
            cwd=SRC / "frontend",
            check=True,
            timeout=45,
        )


if __name__ == "__main__":
    check()
