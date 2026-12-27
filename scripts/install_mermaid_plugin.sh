#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/plugins/mermaid-diagrams"
DATA="${LH_DATA_DIR:-$ROOT/learnharness-data}"
DEST="$DATA/plugins/mermaid-diagrams"

if [[ ! -d "$ROOT/mermaid" ]]; then
  echo "Mermaid source is missing at $ROOT/mermaid."
  exit 1
fi

if [[ ! -d "$SRC/node_modules/mermaid" || ! -d "$SRC/node_modules/esbuild" ]]; then
  npm --prefix "$SRC" install
fi

npm --prefix "$SRC" run build

mkdir -p "$DEST/dist" "$DEST/data"
cp "$SRC/dist/manifest.json" "$SRC/dist/main.js" "$SRC/dist/backend.cjs" "$SRC/dist/styles.css" "$DEST/dist/"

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
state["enabled"]["mermaid-diagrams"] = True
state_path.write_text(json.dumps(state, indent=2) + "\n")
print(f"Installed mermaid diagrams plugin into {data / 'plugins' / 'mermaid-diagrams'}")
PY
