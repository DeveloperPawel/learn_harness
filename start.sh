#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
APP="$ROOT/learnharness"

if [[ ! -d "$APP/node_modules" ]]; then
  echo "LearnHarness dependencies are missing. From $APP run: npm ci && npm run plugins:setup"
  exit 1
fi

cd "$APP"
export LH_DATA_DIR="${LH_DATA_DIR:-$ROOT/learnharness-data}"
mkdir -p "$LH_DATA_DIR"

"$ROOT/scripts/install_mermaid_plugin.sh"
"$ROOT/scripts/install_anki_venv.sh"
"$ROOT/scripts/install_anki_plugin.sh"
"$ROOT/scripts/install_teaching_quiz.sh"
"$ROOT/scripts/install_reach_venv.sh"
"$ROOT/scripts/install_teaching_research.sh"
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
