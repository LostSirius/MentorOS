# Run from any directory. Prefer a project virtual environment over the system Python.
param([switch]$CheckOnly)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$frontend = Join-Path $root "src\frontend"
if (-not (Test-Path -LiteralPath (Join-Path $frontend "node_modules\next\package.json"))) {
    throw "Install the frontend with npm ci --prefix src/frontend first."
}
if (-not (Get-Command node.exe -ErrorAction SilentlyContinue) -or
    -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    throw "Install Node.js and npm first."
}
$python = @(
    (Join-Path $root ".venv\Scripts\python.exe")
    (Join-Path $root "src\backend\.venv\Scripts\python.exe")
    (Get-Command python.exe -ErrorAction SilentlyContinue).Source
) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1

if (-not $python) { throw "Create a Python 3.10+ virtual environment in .venv first." }
& $python -c "import sys; sys.exit('MentorOS requires Python 3.10 or newer.') if sys.version_info < (3, 10) else None; import fastapi, uvicorn, httpx, dotenv, multipart"
if ($LASTEXITCODE -ne 0) {
    throw "Check the interpreter and install the backend requirements with $python -m pip install -r src/backend/requirements.txt"
}
$entry = if ($CheckOnly) { "check_agent.py" } else { "dev.py" }
& $python (Join-Path $PSScriptRoot $entry)
if ($LASTEXITCODE -ne 0) { throw "MentorOS exited with code $LASTEXITCODE." }
