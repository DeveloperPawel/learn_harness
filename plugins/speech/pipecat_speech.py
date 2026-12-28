#!/usr/bin/env python3
"""Speech bridge: ElevenLabs SDK TTS, with local Piper fallback and MLX Whisper STT."""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

from dotenv import load_dotenv
from loguru import logger

logger.remove()
logger.add(sys.stderr, level="WARNING")

from pipecat.frames.frames import ErrorFrame, TranscriptionFrame, TTSAudioRawFrame
from pipecat.services.piper.tts import PiperTTSService
from pipecat.services.whisper.stt import MLXModel, WhisperSTTServiceMLX

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(dotenv_path=ROOT / ".env.local")
load_dotenv(dotenv_path=".env.local")

VOICE = "en_US-ryan-high"
ELEVENLABS_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"
ELEVENLABS_VOICE_NAME = "Rachel"
ELEVENLABS_MODEL_ID = "eleven_v3"
MAX_TEXT = 2000
MAX_AUDIO_BYTES = 8 * 1024 * 1024


def fail(message: str) -> None:
    raise RuntimeError(message)


def clip_text(value: object) -> str:
    text = " ".join(str(value or "").split())
    if not text:
        fail("Text is required.")
    if len(text) > MAX_TEXT:
        fail("Text is too long to speak.")
    return text


def decode_audio(value: object) -> bytes:
    raw = str(value or "").strip()
    if not raw:
        fail("Audio is required.")
    try:
        audio = base64.b64decode(raw, validate=True)
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError("Audio must be base64.") from exc
    if not audio:
        fail("Audio is empty.")
    if len(audio) > MAX_AUDIO_BYTES:
        fail("Audio is too large.")
    return audio


def to_pcm16(audio: bytes, mime: str) -> bytes:
    suffix = ".webm"
    lowered = mime.lower()
    if "wav" in lowered:
        suffix = ".wav"
    elif "ogg" in lowered:
        suffix = ".ogg"
    elif "mp4" in lowered or "m4a" in lowered:
        suffix = ".mp4"
    elif "mpeg" in lowered or "mp3" in lowered:
        suffix = ".mp3"
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp) / f"input{suffix}"
        pcm = Path(tmp) / "audio.pcm"
        source.write_bytes(audio)
        result = subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(source),
                "-ac", "1", "-ar", "16000", "-f", "s16le", str(pcm),
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode != 0 or not pcm.exists():
            fail(result.stderr.strip() or "Could not decode the recording.")
        return pcm.read_bytes()


def wav_bytes(pcm: bytes, sample_rate: int, channels: int) -> bytes:
    with tempfile.SpooledTemporaryFile() as buf:
        with wave.open(buf, "wb") as wav:
            wav.setnchannels(channels)
            wav.setsampwidth(2)
            wav.setframerate(sample_rate)
            wav.writeframes(pcm)
        buf.seek(0)
        return buf.read()


def elevenlabs_key() -> str:
    return str(os.getenv("ELEVENLABS_API_KEY") or "").strip()


def speak_elevenlabs(text: str) -> dict:
    from elevenlabs.client import ElevenLabs

    api_key = elevenlabs_key()
    if not api_key:
        fail("ELEVENLABS_API_KEY is missing. Add it in Settings → Providers or .env.local.")
    client = ElevenLabs(api_key=api_key)
    response = client.text_to_speech.convert(
        voice_id=ELEVENLABS_VOICE_ID,
        model_id=ELEVENLABS_MODEL_ID,
        text=text,
    )
    audio = b"".join(response)
    if not audio:
        fail("ElevenLabs produced no speech audio.")
    return {
        "ok": True,
        "engine": "elevenlabs",
        "mime": "audio/mpeg",
        "audio": base64.b64encode(audio).decode("ascii"),
        "text": text,
        "voice": ELEVENLABS_VOICE_NAME,
        "voiceId": ELEVENLABS_VOICE_ID,
        "model": ELEVENLABS_MODEL_ID,
    }


async def speak(text: str) -> dict:
    if elevenlabs_key():
        return speak_elevenlabs(text)
    tts = PiperTTSService(settings=PiperTTSService.Settings(voice=VOICE))
    chunks: list[bytes] = []
    sample_rate = 22050
    channels = 1
    async for frame in tts.run_tts(text, "speech"):
        if isinstance(frame, ErrorFrame):
            fail(frame.error)
        if isinstance(frame, TTSAudioRawFrame):
            chunks.append(frame.audio)
            sample_rate = frame.sample_rate
            channels = frame.num_channels
    if not chunks:
        fail("Pipecat produced no speech audio.")
    wav = wav_bytes(b"".join(chunks), sample_rate, channels)
    return {
        "ok": True,
        "mime": "audio/wav",
        "sampleRate": sample_rate,
        "audio": base64.b64encode(wav).decode("ascii"),
        "text": text,
        "voice": VOICE,
    }


async def transcribe(audio_b64: object, mime: object) -> dict:
    pcm = to_pcm16(decode_audio(audio_b64), str(mime or "audio/webm"))
    stt = WhisperSTTServiceMLX(settings=WhisperSTTServiceMLX.Settings(model=MLXModel.LARGE_V3_TURBO_Q4.value))
    parts: list[str] = []
    async for frame in stt.run_stt(pcm):
        if isinstance(frame, ErrorFrame):
            fail(frame.error)
        if isinstance(frame, TranscriptionFrame) and frame.text:
            parts.append(frame.text.strip())
    text = " ".join(part for part in parts if part).strip()
    return {"ok": True, "text": text, "model": MLXModel.LARGE_V3_TURBO_Q4.value}


def status() -> dict:
    import pipecat

    tts = (
        {
            "service": "elevenlabs",
            "voice": ELEVENLABS_VOICE_NAME,
            "voiceId": ELEVENLABS_VOICE_ID,
            "model": ELEVENLABS_MODEL_ID,
        }
        if elevenlabs_key()
        else {"service": "piper", "voice": VOICE}
    )
    return {
        "ok": True,
        "engine": "elevenlabs" if elevenlabs_key() else "pipecat",
        "pipecat": getattr(pipecat, "__version__", "local"),
        "tts": tts,
        "stt": {"service": "mlx-whisper", "model": MLXModel.LARGE_V3_TURBO_Q4.value},
    }


async def handle(request: dict) -> dict:
    op = str(request.get("op") or "")
    if op == "status":
        return status()
    if op == "speak":
        return await speak(clip_text(request.get("text")))
    if op == "transcribe":
        return await transcribe(request.get("audio"), request.get("mime"))
    fail(f"Unknown operation: {op}")
    return {}


def write_result(result: dict) -> None:
    json.dump(result, sys.stdout)
    sys.stdout.write("\n")
    sys.stdout.flush()


def run_request(request: object) -> dict:
    if not isinstance(request, dict):
        fail("Invalid request.")
    return asyncio.run(handle(request))


def worker() -> int:
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
            write_result(run_request(request))
        except Exception as exc:  # noqa: BLE001
            write_result({"ok": False, "error": str(exc)})
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worker", action="store_true")
    args = parser.parse_args()
    if args.worker:
        return worker()
    try:
        write_result(run_request(json.load(sys.stdin)))
        return 0
    except Exception as exc:  # noqa: BLE001
        write_result({"ok": False, "error": str(exc)})
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
