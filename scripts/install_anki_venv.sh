#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENV="$ROOT/.venv-anki"
PYTHON="$VENV/bin/python"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv is required to create $VENV."
  exit 1
fi

if [[ ! -x "$PYTHON" ]]; then
  echo "Creating Anki Python environment at $VENV"
  uv venv "$VENV"
fi

if ! "$PYTHON" -c "import anki" >/dev/null 2>&1; then
  echo "Installing Anki Python library into $VENV"
  uv pip install --python "$PYTHON" "anki==26.11"
fi

if ! "$PYTHON" -c "import dotenv, elevenlabs, matplotlib" >/dev/null 2>&1; then
  echo "Installing Anki plugin Python packages into $VENV"
  uv pip install --python "$PYTHON" python-dotenv elevenlabs matplotlib
fi

"$PYTHON" -c "import anki, dotenv, elevenlabs, matplotlib"
echo "Anki Python environment is ready at $VENV"
