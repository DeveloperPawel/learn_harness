#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/plugins/anki-flashcards"
DATA="${LH_DATA_DIR:-$ROOT/learnharness-data}"
DEST="$DATA/plugins/anki-flashcards"

"$ROOT/scripts/install_anki_venv.sh"

if [[ ! -d "$SRC/node_modules/esbuild" || ! -d "$SRC/node_modules/mermaid" ]]; then
  npm --prefix "$SRC" install
fi

npm --prefix "$SRC" run build

mkdir -p "$DEST/dist" "$DEST/data"
cp "$SRC/dist/manifest.json" "$SRC/dist/main.js" "$SRC/dist/backend.cjs" "$SRC/dist/styles.css" "$DEST/dist/"

python3 - << PY
import json
from pathlib import Path
root = Path("$ROOT")
data = Path("$DATA")
plugin = data / "plugins" / "anki-flashcards"
config = {
    "python": str(root / ".venv-anki/bin/python"),
    "script": str(root / "plugins/anki-flashcards/anki_crud.py"),
    "collection": str(plugin / "data" / "collection.anki2"),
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
state["enabled"]["anki-flashcards"] = True
state_path.write_text(json.dumps(state, indent=2) + "\n")
print(f"Installed Anki flashcards plugin into {plugin}")
PY
