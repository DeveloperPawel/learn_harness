#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENV="$ROOT/.venv-reach"
PYTHON="$VENV/bin/python"
CLI="$VENV/bin/agent-reach"
SRC="$ROOT/Agent-Reach"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv is required to create $VENV."
  exit 1
fi

if [[ ! -f "$SRC/pyproject.toml" ]]; then
  echo "Agent Reach source is missing at $SRC."
  exit 1
fi

if [[ ! -x "$PYTHON" ]]; then
  echo "Creating Agent Reach Python environment at $VENV"
  uv venv "$VENV"
fi

if [[ ! -x "$CLI" ]]; then
  echo "Installing the local Agent Reach clone into $VENV"
  uv pip install --python "$PYTHON" "$SRC"
fi

"$CLI" version >/dev/null
echo "Agent Reach environment is ready at $VENV"
