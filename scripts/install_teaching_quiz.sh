#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/plugins/teaching-quiz"
DATA="${LH_DATA_DIR:-$ROOT/learnharness-data}"
DEST="$DATA/plugins/teaching-quiz"

if [[ ! -d "$SRC/node_modules/esbuild" || ! -d "$SRC/node_modules/mermaid" ]]; then
  npm --prefix "$SRC" install
fi

npm --prefix "$SRC" run build

mkdir -p "$DEST/dist" "$DEST/data"
cp "$SRC/dist/manifest.json" "$SRC/dist/main.js" "$SRC/dist/backend.cjs" "$SRC/dist/styles.css" "$SRC/dist/drills.cjs" "$DEST/dist/"

python3 - << PY
import json
from pathlib import Path
data = Path("$DATA")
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
state["enabled"]["teaching-quiz"] = True
state_path.write_text(json.dumps(state, indent=2) + "\n")
print(f"Installed teaching quiz plugin into {data / 'plugins' / 'teaching-quiz'}")
PY
