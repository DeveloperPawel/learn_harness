#!/usr/bin/env python3
"""JSON CRUD bridge for a local Anki collection."""

from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

from anki.collection import Collection
from anki.notes import NoteId
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(dotenv_path=ROOT / ".env.local")
load_dotenv(dotenv_path=".env.local")

RICH_MODEL = "LearnHarness Rich"
PLACEMENTS = {"above", "below", "left", "right", "center"}
ALIGNS = {"left", "center", "right"}
LANGUAGES = {"en", "es"}
CHARTS = {"line", "bar", "scatter"}
BLOCK_TYPES = {"text", "audio", "image", "diagram", "plot"}
ELEVENLABS_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"
ELEVENLABS_VOICE_NAME = "Rachel"
ELEVENLABS_MODEL_ID = "eleven_v3"
MAX_TEXT = 2000
MAX_AUDIO_BYTES = 8 * 1024 * 1024
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_BLOCKS = 20
MIME_BY_EXT = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}


def fail(message: str) -> None:
    json.dump({"ok": False, "error": message}, sys.stdout)
    sys.stdout.write("\n")
    raise SystemExit(1)


def required_text(value, label: str) -> str:
    if not isinstance(value, str) or not value.strip():
        fail(f"{label} must not be blank.")
    return value.strip()


def optional_text(value, label: str, limit: int) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        fail(f"{label} must be a string.")
    text = value.strip()
    if len(text) > limit:
        fail(f"{label} is too long.")
    return text


def elevenlabs_key() -> str:
    return str(os.getenv("ELEVENLABS_API_KEY") or "").strip()


def media_dir(col: Collection) -> Path:
    path = Path(col.media.dir())
    path.mkdir(parents=True, exist_ok=True)
    return path


def safe_media_name(name: str) -> str:
    raw = required_text(name, "Media filename")
    base = Path(raw).name
    if base != raw or base in {".", ".."} or "/" in raw or "\\" in raw:
        fail("Media filename must be a plain file name.")
    return base


def mime_for(name: str) -> str:
    return MIME_BY_EXT.get(Path(name).suffix.lower(), "application/octet-stream")


def write_media(col: Collection, desired: str, data: bytes) -> str:
    if not data:
        fail("Media file is empty.")
    return col.media.write_data(desired, data)


def hashed_name(prefix: str, data: bytes, ext: str) -> str:
    digest = hashlib.sha256(data).hexdigest()[:16]
    return f"{prefix}-{digest}{ext}"


def ensure_rich_model(col: Collection):
    existing = col.models.by_name(RICH_MODEL)
    if existing:
        return existing
    model = col.models.new(RICH_MODEL)
    for name in ("Front", "Back", "Layout"):
        col.models.add_field(model, col.models.new_field(name))
    template = col.models.new_template("Card 1")
    template["qfmt"] = "{{Front}}"
    template["afmt"] = "{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}"
    col.models.add_template(model, template)
    col.models.add(model)
    saved = col.models.by_name(RICH_MODEL)
    if not saved:
        fail("Could not create the LearnHarness Rich note type.")
    return saved


def parse_layout(raw: str) -> dict | None:
    text = (raw or "").strip()
    if not text:
        return None
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    return data


def basic_layout(front: str, back: str) -> dict:
    return {
        "front": [{"type": "text", "content": front, "placement": "center", "align": "left"}],
        "back": [{"type": "text", "content": back, "placement": "center", "align": "left"}],
    }


def side_text(blocks: list[dict]) -> str:
    parts = []
    for block in blocks:
        kind = block.get("type")
        if kind == "text" and block.get("content"):
            parts.append(str(block["content"]))
        elif kind == "audio" and block.get("text"):
            parts.append(str(block["text"]))
        elif kind == "diagram" and block.get("source"):
            parts.append(str(block["source"]))
        elif kind == "image" and block.get("alt"):
            parts.append(str(block["alt"]))
        elif kind == "plot":
            spec = block.get("spec") or {}
            title = spec.get("title") if isinstance(spec, dict) else ""
            parts.append(str(title or "Plot"))
    return "\n\n".join(part.strip() for part in parts if str(part).strip())


def note_payload(col: Collection, note_id: int) -> dict:
    note = col.get_note(NoteId(note_id))
    cards = []
    deck_name = ""
    for card in note.cards():
        deck = col.decks.get(card.did)
        name = deck["name"] if deck else ""
        if not deck_name:
            deck_name = name
        cards.append(
            {
                "id": int(card.id),
                "deck": name,
                "queue": int(card.queue),
                "due": int(card.due),
            }
        )
    fields = {name: note[name] for name in note.keys()}
    model_name = note.note_type()["name"]
    layout = parse_layout(fields.get("Layout", "")) if model_name == RICH_MODEL else None
    if not layout:
        layout = basic_layout(fields.get("Front", ""), fields.get("Back", ""))
    return {
        "id": int(note.id),
        "front": fields.get("Front", ""),
        "back": fields.get("Back", ""),
        "fields": fields,
        "tags": list(note.tags),
        "deck": deck_name,
        "cards": cards,
        "model": model_name,
        "rich": model_name == RICH_MODEL,
        "layout": layout,
    }


def open_collection(path: Path) -> Collection:
    path.parent.mkdir(parents=True, exist_ok=True)
    return Collection(str(path))


def deck_payload(col: Collection, name: str) -> dict:
    deck_id = col.decks.id_for_name(name)
    if not deck_id:
        fail(f"Deck not found: {name}")
    note_ids = col.find_notes(f'deck:"{name}"')
    return {"id": int(deck_id), "name": name, "noteCount": len(note_ids)}


def speak_elevenlabs(text: str, language: str) -> bytes:
    from elevenlabs.client import ElevenLabs

    api_key = elevenlabs_key()
    if not api_key:
        fail("ELEVENLABS_API_KEY is missing. Add it in Settings → Providers or .env.local.")
    client = ElevenLabs(api_key=api_key)
    kwargs = {
        "voice_id": ELEVENLABS_VOICE_ID,
        "model_id": ELEVENLABS_MODEL_ID,
        "text": text,
        "language_code": language,
    }
    response = client.text_to_speech.convert(**kwargs)
    audio = b"".join(response)
    if not audio:
        fail("ElevenLabs produced no speech audio.")
    if len(audio) > MAX_AUDIO_BYTES:
        fail("Speech audio is too large.")
    return audio


def save_speech(col: Collection, text: str, language: str) -> dict:
    spoken = required_text(text, "Speech text")
    if len(spoken) > MAX_TEXT:
        fail("Speech text is too long.")
    lang = (language or "en").strip().lower()
    if lang not in LANGUAGES:
        fail("Language must be en or es.")
    audio = speak_elevenlabs(spoken, lang)
    filename = write_media(col, hashed_name(f"speech-{lang}", audio, ".mp3"), audio)
    return {
        "file": filename,
        "language": lang,
        "text": spoken,
        "voice": ELEVENLABS_VOICE_NAME,
        "mime": "audio/mpeg",
    }


def download_image(url: str) -> tuple[bytes, str]:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        fail("Image URL must be http or https.")
    request = urllib.request.Request(url, headers={"User-Agent": "LearnHarness-Anki/0.3"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            content_type = str(response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            data = response.read(MAX_IMAGE_BYTES + 1)
    except urllib.error.URLError as error:
        fail(f"Could not download the image: {error}")
    if not data:
        fail("Downloaded image is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        fail("Image is too large.")
    ext = {
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/gif": ".gif",
        "image/webp": ".webp",
        "image/svg+xml": ".svg",
    }.get(content_type)
    if not ext:
        suffix = Path(parsed.path).suffix.lower()
        ext = suffix if suffix in {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"} else ".png"
        if ext == ".jpeg":
            ext = ".jpg"
    return data, ext


def save_image_bytes(col: Collection, data: bytes, ext: str) -> str:
    return write_media(col, hashed_name("image", data, ext), data)


def save_image_url(col: Collection, url: str) -> dict:
    data, ext = download_image(required_text(url, "Image URL"))
    filename = save_image_bytes(col, data, ext)
    return {"file": filename, "mime": mime_for(filename), "url": url}


def normalize_plot_spec(raw) -> dict:
    if not isinstance(raw, dict):
        fail("Plot spec must be an object.")
    chart = str(raw.get("chart") or "line").strip().lower()
    if chart not in CHARTS:
        fail("Plot chart must be line, bar, or scatter.")
    series_raw = raw.get("series")
    if not isinstance(series_raw, list) or not series_raw:
        fail("Plot series must be a non-empty list.")
    series = []
    for index, item in enumerate(series_raw):
        if not isinstance(item, dict):
            fail("Each plot series must be an object.")
        ys = item.get("y")
        if not isinstance(ys, list) or not ys:
            fail("Each plot series needs a y list.")
        try:
            y_vals = [float(value) for value in ys]
        except (TypeError, ValueError):
            fail("Plot y values must be numbers.")
        xs = item.get("x")
        if xs is None:
            x_vals = list(range(1, len(y_vals) + 1))
        elif not isinstance(xs, list) or len(xs) != len(y_vals):
            fail("Plot x values must match y values.")
        else:
            x_vals = xs
        series.append(
            {
                "name": optional_text(item.get("name"), f"Series {index + 1} name", 80) or f"Series {index + 1}",
                "x": x_vals,
                "y": y_vals,
            }
        )
    return {
        "chart": chart,
        "title": optional_text(raw.get("title"), "Plot title", 120),
        "xlabel": optional_text(raw.get("xlabel"), "Plot x label", 80),
        "ylabel": optional_text(raw.get("ylabel"), "Plot y label", 80),
        "series": series,
    }


def render_plot_png(spec: dict) -> bytes:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    figure, axis = plt.subplots(figsize=(6.4, 4.0), dpi=120)
    chart = spec["chart"]
    for item in spec["series"]:
        xs = item["x"]
        ys = item["y"]
        numeric_x = all(isinstance(value, (int, float)) and not isinstance(value, bool) for value in xs)
        if chart == "bar":
            labels = [str(value) for value in xs]
            axis.bar(labels, ys, label=item["name"])
        elif chart == "scatter":
            if not numeric_x:
                fail("Scatter plots need numeric x values.")
            axis.scatter([float(value) for value in xs], ys, label=item["name"])
        else:
            if numeric_x:
                axis.plot([float(value) for value in xs], ys, marker="o", label=item["name"])
            else:
                axis.plot([str(value) for value in xs], ys, marker="o", label=item["name"])
    if spec["title"]:
        axis.set_title(spec["title"])
    if spec["xlabel"]:
        axis.set_xlabel(spec["xlabel"])
    if spec["ylabel"]:
        axis.set_ylabel(spec["ylabel"])
    if len(spec["series"]) > 1:
        axis.legend()
    axis.grid(True, alpha=0.25)
    figure.tight_layout()
    buffer = io.BytesIO()
    figure.savefig(buffer, format="png")
    plt.close(figure)
    data = buffer.getvalue()
    if not data:
        fail("Plot rendering produced no image.")
    return data


def save_plot(col: Collection, spec_raw) -> dict:
    spec = normalize_plot_spec(spec_raw)
    data = render_plot_png(spec)
    filename = write_media(col, hashed_name("plot", data, ".png"), data)
    return {"file": filename, "mime": "image/png", "spec": spec}


def placement_of(block: dict) -> str:
    value = str(block.get("placement") or "below").strip().lower()
    if value not in PLACEMENTS:
        fail("Placement must be above, below, left, right, or center.")
    return value


def align_of(block: dict) -> str:
    value = str(block.get("align") or "left").strip().lower()
    if value not in ALIGNS:
        fail("Align must be left, center, or right.")
    return value


def normalize_block(col: Collection, raw, label: str) -> dict:
    if isinstance(raw, str):
        return {"type": "text", "content": required_text(raw, label), "placement": "center", "align": "left"}
    if not isinstance(raw, dict):
        fail(f"{label} blocks must be objects.")
    kind = str(raw.get("type") or "").strip().lower()
    if kind not in BLOCK_TYPES:
        fail(f"{label} block type must be text, audio, image, diagram, or plot.")
    placement = placement_of(raw)
    if kind == "text":
        return {
            "type": "text",
            "content": required_text(raw.get("content") or raw.get("text"), f"{label} text"),
            "placement": placement,
            "align": align_of(raw),
        }
    if kind == "audio":
        filename = str(raw.get("file") or "").strip()
        language = str(raw.get("language") or "en").strip().lower() or "en"
        text = str(raw.get("text") or "").strip()
        if filename:
            filename = safe_media_name(filename)
            if not (media_dir(col) / filename).exists():
                fail(f"Audio file not found: {filename}")
        else:
            saved = save_speech(col, text, language)
            filename = saved["file"]
            language = saved["language"]
            text = saved["text"]
        return {
            "type": "audio",
            "file": filename,
            "language": language if language in LANGUAGES else "en",
            "text": text,
            "placement": placement,
        }
    if kind == "image":
        filename = str(raw.get("file") or "").strip()
        url = str(raw.get("url") or "").strip()
        if filename:
            filename = safe_media_name(filename)
            if not (media_dir(col) / filename).exists():
                fail(f"Image file not found: {filename}")
        elif url:
            filename = save_image_url(col, url)["file"]
        else:
            fail(f"{label} image needs a file or url.")
        return {
            "type": "image",
            "file": filename,
            "url": url,
            "alt": optional_text(raw.get("alt"), f"{label} image alt", 200),
            "placement": placement,
        }
    if kind == "diagram":
        return {
            "type": "diagram",
            "source": required_text(raw.get("source") or raw.get("content"), f"{label} diagram"),
            "placement": placement,
        }
    filename = str(raw.get("file") or "").strip()
    spec = raw.get("spec") if isinstance(raw.get("spec"), dict) else raw
    if filename:
        filename = safe_media_name(filename)
        if not (media_dir(col) / filename).exists():
            fail(f"Plot file not found: {filename}")
        saved_spec = normalize_plot_spec(spec) if isinstance(raw.get("spec"), dict) else None
    else:
        saved = save_plot(col, spec)
        filename = saved["file"]
        saved_spec = saved["spec"]
    block = {"type": "plot", "file": filename, "placement": placement}
    if saved_spec:
        block["spec"] = saved_spec
    return block


def normalize_side(col: Collection, value, label: str) -> list[dict]:
    if isinstance(value, str):
        return [normalize_block(col, value, label)]
    if not isinstance(value, list) or not value:
        fail(f"{label} must be text or a non-empty list of blocks.")
    if len(value) > MAX_BLOCKS:
        fail(f"{label} has too many blocks.")
    return [normalize_block(col, item, label) for item in value]


def is_rich_side(value) -> bool:
    return isinstance(value, list)


def parse_tags(tags) -> list[str]:
    if tags is None:
        return []
    if not isinstance(tags, list) or any(not isinstance(tag, str) for tag in tags):
        fail("Tags must be a list of strings.")
    return [tag.strip() for tag in tags if tag.strip()]


def apply_rich_fields(note, layout: dict) -> None:
    front_text = side_text(layout["front"]) or "Rich card"
    back_text = side_text(layout["back"]) or "Rich card"
    note["Front"] = front_text
    note["Back"] = back_text
    note["Layout"] = json.dumps(layout, ensure_ascii=False)


def replace_side_text(blocks: list[dict], text: str, label: str) -> list[dict]:
    content = required_text(text, label)
    updated = []
    replaced = False
    for block in blocks:
        if not replaced and block.get("type") == "text":
            next_block = dict(block)
            next_block["content"] = content
            updated.append(next_block)
            replaced = True
        else:
            updated.append(block)
    if not replaced:
        updated.insert(0, {"type": "text", "content": content, "placement": "center", "align": "left"})
    return updated


def handle(col: Collection, request: dict) -> dict:
    op = request.get("op")
    if op == "status":
        decks = col.decks.all_names_and_ids()
        notes = col.find_notes("")
        media = media_dir(col)
        return {
            "ok": True,
            "collection": col.path,
            "media": str(media),
            "deckCount": len(decks),
            "noteCount": len(notes),
            "elevenlabs": bool(elevenlabs_key()),
        }
    if op == "list_decks":
        decks = []
        for item in col.decks.all_names_and_ids():
            note_ids = col.find_notes(f'deck:"{item.name}"')
            decks.append({"id": int(item.id), "name": item.name, "noteCount": len(note_ids)})
        return {"ok": True, "decks": decks}
    if op == "get_deck":
        name = required_text(request.get("name"), "Deck name")
        return {"ok": True, "deck": deck_payload(col, name)}
    if op == "create_deck":
        name = required_text(request.get("name"), "Deck name")
        deck_id = col.decks.id(name)
        return {"ok": True, "deck": deck_payload(col, name) | {"id": int(deck_id)}}
    if op == "rename_deck":
        name = required_text(request.get("name"), "Deck name")
        new_name = required_text(request.get("new_name"), "New deck name")
        deck_id = col.decks.id_for_name(name)
        if not deck_id:
            fail(f"Deck not found: {name}")
        if new_name != name and col.decks.id_for_name(new_name):
            fail(f"Deck already exists: {new_name}")
        col.decks.rename(deck_id, new_name)
        return {"ok": True, "deck": deck_payload(col, new_name)}
    if op == "delete_deck":
        name = required_text(request.get("name"), "Deck name")
        if name == "Default":
            fail("The Default deck cannot be deleted.")
        deck_id = col.decks.id_for_name(name)
        if not deck_id:
            fail(f"Deck not found: {name}")
        col.decks.remove([deck_id])
        return {"ok": True, "deleted": name}
    if op == "search_notes":
        query = request.get("query") or ""
        if not isinstance(query, str):
            fail("Query must be a string.")
        limit = request.get("limit", 50)
        if not isinstance(limit, int) or limit < 1 or limit > 200:
            fail("Limit must be an integer from 1 to 200.")
        ids = list(col.find_notes(query))[:limit]
        return {"ok": True, "notes": [note_payload(col, int(note_id)) for note_id in ids]}
    if op == "get_note":
        note_id = request.get("id")
        if not isinstance(note_id, int):
            fail("Note id must be an integer.")
        try:
            return {"ok": True, "note": note_payload(col, note_id)}
        except Exception:
            fail(f"Note not found: {note_id}")
    if op == "speak_card_audio":
        saved = save_speech(col, request.get("text"), request.get("language") or "en")
        return {"ok": True, **saved}
    if op == "attach_image":
        saved = save_image_url(col, request.get("url"))
        return {"ok": True, **saved}
    if op == "render_plot":
        saved = save_plot(col, request.get("spec") if "spec" in request else request)
        return {"ok": True, **saved}
    if op == "get_media":
        filename = safe_media_name(request.get("file"))
        path = media_dir(col) / filename
        if not path.is_file():
            fail(f"Media file not found: {filename}")
        data = path.read_bytes()
        if len(data) > MAX_IMAGE_BYTES and not filename.lower().endswith(".mp3"):
            fail("Media file is too large.")
        if len(data) > MAX_AUDIO_BYTES:
            fail("Media file is too large.")
        return {
            "ok": True,
            "file": filename,
            "mime": mime_for(filename),
            "data": base64.b64encode(data).decode("ascii"),
        }
    if op == "create_note":
        deck_name = required_text(request.get("deck") or "Default", "Deck name")
        tags = parse_tags(request.get("tags") or [])
        rich = is_rich_side(request.get("front")) or is_rich_side(request.get("back"))
        deck_id = col.decks.id(deck_name)
        if rich:
            layout = {
                "front": normalize_side(col, request.get("front"), "Front"),
                "back": normalize_side(col, request.get("back"), "Back"),
            }
            model = ensure_rich_model(col)
            note = col.new_note(model)
            apply_rich_fields(note, layout)
        else:
            front = required_text(request.get("front"), "Front")
            back = required_text(request.get("back"), "Back")
            model = col.models.by_name("Basic")
            if not model:
                fail("The Basic note type is missing from this collection.")
            note = col.new_note(model)
            note["Front"] = front
            note["Back"] = back
        note.tags = tags
        col.add_note(note, deck_id)
        return {"ok": True, "note": note_payload(col, int(note.id))}
    if op == "update_note":
        note_id = request.get("id")
        if not isinstance(note_id, int):
            fail("Note id must be an integer.")
        try:
            note = col.get_note(NoteId(note_id))
        except Exception:
            fail(f"Note not found: {note_id}")
        model_name = note.note_type()["name"]
        rich_update = is_rich_side(request.get("front")) or is_rich_side(request.get("back"))
        if rich_update and model_name != RICH_MODEL:
            fail("Rich layout updates need a LearnHarness Rich card. Create a new rich card instead.")
        if model_name == RICH_MODEL:
            layout = parse_layout(note["Layout"]) or basic_layout(note["Front"], note["Back"])
            if "front" in request:
                if is_rich_side(request.get("front")):
                    layout["front"] = normalize_side(col, request.get("front"), "Front")
                else:
                    layout["front"] = replace_side_text(layout.get("front") or [], request.get("front"), "Front")
            if "back" in request:
                if is_rich_side(request.get("back")):
                    layout["back"] = normalize_side(col, request.get("back"), "Back")
                else:
                    layout["back"] = replace_side_text(layout.get("back") or [], request.get("back"), "Back")
            apply_rich_fields(note, layout)
        else:
            if "front" in request:
                note["Front"] = required_text(request.get("front"), "Front")
            if "back" in request:
                note["Back"] = required_text(request.get("back"), "Back")
        if "tags" in request:
            note.tags = parse_tags(request.get("tags"))
        col.update_note(note)
        if "deck" in request:
            deck_name = required_text(request.get("deck"), "Deck name")
            deck_id = col.decks.id(deck_name)
            card_ids = [card.id for card in note.cards()]
            col.set_deck(card_ids, deck_id)
        return {"ok": True, "note": note_payload(col, note_id)}
    if op == "delete_note":
        note_id = request.get("id")
        if not isinstance(note_id, int):
            fail("Note id must be an integer.")
        try:
            col.get_note(NoteId(note_id))
        except Exception:
            fail(f"Note not found: {note_id}")
        col.remove_notes([NoteId(note_id)])
        return {"ok": True, "deleted": note_id}
    fail(f"Unknown operation: {op}")
    return {"ok": False, "error": "unreachable"}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--collection", required=True)
    args = parser.parse_args()
    try:
        request = json.load(sys.stdin)
    except json.JSONDecodeError as error:
        fail(f"Invalid JSON: {error}")
    if not isinstance(request, dict):
        fail("Request must be a JSON object.")
    col = open_collection(Path(args.collection))
    try:
        result = handle(col, request)
    except SystemExit:
        raise
    except Exception as error:
        fail(str(error))
    finally:
        col.close()
    json.dump(result, sys.stdout)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
