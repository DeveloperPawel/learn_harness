'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = '/Users/pawelnawrocki/Documents/mcat';
const DEFAULT_PYTHON = path.join(ROOT, '.venv-pipecat/bin/python');
const DEFAULT_SCRIPT = path.join(ROOT, 'plugins/speech/pipecat_speech.py');
const SPEAK_FILE = 'speak.json';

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
  return {
    python: saved.python || DEFAULT_PYTHON,
    script: saved.script || DEFAULT_SCRIPT,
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

function sessionIdOf(input) {
  const sessionId = String(asObject(input).sessionId || '').trim();
  if (!sessionId) fail('Session is required.');
  return sessionId;
}

function speakEnabled(dataDirectory, sessionId, agent) {
  if (agent === 'practice') return true;
  const saved = readSpeakMap(dataDirectory)[sessionId];
  return saved !== false;
}

function runSpeech(config, request, signal, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Speech cancelled'));
      return;
    }
    if (!fs.existsSync(config.python) || !fs.existsSync(config.script)) {
      reject(new Error('Pipecat speech is not installed.'));
      return;
    }
    const child = spawn(config.python, [config.script], {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: ROOT,
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    const onAbort = () => child.kill('SIGTERM');
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(error);
    });
    child.on('close', () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        reject(new Error('Speech cancelled'));
        return;
      }
      const lines = stdout.trim().split('\n').filter(Boolean);
      const text = lines.at(-1) || '';
      if (!text) {
        reject(new Error(stderr.trim() || 'Pipecat speech returned no output.'));
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        reject(new Error(stderr.trim() || 'Pipecat speech returned invalid JSON.'));
        return;
      }
      if (!parsed.ok) {
        reject(new Error(parsed.error || 'Speech operation failed.'));
        return;
      }
      resolve(parsed);
    });
    child.stdin.end(JSON.stringify(request));
  });
}

exports.activate = ctx => {
  fs.mkdirSync(ctx.dataDirectory, { recursive: true });
  const config = readConfig(ctx.dataDirectory);
  const call = (request, timeoutMs) => runSpeech(config, request, ctx.signal, timeoutMs);
  const speakers = new Map();
  const inflight = new Map();
  const recent = new Map();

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

  async function speak(input, signal) {
    const body = asObject(input);
    const text = String(body.text || '').trim();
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
      if (previous && Date.now() - previous.at < 15000) return { ok: true, play: false, duplicate: true, text };
      if (inflight.has(key)) {
        await inflight.get(key);
        return { ok: true, play: false, duplicate: true, text };
      }
      let release;
      inflight.set(key, new Promise(resolve => { release = resolve; }));
      try {
        const spoken = await runSpeech(config, { op: 'speak', text }, signal || ctx.signal, 60000);
        recent.set(key, { at: Date.now() });
        return { ...spoken, play: true };
      } finally {
        inflight.delete(key);
        release();
      }
    }
    return runSpeech(config, { op: 'speak', text }, signal || ctx.signal, 60000);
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
  ctx.handle('session-kind', input => {
    const sessionId = sessionIdOf(input);
    const session = ctx.learning.getSession(sessionId);
    return { sessionId, kind: session && session.kind === 'practice' ? 'practice' : 'teach' };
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
};
