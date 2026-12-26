#!/usr/bin/env python3
"""JSON CRUD bridge for a local Anki collection."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from anki.collection import Collection
from anki.notes import NoteId


def fail(message: str) -> None:
    json.dump({"ok": False, "error": message}, sys.stdout)
    sys.stdout.write("\n")
    raise SystemExit(1)


def required_text(value, label: str) -> str:
    if not isinstance(value, str) or not value.strip():
        fail(f"{label} must not be blank.")
    return value.strip()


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
    return {
        "id": int(note.id),
        "front": fields.get("Front", ""),
        "back": fields.get("Back", ""),
        "fields": fields,
        "tags": list(note.tags),
        "deck": deck_name,
        "cards": cards,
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


def handle(col: Collection, request: dict) -> dict:
    op = request.get("op")
    if op == "status":
        decks = col.decks.all_names_and_ids()
        notes = col.find_notes("")
        return {
            "ok": True,
            "collection": col.path,
            "deckCount": len(decks),
            "noteCount": len(notes),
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
    if op == "create_note":
        deck_name = required_text(request.get("deck") or "Default", "Deck name")
        front = required_text(request.get("front"), "Front")
        back = required_text(request.get("back"), "Back")
        tags = request.get("tags") or []
        if not isinstance(tags, list) or any(not isinstance(tag, str) for tag in tags):
            fail("Tags must be a list of strings.")
        model = col.models.by_name("Basic")
        if not model:
            fail("The Basic note type is missing from this collection.")
        deck_id = col.decks.id(deck_name)
        note = col.new_note(model)
        note["Front"] = front
        note["Back"] = back
        note.tags = [tag.strip() for tag in tags if tag.strip()]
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
        if "front" in request:
            note["Front"] = required_text(request.get("front"), "Front")
        if "back" in request:
            note["Back"] = required_text(request.get("back"), "Back")
        if "tags" in request:
            tags = request.get("tags")
            if not isinstance(tags, list) or any(not isinstance(tag, str) for tag in tags):
                fail("Tags must be a list of strings.")
            note.tags = [tag.strip() for tag in tags if tag.strip()]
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
