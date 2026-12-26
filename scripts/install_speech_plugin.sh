#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/plugins/speech"
DATA="${LH_DATA_DIR:-$ROOT/learnharness-data}"
DEST="$DATA/plugins/speech"

if [[ ! -x "$ROOT/.venv-pipecat/bin/python" ]]; then
  echo "Pipecat is missing. Create $ROOT/.venv-pipecat and install the local pipecat clone."
  exit 1
fi

if ! "$ROOT/.venv-pipecat/bin/python" -c "import dotenv, elevenlabs" >/dev/null 2>&1; then
  uv pip install --python "$ROOT/.venv-pipecat/bin/python" python-dotenv elevenlabs
fi

mkdir -p "$DEST/dist" "$DEST/data"
cp "$SRC/manifest.json" "$SRC/main.js" "$SRC/backend.cjs" "$SRC/styles.css" "$DEST/dist/"

python3 - << PY
import json
from pathlib import Path
root = Path("$ROOT")
data = Path("$DATA")
plugin = data / "plugins" / "speech"
config = {
    "python": str(root / ".venv-pipecat/bin/python"),
    "script": str(root / "plugins/speech/pipecat_speech.py"),
}
(plugin / "data" / "config.json").write_text(json.dumps(config, indent=2) + "\n")
state_path = data / "plugins-state.json"
state = {"version": 1, "enabled": {}, "communityEnabled": True, "catalog": {}}
if state_path.exists():
    state = json.loads(state_path.read_text())
    state["communityEnabled"] = True
    state.setdefault("enabled", {})
    state.setdefault("catalog", {})
    state["version"] = 1
    if not isinstance(state.get("automaticUpdates"), list):
        state.pop("automaticUpdates", None)
state["enabled"]["speech"] = True
state_path.write_text(json.dumps(state, indent=2) + "\n")
print(f"Installed speech plugin into {plugin}")
PY
