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

python_supported() {
  [[ -x "$PYTHON" ]] && "$PYTHON" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)'
}

if ! python_supported; then
  echo "Creating Pipecat Python environment at $VENV"
  rm -rf "$VENV"
  uv venv --python 3.12 "$VENV"
fi

speech_ready() {
  "$PYTHON" - <<'PY' >/dev/null 2>&1
from pipecat.frames.frames import ErrorFrame, TranscriptionFrame, TTSAudioRawFrame
from pipecat.services.piper.tts import PiperTTSService
from pipecat.services.whisper.stt import MLXModel, WhisperSTTServiceMLX
import dotenv, elevenlabs, onnxruntime
PY
}

# Current onnxruntime wheels are Apple Silicon and macOS 14+ only.
# Intel Macs and older macOS need the last release that still ships those wheels.
onnxruntime_requirement() {
  if [[ "$(uname -s)" == "Darwin" ]]; then
    local macos_major
    macos_major="$(sw_vers -productVersion)"
    macos_major="${macos_major%%.*}"
    if [[ "$(uname -m)" == "x86_64" || "$macos_major" -lt 14 ]]; then
      echo "onnxruntime==1.23.2"
      return
    fi
  fi
  echo "onnxruntime"
}

if ! speech_ready; then
  extras="piper,whisper"
  if [[ "$(uname -s)" == "Darwin" && "$(uname -m)" == "arm64" ]]; then
    extras="piper,whisper,mlx-whisper"
  fi
  ort_requirement="$(onnxruntime_requirement)"
  echo "Installing the local Pipecat clone into $VENV"
  install_args=(--python "$PYTHON" "${SRC}[${extras}]" python-dotenv elevenlabs "$ort_requirement")
  override_file=""
  if [[ "$ort_requirement" == "onnxruntime==1.23.2" ]]; then
    override_file="$(mktemp)"
    print -r -- "$ort_requirement" > "$override_file"
    install_args=(--overrides "$override_file" "${install_args[@]}")
  fi
  uv pip install "${install_args[@]}"
  if [[ -n "$override_file" ]]; then
    rm -f "$override_file"
  fi
fi

speech_ready
echo "Pipecat Python environment is ready at $VENV"
