# Speech

LearnHarness community plugin for agent speech during teaching, practice, and reading.

Teaching speech uses the official ElevenLabs Python SDK. The API key is `ELEVENLABS_API_KEY`, saved in **Settings → Providers** or loaded from `.env.local`. The teaching voice is Rachel (`21m00Tcm4TlvDq8ikWAM`) with model `eleven_v3`.

Install the SDK with:

```
pip install python-dotenv elevenlabs
```

Local Pipecat remains available for speech-to-text, and Piper is the fallback voice when no ElevenLabs key is configured.

There is no learner Speech page. Each teaching session has a **Speak** toggle in the top bar. Speak starts on. While Speak is on, tutor text is spoken as it is written on screen, from one LearnHarness window at a time. The next sentence is prepared while the current sentence is playing, and generated audio is saved for reuse. Turn Speak off to keep that session in text.

Read sessions take a prompt that names a document and asks for certain sections or the entire document. The reader prepares saved sentence audio, then the session player can replay it. The reading sits in the teaching column. Above Dictate, −5s and +5s sit on either side of one play/pause button. Playback speed is a slider from 1x to 2.5x.

LearnHarness still has its own Dictate control for typing by voice.
