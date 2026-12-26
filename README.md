# Study harness

This folder is a local study harness built on [LearnHarness](https://github.com/amosblomqvist/learnharness), [Anki](https://github.com/ankitects/anki), [AI Quiz Generator](https://github.com/quentin-mckay/AI-Quiz-Generator), [Agent Reach](https://github.com/Panniantong/Agent-Reach), [Pipecat](https://github.com/pipecat-ai/pipecat), [Topview](https://github.com/topviewai/plugins), and [token-crunch](https://github.com/micaelmalta/token-crunch). Teach and Practice sessions run in LearnHarness. Flashcards live in a local Anki collection. Teaching quizzes cover multiple choice, short answer, and coding. The teacher can research public web pages, YouTube captions, and GitHub repositories. Speech lets the teaching and practice agents speak with ElevenLabs text to speech. Topview lets the teaching agent generate lesson images. Teach and Practice compress model-facing tool output with a token-crunch port; the saved transcript stays complete.

## Layout

| Path | What it is |
| --- | --- |
| `learnharness/` | LearnHarness 0.9.3 |
| `learnharness-data/` | Sessions, settings, and plugin data |
| `anki/` | Cloned Anki source from https://github.com/ankitects/anki |
| `plugins/anki-flashcards/` | LearnHarness plugin that lets agents CRUD Anki cards |
| `AI-Quiz-Generator/` | Cloned AI Quiz Generator source from https://github.com/quentin-mckay/AI-Quiz-Generator |
| `plugins/teaching-quiz/` | Teaching quiz plugin with multiple choice, short answer, coding, and timers |
| `Agent-Reach/` | Cloned Agent Reach source from https://github.com/Panniantong/Agent-Reach |
| `plugins/teaching-research/` | Teaching research plugin for web, YouTube, and GitHub |
| `pipecat/` | Cloned Pipecat source from https://github.com/pipecat-ai/pipecat |
| `plugins/speech/` | Agent speech plugin using the ElevenLabs Python SDK |
| `.env.local` | Local ElevenLabs API key for teaching speech |
| `topview-browser/` | Official Topview browser plugin 1.1.15 from https://github.com/topviewai/plugins |
| `plugins/topview/` | Teaching-agent image generation through the Topview browser MCP |
| `token-crunch/` | Cloned token-crunch source from https://github.com/micaelmalta/token-crunch |
| `scripts/connect_docker_models.sh` | Probes Docker Model Runner and connects already-pulled models |
| `study/` | Optional curriculum map and session prompts |
| `start.sh` | Starts LearnHarness in desktop mode |

## Start studying

1. Run `./start.sh` from this folder.
2. In LearnHarness, open **Settings → Providers** and connect a model. Choose **Strong**, **Cheap**, and **Vision** models. The current slots stay on OpenAI: Strong `openai/gpt-6.2-sol`, Cheap `openai/gpt-6.1-sol`, and Vision `openai/gpt-6.3-astra`.
3. Docker Model Runner is an extra provider. `./start.sh` and `./scripts/connect_docker_models.sh` include only models that are already pulled at `http://localhost:12434/engines/v1`. If none are pulled, LearnHarness stays unchanged. After connect, the script pins each Docker model's context to the runner's slot size and sets maximum output to 8192, because Docker's model list omits those limits. After `docker model pull ...`, rerun `./scripts/connect_docker_models.sh` or reconnect in **Settings → Providers → Custom endpoint** so the picker refreshes. Teaching continues on the current OpenAI slots unless you choose a Docker model later.
4. Open **Anki flashcards** from the sidebar to browse cards, or start a Teach or Practice session and ask the agent to manage cards.
5. During teaching, the teacher can place a **Take quiz** button on the lesson. The quiz opens in the teaching window and replaces that button. After you finish, the lesson continues from the score. Open **Teaching quiz** for drills organized by teaching topic. The teacher can also search and read public sources with Teaching research. Each teaching session has a **Speak** toggle, and tutor text is spoken as it is written on screen. Authorize Topview once in **Settings → Plugins** so the teacher can generate lesson images.
6. Use a prompt from `study/session-starters.md` if you want a starting message.

## Study loop

1. **Teach** one topic until the reasoning feels obvious.
2. After a section holds together, take the teacher quiz in the teaching window, or open **Teaching quiz** and run a drill for that topic.
3. **Practice** the same material without naming the concept in the problem stem.
4. Ask the teacher to manage Anki decks and cards. The agent can create, read, rename, and delete decks, and create, search, update, and delete cards.
5. Ask the teacher to look up a public source, YouTube lecture, or GitHub example when the lesson needs outside material.
6. Leave **Speak** on in a teaching session to hear tutor text as it is written on screen.
7. Ask the teacher for a diagram or figure when a lesson needs a picture. The teacher generates it with Topview and shows it in the lesson.
8. Keep teaching. Repeated or bulky tool results are compressed on the model path so later turns stay smaller; the teaching transcript still shows the full tool output.

Follow `study/curriculum.md` for a suggested topic order.
