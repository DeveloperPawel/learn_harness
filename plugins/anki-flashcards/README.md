# Anki flashcards

LearnHarness community plugin that lets teaching and practice agents create, read, update, and delete decks and cards in a local Anki collection.

The collection is stored at `learnharness-data/plugins/anki-flashcards/data/collection.anki2`. Media files live beside it in `collection.media`. The cloned Anki source lives in `anki/`. Card operations use Anki's Python library from `.venv-anki`.

Plain Basic cards still work. Rich cards use the `LearnHarness Rich` note type. Front and Back can be text or a list of blocks: text, ElevenLabs audio, images, Mermaid diagrams, and plots. Text can include `$...$` and `$$...$$` math. Each block can sit above, below, left, right, or center.

English card audio uses the Rachel voice. Spanish card audio uses the same ElevenLabs `eleven_v3` model with language `es`. The API key is `ELEVENLABS_API_KEY`, saved in **Settings → Providers** or loaded from `.env.local`.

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
- `anki_speak_card_audio`
- `anki_attach_image`
- `anki_render_plot`

Enable **Community plugins**, then enable **Anki flashcards**. Restart LearnHarness after installing or updating the plugin.

Open **Anki flashcards** from the sidebar to create, rename, and delete decks, browse cards, play Front and Back audio, and reveal the answer. Manual card create stays text-only. Rich media comes from the agent tools.
