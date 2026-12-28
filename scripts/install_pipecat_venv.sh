#!/bin/zsh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENV="$ROOT/.venv-pipecat"
PYTHON="$VENV/bin/python"
SRC="$ROOT/pipecat"

if ! command -v uv >/dev/null 2>&1; then
  echo "uv is required to create $VENV."
  exit 1
fi

if [[ ! -f "$SRC/pyproject.toml" ]]; then
  echo "Pipecat source is missing at $SRC."
  exit 1
fi

if [[ ! -x "$PYTHON" ]]; then
  echo "Creating Pipecat Python environment at $VENV"
  uv venv "$VENV"
fi

speech_ready() {
  "$PYTHON" - <<'PY' >/dev/null 2>&1
from pipecat.frames.frames import ErrorFrame, TranscriptionFrame, TTSAudioRawFrame
from pipecat.services.piper.tts import PiperTTSService
from pipecat.services.whisper.stt import MLXModel, WhisperSTTServiceMLX
import dotenv, elevenlabs
PY
}

if ! speech_ready; then
  extras="piper,whisper"
  if [[ "$(uname -s)" == "Darwin" && "$(uname -m)" == "arm64" ]]; then
    extras="piper,whisper,mlx-whisper"
  fi
  echo "Installing the local Pipecat clone into $VENV"
  uv pip install --python "$PYTHON" "${SRC}[${extras}]" python-dotenv elevenlabs
fi

speech_ready
echo "Pipecat Python environment is ready at $VENV"
