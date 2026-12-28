#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/plugins/speech"
DATA="${LH_DATA_DIR:-$ROOT/learnharness-data}"
DEST="$DATA/plugins/speech"

"$ROOT/scripts/install_pipecat_venv.sh"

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
