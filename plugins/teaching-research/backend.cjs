'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = '/Users/pawelnawrocki/Documents/mcat';
const DEFAULT_CLI = path.join(ROOT, '.venv-reach/bin/agent-reach');
const SEARCH_TEXT = 900;
const READ_TEXT = 12000;

function fail(message) {
  throw new Error(message);
}

function asObject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Invalid input.');
  return input;
}

function textResult(value) {
  return {
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    details: value,
  };
}

function readConfig(dataDirectory) {
  const configPath = path.join(dataDirectory, 'config.json');
  let saved = {};
  if (fs.existsSync(configPath)) saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  return { cli: saved.cli || DEFAULT_CLI };
}

function clip(text, max) {
  const value = String(text || '');
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n…`;
}

function compactItem(item, maxText) {
  if (!item || typeof item !== 'object') return item;
  return {
    title: item.title || '',
    url: item.url || '',
    author: item.author || null,
    published_at: item.published_at || null,
    text: clip(item.text, maxText),
  };
}

function compactResult(payload, maxText) {
  const items = Array.isArray(payload.items) ? payload.items.map(item => compactItem(item, maxText)) : [];
  return {
    ok: Boolean(payload.ok),
    channel: payload.channel || null,
    action: payload.action || null,
    backend: payload.backend || null,
    items,
    error: payload.error || null,
  };
}

function runReach(cli, args, signal, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Research cancelled'));
      return;
    }
    if (!fs.existsSync(cli)) {
      reject(new Error('Agent Reach is not installed in .venv-reach.'));
      return;
    }
    const child = spawn(cli, args, { stdio: ['ignore', 'pipe', 'pipe'] });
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
        reject(new Error('Research cancelled'));
        return;
      }
      const text = stdout.trim();
      if (!text) {
        reject(new Error(stderr.trim() || 'Agent Reach returned no output.'));
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error(stderr.trim() || 'Agent Reach returned invalid JSON.'));
      }
    });
  });
}

function requireText(value, label, max) {
  const text = String(value || '').trim();
  if (!text) fail(`${label} is required.`);
  if (text.length > max) fail(`${label} is too long.`);
  return text;
}

function limitOf(value, fallback) {
  const number = Number(value == null ? fallback : value);
  if (!Number.isInteger(number) || number < 1 || number > 8) fail('limit must be an integer from 1 to 8.');
  return number;
}

exports.activate = ctx => {
  fs.mkdirSync(ctx.dataDirectory, { recursive: true });
  const config = readConfig(ctx.dataDirectory);
  const call = (args, signal, timeoutMs) => runReach(config.cli, args, signal || ctx.signal, timeoutMs);

  async function status(signal) {
    const version = await call(['version'], signal, 15000);
    const channels = await call(['channels', 'web', 'youtube', 'github'], signal, 15000);
    return {
      ok: Boolean(version.ok && channels.ok),
      version: version.result || null,
      channels: (channels.channels || []).map(channel => ({
        name: channel.name,
        actions: (channel.actions || []).map(action => action.name),
      })),
    };
  }

  async function searchWeb(input, signal) {
    const body = asObject(input);
    const query = requireText(body.query, 'query', 300);
    const limit = limitOf(body.limit, 5);
    return compactResult(await call(['web', 'search', query, '--limit', String(limit), '--timeout', '40'], signal, 45000), SEARCH_TEXT);
  }

  async function readUrl(input, signal) {
    const url = requireText(asObject(input).url, 'url', 2000);
    if (!/^https?:\/\//i.test(url)) fail('url must start with http:// or https://.');
    return compactResult(await call(['read', url, '--timeout', '40'], signal, 45000), READ_TEXT);
  }

  async function youtube(input, signal) {
    const body = asObject(input);
    const action = String(body.action || 'search');
    if (action === 'search') {
      const query = requireText(body.query, 'query', 300);
      const limit = limitOf(body.limit, 5);
      return compactResult(await call(['youtube', 'search', query, '--limit', String(limit), '--timeout', '40'], signal, 50000), SEARCH_TEXT);
    }
    if (action === 'read' || action === 'subtitle') {
      const target = requireText(body.target, 'target', 500);
      const args = ['youtube', action, target, '--timeout', action === 'subtitle' ? '60' : '40'];
      if (action === 'subtitle' && body.lang) args.push('--lang', requireText(body.lang, 'lang', 40));
      return compactResult(await call(args, signal, action === 'subtitle' ? 70000 : 45000), READ_TEXT);
    }
    fail('YouTube action must be search, read, or subtitle.');
  }

  async function github(input, signal) {
    const body = asObject(input);
    const action = String(body.action || 'search');
    if (action === 'search') {
      const query = requireText(body.query, 'query', 300);
      const limit = limitOf(body.limit, 5);
      return compactResult(await call(['github', 'search', query, '--limit', String(limit), '--timeout', '40'], signal, 45000), SEARCH_TEXT);
    }
    if (action === 'read') {
      const target = requireText(body.target, 'target', 500);
      return compactResult(await call(['github', 'read', target, '--timeout', '40'], signal, 45000), READ_TEXT);
    }
    fail('GitHub action must be search or read.');
  }

  ctx.handle('status', (_input, signal) => status(signal));
  ctx.handle('search', (input, signal) => searchWeb(input, signal));
  ctx.handle('read', (input, signal) => readUrl(input, signal));
  ctx.handle('youtube', (input, signal) => youtube(input, signal));
  ctx.handle('github', (input, signal) => github(input, signal));

  ctx.registerInstructions({
    agents: ['prober', 'teacher'],
    text: [
      'Teaching research is available through Agent Reach.',
      'Use research_search to find public sources, then research_read to open a specific page.',
      'Use research_youtube for lecture videos and captions, and research_github for code examples.',
      'Search snippets are not the full source. Read the page, captions, or repository before teaching from it.',
      'Cite the title and URL. Stay read-only: do not log in, post, or change research settings.',
    ].join(' '),
  });

  ctx.registerTools({
    agents: ['prober', 'teacher'],
    create: () => [
      {
        name: 'research_status',
        label: 'Research status',
        description: 'Show Agent Reach version and the teaching research channels.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        execute: async (_id, _input, signal) => textResult(await status(signal)),
      },
      {
        name: 'research_search',
        label: 'Search the web',
        description: 'Search the public web for teaching sources. Follow with research_read on a chosen URL.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', minLength: 1, maxLength: 300 },
            limit: { type: 'integer', minimum: 1, maximum: 8 },
          },
          required: ['query'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await searchWeb(input, signal)),
      },
      {
        name: 'research_read',
        label: 'Read a source',
        description: 'Read a public URL as clean text. Use this after search before teaching from a source.',
        parameters: {
          type: 'object',
          properties: { url: { type: 'string', minLength: 8, maxLength: 2000 } },
          required: ['url'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await readUrl(input, signal)),
      },
      {
        name: 'research_youtube',
        label: 'Research YouTube',
        description: 'Search YouTube, read video details, or pull captions for a teaching video.',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['search', 'read', 'subtitle'] },
            query: { type: 'string', maxLength: 300 },
            target: { type: 'string', maxLength: 500 },
            lang: { type: 'string', maxLength: 40 },
            limit: { type: 'integer', minimum: 1, maximum: 8 },
          },
          required: ['action'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await youtube(input, signal)),
      },
      {
        name: 'research_github',
        label: 'Research GitHub',
        description: 'Search GitHub repositories or read a repository, issue, or pull request.',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['search', 'read'] },
            query: { type: 'string', maxLength: 300 },
            target: { type: 'string', maxLength: 500 },
            limit: { type: 'integer', minimum: 1, maximum: 8 },
          },
          required: ['action'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await github(input, signal)),
      },
    ],
  });
};
