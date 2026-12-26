# Anki flashcards

LearnHarness community plugin that lets teaching and practice agents create, read, update, and delete decks and cards in a local Anki collection.

The collection is stored at `learnharness-data/plugins/anki-flashcards/data/collection.anki2`. The cloned Anki source lives in `anki/`. Card operations use Anki's Python library from `.venv-anki`.

## Agent tools

- `anki_status`
- `anki_list_decks`
- `anki_get_deck`
- `anki_create_deck`
- `anki_rename_deck`
- `anki_delete_deck`
- `anki_search_notes`
- `anki_get_note`
- `anki_create_note`
- `anki_update_note`
- `anki_delete_note`

Enable **Community plugins**, then enable **Anki flashcards**. Restart LearnHarness after installing or updating the plugin.

Open **Anki flashcards** from the sidebar to create, rename, and delete decks, and to browse and edit cards by hand.
