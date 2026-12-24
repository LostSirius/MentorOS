"""Exercise the frontend resolver against the bundled FastAPI app on loopback."""

import os
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from unittest.mock import patch

import uvicorn

SRC = Path(__file__).resolve().parents[1] / "src"


def check():
    sys.path.insert(0, str(SRC / "backend"))
    # Run with the bundled files, even if local development uses custom settings.
    with patch("dotenv.load_dotenv"), patch.dict(os.environ, SKILLS_DIR=""):
        from main import app

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 10
            while not server.started:
                if not thread.is_alive() or time.monotonic() > deadline:
                    raise RuntimeError("Local FastAPI startup failed")
                time.sleep(0.05)
            subprocess.run(
                ["node", "scripts/check-agent.cjs", str(port)],
                cwd=SRC / "frontend",
                check=True,
                timeout=45,
            )
        finally:
            server.should_exit = True
            thread.join(timeout=5)


if __name__ == "__main__":
    check()
