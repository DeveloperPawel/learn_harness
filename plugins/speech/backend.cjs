'use strict';

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function repoRootFrom(dataDirectory, script) {
  if (script) return path.resolve(path.dirname(script), '../..');
  return path.resolve(dataDirectory, '../../../..');
}
const SPEAK_FILE = 'speak.json';
const SPEED_FILE = 'speed.json';
const AUDIO_DIR = 'audio';
const READ_DIR = 'reads';
const MAX_SPEAK = 2000;
const MAX_READ = 80000;

function fail(message) {
  throw new Error(message);
}

function asObject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Invalid input.');
  return input;
}

function textResult(content, details) {
  return {
    content: [{ type: 'text', text: JSON.stringify(content, null, 2) }],
    details,
  };
}

function readConfig(dataDirectory) {
  const configPath = path.join(dataDirectory, 'config.json');
  let saved = {};
  if (fs.existsSync(configPath)) saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const root = repoRootFrom(dataDirectory, saved.script);
  return {
    python: saved.python || path.join(root, '.venv-pipecat/bin/python'),
    script: saved.script || path.join(root, 'plugins/speech/pipecat_speech.py'),
    root,
  };
}

function speakPath(dataDirectory) {
  return path.join(dataDirectory, SPEAK_FILE);
}

function readSpeakMap(dataDirectory) {
  const file = speakPath(dataDirectory);
  if (!fs.existsSync(file)) return {};
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
}

function writeSpeakMap(dataDirectory, map) {
  fs.writeFileSync(speakPath(dataDirectory), JSON.stringify(map, null, 2) + '\n');
}

function speedPath(dataDirectory) {
  return path.join(dataDirectory, SPEED_FILE);
}

function clampSpeed(value) {
  const speed = Number(value);
  if (!Number.isFinite(speed)) return 1;
  return Math.min(2.5, Math.max(1, Math.round(speed * 10) / 10));
}

function readSpeed(dataDirectory) {
  const file = speedPath(dataDirectory);
  if (!fs.existsSync(file)) return 1;
  try {
    return clampSpeed(JSON.parse(fs.readFileSync(file, 'utf8')).speed);
  } catch {
    return 1;
  }
}

function writeSpeed(dataDirectory, speed) {
  fs.writeFileSync(speedPath(dataDirectory), JSON.stringify({ speed: clampSpeed(speed) }, null, 2) + '\n');
}

function sessionIdOf(input) {
  const sessionId = String(asObject(input).sessionId || '').trim();
  if (!sessionId) fail('Session is required.');
  return sessionId;
}

function speakEnabled(dataDirectory, sessionId, agent) {
  if (agent === 'practice' || agent === 'read') return true;
  const saved = readSpeakMap(dataDirectory)[sessionId];
  return saved !== false;
}

function sessionKindOf(session) {
  if (session && session.kind === 'practice') return 'practice';
  if (session && session.kind === 'read') return 'read';
  return 'teach';
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function splitSentences(text) {
  const line = normalizeText(text);
  if (!line) return [];
  const parts = line.match(/[^.!?]+[.!?]+(?:["')\]]+)?|[^.!?]+$/g) || [line];
  const sentences = [];
  for (const part of parts) {
    const sentence = part.trim();
    if (!sentence) continue;
    if (sentence.length <= MAX_SPEAK) {
      sentences.push(sentence);
      continue;
    }
    let rest = sentence;
    while (rest.length > MAX_SPEAK) {
      const slice = rest.slice(0, MAX_SPEAK);
      const cut = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf(' '));
      const size = cut > 200 ? cut + 1 : MAX_SPEAK;
      sentences.push(rest.slice(0, size).trim());
      rest = rest.slice(size).trim();
    }
    if (rest) sentences.push(rest);
  }
  return sentences;
}

function cacheKey(text) {
  return crypto.createHash('sha256').update(normalizeText(text)).digest('hex');
}

function audioDir(dataDirectory) {
  const dir = path.join(dataDirectory, AUDIO_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function readDir(dataDirectory) {
  const dir = path.join(dataDirectory, READ_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cachePaths(dataDirectory, key) {
  const dir = audioDir(dataDirectory);
  return {
    meta: path.join(dir, `${key}.json`),
    audio: path.join(dir, `${key}.bin`),
  };
}

function readCachedAudio(dataDirectory, text) {
  const key = cacheKey(text);
  const files = cachePaths(dataDirectory, key);
  if (!fs.existsSync(files.meta) || !fs.existsSync(files.audio)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(files.meta, 'utf8'));
    const audio = fs.readFileSync(files.audio);
    if (!audio.length) return null;
    return {
      ok: true,
      cached: true,
      key,
      mime: meta.mime || 'audio/mpeg',
      audio: audio.toString('base64'),
      text: normalizeText(text),
      engine: meta.engine,
      voice: meta.voice,
    };
  } catch {
    return null;
  }
}

function writeCachedAudio(dataDirectory, spoken) {
  const text = normalizeText(spoken.text);
  if (!text || !spoken.audio) return cacheKey(text);
  const key = cacheKey(text);
  const files = cachePaths(dataDirectory, key);
  fs.writeFileSync(files.audio, Buffer.from(spoken.audio, 'base64'));
  fs.writeFileSync(files.meta, JSON.stringify({
    key,
    mime: spoken.mime || 'audio/mpeg',
    engine: spoken.engine,
    voice: spoken.voice,
    text,
  }, null, 2) + '\n');
  return key;
}

function playlistPath(dataDirectory, sessionId) {
  return path.join(readDir(dataDirectory), `${sessionId}.json`);
}

function readPlaylist(dataDirectory, sessionId) {
  const file = playlistPath(dataDirectory, sessionId);
  if (!fs.existsSync(file)) return null;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    return saved && typeof saved === 'object' ? saved : null;
  } catch {
    return null;
  }
}

function writePlaylist(dataDirectory, playlist) {
  fs.writeFileSync(playlistPath(dataDirectory, playlist.sessionId), JSON.stringify(playlist, null, 2) + '\n');
}

exports.activate = ctx => {
  fs.mkdirSync(ctx.dataDirectory, { recursive: true });
  const config = readConfig(ctx.dataDirectory);
  const speakers = new Map();
  const inflight = new Map();
  const recent = new Map();
  let worker = null;
  let workerBuffer = '';
  let workerWait = [];
  let workerQueue = Promise.resolve();

  function stopWorker() {
    if (!worker) return;
    worker.kill('SIGTERM');
    worker = null;
    workerBuffer = '';
    const pending = workerWait;
    workerWait = [];
    for (const waiter of pending) waiter.reject(new Error('Speech worker stopped.'));
  }

  function ensureWorker() {
    if (worker && !worker.killed) return worker;
    if (!fs.existsSync(config.python) || !fs.existsSync(config.script)) {
      fail('Pipecat speech is not installed.');
    }
    worker = spawn(config.python, [config.script, '--worker'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: config.root,
      env: process.env,
    });
    let workerError = '';
    worker.stderr.on('data', chunk => {
      workerError += chunk;
      if (workerError.length > 4000) workerError = workerError.slice(-4000);
    });
    worker.stdout.on('data', chunk => {
      workerBuffer += chunk;
      let newline = workerBuffer.indexOf('\n');
      while (newline >= 0) {
        const line = workerBuffer.slice(0, newline).trim();
        workerBuffer = workerBuffer.slice(newline + 1);
        const waiter = workerWait.shift();
        if (waiter) {
          if (!line) waiter.reject(new Error('Pipecat speech returned no output.'));
          else {
            try {
              const parsed = JSON.parse(line);
              if (!parsed.ok) waiter.reject(new Error(parsed.error || 'Speech operation failed.'));
              else waiter.resolve(parsed);
            } catch {
              waiter.reject(new Error('Pipecat speech returned invalid JSON.'));
            }
          }
        }
        newline = workerBuffer.indexOf('\n');
      }
    });
    worker.on('error', error => {
      const pending = workerWait;
      workerWait = [];
      worker = null;
      for (const waiter of pending) waiter.reject(error);
    });
    worker.on('close', () => {
      const pending = workerWait;
      workerWait = [];
      worker = null;
      const detail = workerError.trim();
      const message = detail ? `Speech worker stopped. ${detail}` : 'Speech worker stopped.';
      for (const waiter of pending) waiter.reject(new Error(message));
    });
    return worker;
  }

  function runSpeech(request, signal, timeoutMs) {
    const job = workerQueue.then(() => new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Speech cancelled'));
        return;
      }
      const child = ensureWorker();
      const timer = setTimeout(() => {
        stopWorker();
        reject(new Error('Speech timed out.'));
      }, timeoutMs);
      const onAbort = () => {
        stopWorker();
        reject(new Error('Speech cancelled'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      workerWait.push({
        resolve: value => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          resolve(value);
        },
        reject: error => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          reject(error);
        },
      });
      child.stdin.write(`${JSON.stringify(request)}\n`);
    }));
    workerQueue = job.catch(() => {});
    return job;
  }

  const call = (request, timeoutMs) => runSpeech(request, ctx.signal, timeoutMs);
  ctx.cleanup(stopWorker);

  function pruneSpeakers() {
    const cutoff = Date.now() - 2500;
    for (const [id, speaker] of speakers) {
      if (speaker.at < cutoff) speakers.delete(id);
    }
  }

  function electedSpeaker(sessionId) {
    pruneSpeakers();
    const live = [...speakers.values()].filter(speaker => speaker.sessionId === sessionId && speaker.visible);
    const focused = live.filter(speaker => speaker.focused).sort((a, b) => b.at - a.at);
    if (focused[0]) return focused[0].clientId;
    const desktop = live.filter(speaker => speaker.electron).sort((a, b) => b.at - a.at);
    if (desktop[0]) return desktop[0].clientId;
    return live.sort((a, b) => b.at - a.at)[0]?.clientId || '';
  }

  async function synthesize(text, signal) {
    const line = normalizeText(text);
    if (!line) fail('Text is required.');
    if (line.length > MAX_SPEAK) fail('Text is too long to speak.');
    const cached = readCachedAudio(ctx.dataDirectory, line);
    if (cached) return cached;
    const spoken = await runSpeech({ op: 'speak', text: line }, signal || ctx.signal, 60000);
    writeCachedAudio(ctx.dataDirectory, { ...spoken, text: line });
    return { ...spoken, cached: false, text: line, key: cacheKey(line) };
  }

  async function speak(input, signal) {
    const body = asObject(input);
    const text = normalizeText(body.text);
    if (!text) fail('Text is required.');
    const sessionId = String(body.sessionId || '').trim();
    const clientId = String(body.clientId || '').trim();
    if (sessionId && !speakEnabled(ctx.dataDirectory, sessionId, 'teacher')) {
      fail('Speak is off for this teaching session.');
    }
    if (sessionId && clientId) {
      const elected = electedSpeaker(sessionId);
      if (elected && elected !== clientId) return { ok: true, play: false, duplicate: true, text };
      const key = `${sessionId}\n${text}`;
      const previous = recent.get(key);
      if (previous && Date.now() - previous.at < 15000) {
        const cached = readCachedAudio(ctx.dataDirectory, text);
        return cached ? { ...cached, play: false, duplicate: true } : { ok: true, play: false, duplicate: true, text };
      }
      if (inflight.has(key)) {
        await inflight.get(key);
        return { ok: true, play: false, duplicate: true, text };
      }
      let release;
      inflight.set(key, new Promise(resolve => { release = resolve; }));
      try {
        const spoken = await synthesize(text, signal || ctx.signal);
        recent.set(key, { at: Date.now() });
        return { ...spoken, play: true };
      } finally {
        inflight.delete(key);
        release();
      }
    }
    const spoken = await synthesize(text, signal || ctx.signal);
    return { ...spoken, play: true };
  }

  async function prepareReading(input, signal) {
    const body = asObject(input);
    const sessionId = sessionIdOf(body);
    const text = String(body.text || '').trim();
    if (!text) fail('Text is required.');
    if (text.length > MAX_READ) fail('That reading is too long.');
    const sentences = splitSentences(text);
    if (!sentences.length) fail('Text is required.');
    const clips = [];
    for (const sentence of sentences) {
      if (signal?.aborted || ctx.signal.aborted) fail('Speech cancelled');
      const spoken = await synthesize(sentence, signal || ctx.signal);
      clips.push({
        text: sentence,
        key: spoken.key || cacheKey(sentence),
        mime: spoken.mime || 'audio/mpeg',
        cached: Boolean(spoken.cached),
      });
    }
    const playlist = {
      sessionId,
      title: String(body.title || '').trim(),
      prompt: String(body.prompt || '').trim(),
      text: normalizeText(text),
      clips,
      updatedAt: new Date().toISOString(),
    };
    writePlaylist(ctx.dataDirectory, playlist);
    ctx.events.emit('read-ready', { sessionId, clipCount: clips.length });
    return playlist;
  }

  ctx.handle('status', () => call({ op: 'status' }, 20000));
  ctx.handle('speaker-heartbeat', input => {
    const body = asObject(input);
    const clientId = String(body.clientId || '').trim();
    const sessionId = String(body.sessionId || '').trim();
    if (!clientId || !sessionId) fail('Speaker heartbeat is required.');
    speakers.set(clientId, {
      clientId,
      sessionId,
      focused: Boolean(body.focused),
      visible: body.visible !== false,
      electron: Boolean(body.electron),
      at: Date.now(),
    });
    return { clientId, elected: electedSpeaker(sessionId) === clientId };
  });
  ctx.handle('speak', input => speak(input));
  ctx.handle('prefetch', async input => {
    const body = asObject(input);
    const text = normalizeText(body.text);
    if (!text) fail('Text is required.');
    const spoken = await synthesize(text, ctx.signal);
    return { ...spoken, play: false };
  });
  ctx.handle('session-kind', input => {
    const sessionId = sessionIdOf(input);
    const session = ctx.learning.getSession(sessionId);
    return { sessionId, kind: sessionKindOf(session) };
  });
  ctx.handle('speak-enabled', input => {
    const sessionId = sessionIdOf(input);
    return { sessionId, enabled: speakEnabled(ctx.dataDirectory, sessionId, 'teacher') };
  });
  ctx.handle('set-speak-enabled', input => {
    const body = asObject(input);
    const sessionId = sessionIdOf(body);
    if (typeof body.enabled !== 'boolean') fail('enabled must be a boolean.');
    const map = readSpeakMap(ctx.dataDirectory);
    map[sessionId] = body.enabled;
    writeSpeakMap(ctx.dataDirectory, map);
    ctx.events.emit('speak-changed', { sessionId, enabled: body.enabled });
    return { sessionId, enabled: body.enabled };
  });
  ctx.handle('speech-speed', () => ({ speed: readSpeed(ctx.dataDirectory) }));
  ctx.handle('set-speech-speed', input => {
    const speed = clampSpeed(asObject(input).speed);
    writeSpeed(ctx.dataDirectory, speed);
    ctx.events.emit('speech-speed', { speed });
    return { speed };
  });
  ctx.handle('read-playlist', input => {
    const sessionId = sessionIdOf(input);
    return readPlaylist(ctx.dataDirectory, sessionId) || { sessionId, clips: [] };
  });
  ctx.handle('read-clip', input => {
    const body = asObject(input);
    const key = String(body.key || '').trim();
    if (!/^[a-f0-9]{64}$/.test(key)) fail('Clip is required.');
    const files = cachePaths(ctx.dataDirectory, key);
    if (!fs.existsSync(files.meta) || !fs.existsSync(files.audio)) fail('Saved audio is missing.');
    const meta = JSON.parse(fs.readFileSync(files.meta, 'utf8'));
    return {
      key,
      mime: meta.mime || 'audio/mpeg',
      audio: fs.readFileSync(files.audio).toString('base64'),
      text: meta.text || '',
    };
  });
  ctx.handle('prepare-reading', input => prepareReading(input, ctx.signal));
  ctx.handle('transcribe', input => {
    const body = asObject(input);
    if (!body.audio) fail('Audio is required.');
    return call({ op: 'transcribe', audio: body.audio, mime: body.mime || 'audio/webm' }, 120000);
  });

  ctx.registerInstructions({
    agents: ['prober', 'teacher'],
    text: [
      'Speech is for the agent, not a learner Speech page.',
      'Each teaching session has a Speak toggle.',
      'When Speak is on, the lesson text written on screen is spoken automatically.',
      'Do not call speech_speak during teaching.',
      'Do not tell the learner to open Speech or use a Speak button.',
    ].join(' '),
  });
  ctx.registerInstructions({
    agents: ['practice'],
    text: [
      'Speech is for the agent, not a learner Speech page.',
      'When a spoken explanation helps, call speech_speak with the exact words to say.',
      'Keep spoken lines short and tied to the current lesson.',
      'Do not tell the learner to open Speech or use a Speak button.',
    ].join(' '),
  });
  ctx.registerInstructions({
    agents: ['read'],
    text: [
      'This is a Read session.',
      'Read the document the learner names or attaches.',
      'If the prompt asks for certain sections, extract only those sections.',
      'If the prompt asks for the entire document, use the whole document.',
      'Call read_aloud with the exact text to speak, in document order.',
      'Do not teach, quiz, or summarize unless the learner asks.',
      'Saved audio is reused when the same sentences are read again.',
    ].join(' '),
  });

  ctx.registerTools({
    agents: ['prober', 'teacher', 'practice'],
    create: context => {
      const tools = [
        {
          name: 'speech_status',
          label: 'Speech status',
          description: 'Show whether ElevenLabs teaching speech is ready.',
          parameters: { type: 'object', properties: {}, additionalProperties: false },
          execute: async () => {
            const info = await call({ op: 'status' }, 20000);
            return textResult(info, info);
          },
        },
      ];
      if (context.agent !== 'practice') return tools;
      if (!speakEnabled(ctx.dataDirectory, context.chatId, context.agent)) return tools;
      tools.push({
        name: 'speech_speak',
        label: 'Speak lesson text',
        description: 'Speak lesson text aloud with the ElevenLabs teaching voice. Use this for agent speech during teaching or practice.',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', minLength: 1, maxLength: 2000 },
          },
          required: ['text'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => {
          if (!speakEnabled(ctx.dataDirectory, context.chatId, context.agent)) {
            fail('Speak is off for this teaching session.');
          }
          const spoken = await speak(input, signal);
          return textResult(
            { ok: true, spoken: true, text: spoken.text || String(asObject(input).text || '').trim() },
            spoken,
          );
        },
      });
      return tools;
    },
  });

  ctx.registerTools({
    agents: ['read'],
    create: context => [
      {
        name: 'speech_status',
        label: 'Speech status',
        description: 'Show whether ElevenLabs teaching speech is ready.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        execute: async () => {
          const info = await call({ op: 'status' }, 20000);
          return textResult(info, info);
        },
      },
      {
        name: 'read_aloud',
        label: 'Read aloud',
        description: 'Prepare reusable spoken audio for the selected document text. Pass the exact sections to read, or the entire document. The learner plays the saved audio in the Read session.',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', minLength: 1, maxLength: MAX_READ },
            title: { type: 'string' },
            prompt: { type: 'string' },
          },
          required: ['text'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => {
          const body = asObject(input);
          const playlist = await prepareReading({
            sessionId: context.chatId,
            text: body.text,
            title: body.title,
            prompt: body.prompt,
          }, signal);
          return textResult(
            {
              ok: true,
              ready: true,
              clipCount: playlist.clips.length,
              reused: playlist.clips.filter(clip => clip.cached).length,
              title: playlist.title,
            },
            { sessionId: context.chatId, clipCount: playlist.clips.length },
          );
        },
      },
    ],
  });
};
