#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
APP="$ROOT/learnharness"

if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required to set up LearnHarness."
  exit 1
fi

if [[ ! -x "$APP/node_modules/.bin/next" || ! -x "$APP/node_modules/.bin/electron" ]]; then
  echo "Installing LearnHarness npm dependencies"
  (cd "$APP" && npm ci)
fi

need_plugin_setup=0
for plugin in "$APP"/plugins/*/; do
  [[ -f "${plugin}package.json" ]] || continue
  if [[ ! -d "${plugin}node_modules" ]]; then
    need_plugin_setup=1
    break
  fi
  if grep -q '"sdk"' "${plugin}package.json" && [[ ! -d "${plugin}.sdk" ]]; then
    need_plugin_setup=1
    break
  fi
done

if (( need_plugin_setup )); then
  echo "Setting up LearnHarness source plugins"
  (cd "$APP" && npm run plugins:setup)
fi

cd "$APP"
export LH_DATA_DIR="${LH_DATA_DIR:-$ROOT/learnharness-data}"
mkdir -p "$LH_DATA_DIR"

if [[ -f "$ROOT/.env.local" ]]; then
  set -a
  source "$ROOT/.env.local"
  set +a
fi

"$ROOT/scripts/install_mermaid_plugin.sh"
"$ROOT/scripts/install_anki_venv.sh"
"$ROOT/scripts/install_anki_plugin.sh"
"$ROOT/scripts/install_teaching_quiz.sh"
"$ROOT/scripts/install_reach_venv.sh"
"$ROOT/scripts/install_teaching_research.sh"
"$ROOT/scripts/install_pipecat_venv.sh"
"$ROOT/scripts/install_speech_plugin.sh"
"$ROOT/scripts/install_topview_plugin.sh"
"$ROOT/scripts/connect_docker_models.sh" || true

echo "Starting LearnHarness"
echo "Learning data: $LH_DATA_DIR"
echo "Open the desktop window and connect a model in Settings."

# Refresh Docker discovery after the server is up. Startup stays successful
# when Docker has no models or LearnHarness is still launching.
(
  WAIT_FOR_LH=1 "$ROOT/scripts/connect_docker_models.sh" || true
) &

exec npm run desktop:dev
