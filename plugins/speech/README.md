# Speech

LearnHarness community plugin for agent speech during teaching and practice.

Teaching speech uses the official ElevenLabs Python SDK. The API key is loaded from `.env.local` as `ELEVENLABS_API_KEY`. The teaching voice is Rachel (`21m00Tcm4TlvDq8ikWAM`) with model `eleven_v3`.

Install the SDK with:

```
pip install python-dotenv elevenlabs
```

Local Pipecat remains available for speech-to-text, and Piper is the fallback voice when no ElevenLabs key is configured.

There is no learner Speech page. Each teaching session has a **Speak** toggle in the top bar. Speak starts on. While Speak is on, tutor text is spoken as it is written on screen, from one LearnHarness window at a time. Turn Speak off to keep that session in text.

LearnHarness still has its own Dictate control for typing by voice.
