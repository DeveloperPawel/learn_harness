#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/plugins/topview"
DATA="${LH_DATA_DIR:-$ROOT/learnharness-data}"
DEST="$DATA/plugins/topview"

if [[ ! -f "$ROOT/topview-browser/.cursor-plugin/plugin.json" ]]; then
  echo "Topview plugin source is missing at $ROOT/topview-browser."
  exit 1
fi

mkdir -p "$DEST/dist" "$DEST/data"
cp "$SRC/manifest.json" "$SRC/main.js" "$SRC/backend.cjs" "$SRC/styles.css" "$DEST/dist/"

python3 - << PY
import json
from pathlib import Path
data = Path("$DATA")
plugin = data / "plugins" / "topview"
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
state["enabled"]["topview"] = True
state_path.write_text(json.dumps(state, indent=2) + "\n")
print(f"Installed topview plugin into {plugin}")
PY
