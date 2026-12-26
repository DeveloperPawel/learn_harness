'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const MCP_URL = 'https://mcp-browser.topview.ai';
const RESOURCE = 'https://mcp-browser.topview.ai';
const PLUGIN_VERSION = '1.1.15';
const AUTH_FILE = 'auth.json';
const MAX_TEXT = 12000;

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

function clip(text, max = MAX_TEXT) {
  const value = String(text || '');
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n…`;
}

function authPath(dataDirectory) {
  return path.join(dataDirectory, AUTH_FILE);
}

function readAuth(dataDirectory) {
  const file = authPath(dataDirectory);
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeAuth(dataDirectory, auth) {
  const file = authPath(dataDirectory);
  fs.writeFileSync(file, JSON.stringify(auth, null, 2) + '\n', { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

function publicStatus(auth) {
  return {
    ok: true,
    plugin: 'topview-browser',
    version: PLUGIN_VERSION,
    mcp: MCP_URL,
    connected: Boolean(auth.access_token),
    client: Boolean(auth.client_id),
    expiresAt: auth.expires_at || null,
  };
}

async function jsonFetch(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = { raw: clip(text, 2000) }; }
  }
  return { response, body, text };
}

async function discover() {
  const protectedResource = await jsonFetch(`${MCP_URL}/.well-known/oauth-protected-resource`);
  if (!protectedResource.response.ok) fail('Topview MCP metadata is unavailable.');
  const issuer = protectedResource.body?.authorization_servers?.[0];
  if (!issuer) fail('Topview MCP did not name an authorization server.');
  const metadata = await jsonFetch(`${issuer.replace(/\/$/, '')}/.well-known/oauth-authorization-server`);
  if (!metadata.response.ok) fail('Topview authorization metadata is unavailable.');
  return { resource: protectedResource.body, server: metadata.body };
}

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64url');
}

function pkce() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function parseMcpBody(text, contentType) {
  if (!text) return null;
  if (String(contentType || '').includes('text/event-stream')) {
    const events = [];
    for (const block of text.split(/\n\n/)) {
      const data = block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
      if (!data) continue;
      try { events.push(JSON.parse(data)); } catch { events.push({ raw: data }); }
    }
    return events.length === 1 ? events[0] : events;
  }
  try { return JSON.parse(text); } catch { return { raw: clip(text) }; }
}

function compactMcp(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  if (Array.isArray(payload)) return payload.map(compactMcp);
  const copy = { ...payload };
  if (copy.result && typeof copy.result === 'object') {
    copy.result = { ...copy.result };
    if (Array.isArray(copy.result.content)) {
      copy.result.content = copy.result.content.map(item => {
        if (!item || typeof item !== 'object') return item;
        if (item.type === 'text') return { ...item, text: clip(item.text) };
        return item;
      });
    }
    if (Array.isArray(copy.result.tools)) {
      copy.result.tools = copy.result.tools.map(tool => ({
        name: tool.name,
        description: clip(tool.description, 400),
        inputSchema: tool.inputSchema || tool.input_schema || null,
      }));
    }
  }
  return copy;
}

async function mcpRequest(auth, payload, sessionId) {
  if (!auth.access_token) fail('Authorize Topview in plugin settings before the teacher can generate images.');
  const headers = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    authorization: `Bearer ${auth.access_token}`,
    'X-Topview-Plugin-Version': PLUGIN_VERSION,
    'X-Topview-Plugin-Client': 'learnharness',
  };
  if (sessionId) headers['mcp-session-id'] = sessionId;
  const response = await fetch(MCP_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  const parsed = parseMcpBody(text, response.headers.get('content-type'));
  if (response.status === 401) fail('Topview authorization expired. Authorize Topview again in plugin settings.');
  if (!response.ok) fail(`Topview MCP returned HTTP ${response.status}.`);
  return {
    sessionId: response.headers.get('mcp-session-id') || sessionId || null,
    payload: compactMcp(parsed),
  };
}

async function withMcp(dataDirectory, fn) {
  const auth = readAuth(dataDirectory);
  const initialized = await mcpRequest(auth, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'learnharness-topview', version: '0.1.0' },
    },
  });
  await mcpRequest(auth, { jsonrpc: '2.0', method: 'notifications/initialized' }, initialized.sessionId);
  return fn(auth, initialized.sessionId);
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Image generation cancelled'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('Image generation cancelled'));
    }, { once: true });
  });
}

function parseToolPayload(mcpPayload) {
  const result = mcpPayload?.result || mcpPayload;
  if (result?.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const texts = Array.isArray(result?.content)
    ? result.content.filter(item => item && item.type === 'text').map(item => item.text)
    : [];
  for (const text of texts) {
    try { return JSON.parse(text); } catch { /* keep looking */ }
  }
  if (texts.length) return { text: texts.join('\n') };
  return result;
}

function walk(value, visit) {
  if (!value || typeof value !== 'object') return;
  visit(value);
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
    return;
  }
  for (const item of Object.values(value)) walk(item, visit);
}

function firstString(payload, keys) {
  let found = null;
  walk(payload, node => {
    if (found || Array.isArray(node)) return;
    for (const key of keys) {
      if (typeof node[key] === 'string' && node[key]) {
        found = node[key];
        return;
      }
    }
  });
  return found;
}

function firstNumber(payload, keys) {
  let found = null;
  walk(payload, node => {
    if (found != null || Array.isArray(node)) return;
    for (const key of keys) {
      if (typeof node[key] === 'number') {
        found = node[key];
        return;
      }
    }
  });
  return found;
}

function imageUrlFrom(payload) {
  const direct = firstString(payload, ['imageUrl', 'resultUrl', 'outputUrl', 'mediaUrl', 'url']);
  if (direct && /^https?:\/\//.test(direct) && !/oauth|authorize/i.test(direct)) return direct;
  const text = typeof payload?.text === 'string' ? payload.text : '';
  const match = text.match(/https?:\/\/[^\s)"']+\.(?:png|jpe?g|webp|gif)/i);
  return match ? match[0] : null;
}

function creationStatus(payload) {
  return String(firstString(payload, ['status', 'state', 'taskStatus']) || '').toLowerCase();
}

function pickModel(config) {
  const preferred = firstString(config, ['preferredSubmitModel']);
  const models = [];
  walk(config, node => {
    if (!Array.isArray(node)) return;
    for (const item of node) {
      if (item && typeof item === 'object' && item.submitModel) models.push(item);
    }
  });
  if (preferred) {
    const match = models.find(model => model.submitModel === preferred);
    if (match) return match;
    return { submitModel: preferred };
  }
  return models[0] || null;
}

function defaultField(model, field) {
  const options = model?.submitParameterOptions?.[field] || model?.[`${field}Options`];
  if (Array.isArray(options) && options.length) {
    const first = options[0];
    return typeof first === 'object' ? (first.value || first.id || first.name) : first;
  }
  return model?.[field] || null;
}

async function refreshIfNeeded(dataDirectory) {
  const auth = readAuth(dataDirectory);
  if (!auth.access_token) return auth;
  if (!auth.expires_at || Date.now() < auth.expires_at - 60_000) return auth;
  if (!auth.refresh_token || !auth.token_endpoint || !auth.client_id) return auth;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: auth.refresh_token,
    client_id: auth.client_id,
    resource: RESOURCE,
  });
  const result = await jsonFetch(auth.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!result.response.ok || !result.body?.access_token) fail('Topview refresh failed. Authorize Topview again in plugin settings.');
  const next = {
    ...auth,
    access_token: result.body.access_token,
    refresh_token: result.body.refresh_token || auth.refresh_token,
    expires_at: result.body.expires_in ? Date.now() + Number(result.body.expires_in) * 1000 : null,
    token_type: result.body.token_type || 'Bearer',
  };
  writeAuth(dataDirectory, next);
  return next;
}

exports.activate = async function activate(ctx) {
  const dataDirectory = ctx.dataDirectory;
  let pending = null;
  let server = null;

  function stopServer() {
    if (!server) return;
    server.close();
    server = null;
  }

  ctx.cleanup(() => {
    stopServer();
    pending = null;
  });

  async function status() {
    await refreshIfNeeded(dataDirectory).catch(() => {});
    return publicStatus(readAuth(dataDirectory));
  }

  async function connect() {
    stopServer();
    const discovered = await discover();
    const redirectPort = await new Promise((resolve, reject) => {
      const probe = http.createServer();
      probe.listen(0, '127.0.0.1', () => {
        const address = probe.address();
        probe.close(() => resolve(address.port));
      });
      probe.on('error', reject);
    });
    const redirectUri = `http://127.0.0.1:${redirectPort}/callback`;
    const registration = await jsonFetch(discovered.server.registration_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'LearnHarness Topview',
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });
    if (!registration.response.ok || !registration.body?.client_id) {
      fail('Topview client registration failed.');
    }
    const { verifier, challenge } = pkce();
    const state = base64url(crypto.randomBytes(16));
    pending = {
      verifier,
      state,
      redirectUri,
      clientId: registration.body.client_id,
      tokenEndpoint: discovered.server.token_endpoint,
    };
    server = http.createServer(async (req, res) => {
      const url = new URL(req.url || '/', redirectUri);
      if (url.pathname !== '/callback') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      try {
        if (!pending) fail('No Topview login is waiting.');
        if (url.searchParams.get('state') !== pending.state) fail('Topview login state did not match.');
        const code = url.searchParams.get('code');
        if (!code) fail(url.searchParams.get('error_description') || 'Topview login did not return a code.');
        const token = await jsonFetch(pending.tokenEndpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: pending.redirectUri,
            client_id: pending.clientId,
            code_verifier: pending.verifier,
            resource: RESOURCE,
          }),
        });
        if (!token.response.ok || !token.body?.access_token) fail('Topview token exchange failed.');
        writeAuth(dataDirectory, {
          client_id: pending.clientId,
          token_endpoint: pending.tokenEndpoint,
          access_token: token.body.access_token,
          refresh_token: token.body.refresh_token || null,
          token_type: token.body.token_type || 'Bearer',
          expires_at: token.body.expires_in ? Date.now() + Number(token.body.expires_in) * 1000 : null,
        });
        pending = null;
        stopServer();
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end('<p>Topview is connected. You can return to LearnHarness.</p>');
        ctx.events.emit('topview-connected', { connected: true });
      } catch (error) {
        res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' });
        res.end(`<p>${String(error.message || error)}</p>`);
      }
    });
    await new Promise((resolve, reject) => {
      server.listen(redirectPort, '127.0.0.1', resolve);
      server.on('error', reject);
    });
    const authorize = new URL(discovered.server.authorization_endpoint);
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('client_id', registration.body.client_id);
    authorize.searchParams.set('redirect_uri', redirectUri);
    authorize.searchParams.set('scope', 'mcp:tools');
    authorize.searchParams.set('state', state);
    authorize.searchParams.set('code_challenge', challenge);
    authorize.searchParams.set('code_challenge_method', 'S256');
    authorize.searchParams.set('resource', RESOURCE);
    return {
      ok: true,
      authorizeUrl: authorize.toString(),
      redirectUri,
    };
  }

  function disconnect() {
    stopServer();
    pending = null;
    const file = authPath(dataDirectory);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return publicStatus({});
  }

  async function callNamedTool(name, args) {
    await refreshIfNeeded(dataDirectory);
    return withMcp(dataDirectory, async (auth, sessionId) => {
      const called = await mcpRequest(auth, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name, arguments: args },
      }, sessionId);
      const payload = parseToolPayload(called.payload);
      if (called.payload?.result?.isError || called.payload?.error) {
        fail(firstString(payload, ['message', 'error', 'text']) || `Topview tool ${name} failed.`);
      }
      return payload;
    });
  }

  async function generateImage(input, signal) {
    const body = asObject(input);
    const prompt = String(body.prompt || '').trim();
    if (!prompt) fail('An image prompt is required.');
    if (prompt.length > 2000) fail('The image prompt is too long.');
    const aspectRatio = body.aspectRatio ? String(body.aspectRatio) : null;
    const auth = await refreshIfNeeded(dataDirectory);
    if (!auth.access_token) fail('Authorize Topview in plugin settings before the teacher can generate images.');

    const config = await callNamedTool('topview_get_generation_config', {
      type: 'image',
      taskType: 'text_to_image',
    });
    const model = pickModel(config);
    if (!model?.submitModel) fail('Topview did not return an image model.');

    const req = {
      taskType: 'text_to_image',
      model: model.submitModel,
      prompt,
      count: 1,
    };
    const ratio = aspectRatio || defaultField(model, 'aspectRatio') || defaultField(config, 'aspectRatio');
    if (ratio) req.aspectRatio = String(ratio);
    const resolution = defaultField(model, 'resolution');
    if (resolution) req.resolution = String(resolution);

    const quote = await callNamedTool('topview_quote_creation', {
      req,
      language: 'en',
      topviewSkill: 'quick-image-or-clip',
    });
    const quoteId = firstString(quote, ['quoteId']);
    if (!quoteId) fail('Topview did not return an image quote.');
    const quotedCredits = firstNumber(quote, ['credits', 'totalCredits', 'estimatedCredits', 'cost']);

    const idempotencyKey = crypto.randomUUID();
    const submitted = await callNamedTool('topview_submit_creation', {
      req: { quoteId, idempotencyKey },
      language: 'en',
      topviewSkill: 'quick-image-or-clip',
    });
    const creationId = firstString(submitted, ['creationId']);
    if (!creationId) {
      fail(firstString(submitted, ['message', 'reason', 'text']) || 'Topview did not start the image.');
    }

    let latest = submitted;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const statusText = creationStatus(latest);
      const imageUrl = imageUrlFrom(latest);
      if (imageUrl && (!statusText || /complete|success|done|finished|ready/.test(statusText))) {
        return {
          ok: true,
          prompt,
          model: model.submitModel,
          quoteId,
          creationId,
          credits: firstNumber(latest, ['chargedCredits', 'credits', 'cost']) ?? quotedCredits,
          imageUrl,
          status: statusText || 'complete',
        };
      }
      if (/fail|error|cancel/.test(statusText)) {
        fail(firstString(latest, ['message', 'error', 'text']) || 'Topview image generation failed.');
      }
      await sleep(3000, signal);
      latest = await callNamedTool('topview_show_creation', {
        req: { creationId },
        language: 'en',
        topviewSkill: 'quick-image-or-clip',
      });
    }
    fail('Topview image generation timed out.');
  }

  ctx.handle('status', () => status());
  ctx.handle('connect', () => connect());
  ctx.handle('disconnect', () => disconnect());
  ctx.handle('generate-image', input => generateImage(input));

  ctx.registerInstructions({
    agents: ['prober', 'teacher'],
    text: [
      'Topview is the teaching agent image generator.',
      'When a lesson needs a diagram, labeled figure, or other still picture, call topview_generate_image with a concrete visual prompt.',
      'Do not send the learner to a Topview client, Board, or Canvas.',
      'If Topview is not authorized, say that Topview must be authorized in plugin settings.',
      'After the image is ready, keep teaching from the picture. Mention the credit cost only if Topview returned one.',
    ].join(' '),
  });

  ctx.registerTools({
    agents: ['prober', 'teacher'],
    create: () => [
      {
        name: 'topview_status',
        label: 'Topview status',
        description: 'Show whether Topview is authorized for teaching-agent image generation.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        execute: async () => textResult(await status()),
      },
      {
        name: 'topview_generate_image',
        label: 'Generate a lesson image',
        description: 'Generate one still image for the current lesson with Topview. Use a concrete visual prompt. Do not open a Topview client.',
        parameters: {
          type: 'object',
          properties: {
            prompt: { type: 'string', minLength: 1, maxLength: 2000 },
            aspectRatio: { type: 'string', maxLength: 20 },
          },
          required: ['prompt'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await generateImage(input, signal)),
      },
    ],
  });
};
