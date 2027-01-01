"""Run the local research API and frontend in a single terminal."""

import os
import shutil
import socket
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from pathlib import Path

import uvicorn

SRC = Path(__file__).resolve().parents[1] / "src"


@contextmanager
def local_api(app, port=0, log_level="warning"):
    """Own a loopback socket until both startup and shutdown have finished."""
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", port))
        server = uvicorn.Server(uvicorn.Config(app, log_level=log_level))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 10
            while not server.started:
                if not thread.is_alive() or time.monotonic() > deadline:
                    raise RuntimeError("Local FastAPI startup failed")
                time.sleep(0.05)
            yield sock.getsockname()[1]
        finally:
            server.should_exit = True
            thread.join(timeout=5)


def main():
    backend, frontend = SRC / "backend", SRC / "frontend"
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm or not (frontend / "node_modules/next/package.json").is_file():
        sys.exit("Install Node.js and run npm ci --prefix src/frontend first.")

    # Do not forward credentials loaded from backend/.env into the frontend.
    browser_env = os.environ.copy()
    browser_env.pop("PORT", None)
    os.chdir(backend)
    sys.path.insert(0, str(backend))
    from main import DEFAULT_PORT, app

    port = int(os.getenv("PORT") or DEFAULT_PORT)
    with local_api(app, port, "info") as actual_port:
        print(f"Research API on http://127.0.0.1:{actual_port} (Ctrl+C to stop)", flush=True)
        result = subprocess.run([npm, "run", "dev"], cwd=frontend, env=browser_env)
        return result.returncode


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
