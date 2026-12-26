'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = '/Users/pawelnawrocki/Documents/mcat';
const DEFAULT_PYTHON = path.join(ROOT, '.venv-anki/bin/python');
const DEFAULT_SCRIPT = path.join(ROOT, 'plugins/anki-flashcards/anki_crud.py');

function fail(message) {
  throw new Error(message);
}

function readConfig(dataDirectory) {
  const configPath = path.join(dataDirectory, 'config.json');
  let saved = {};
  if (fs.existsSync(configPath)) {
    saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  }
  return {
    python: saved.python || DEFAULT_PYTHON,
    script: saved.script || DEFAULT_SCRIPT,
    collection: saved.collection || path.join(dataDirectory, 'collection.anki2'),
  };
}

function runAnki(config, request, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Anki operation cancelled'));
      return;
    }
    const child = spawn(config.python, [config.script, '--collection', config.collection], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const onAbort = () => child.kill('SIGTERM');
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => {
      signal?.removeEventListener('abort', onAbort);
      reject(error);
    });
    child.on('close', code => {
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted) {
        reject(new Error('Anki operation cancelled'));
        return;
      }
      const text = stdout.trim() || stderr.trim();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        reject(new Error(stderr.trim() || `Anki bridge failed with exit ${code}`));
        return;
      }
      if (!parsed.ok) {
        reject(new Error(parsed.error || 'Anki operation failed'));
        return;
      }
      resolve(parsed);
    });
    child.stdin.end(JSON.stringify(request));
  });
}

function textResult(value) {
  return {
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    details: value,
  };
}

function asObject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Invalid tool input.');
  return input;
}

exports.activate = ctx => {
  fs.mkdirSync(ctx.dataDirectory, { recursive: true });
  const config = readConfig(ctx.dataDirectory);
  const call = (request, signal) => runAnki(config, request, signal || ctx.signal);

  ctx.handle('status', () => call({ op: 'status' }));
  ctx.handle('list-decks', () => call({ op: 'list_decks' }));
  ctx.handle('get-deck', input => call({ op: 'get_deck', name: asObject(input).name }));
  ctx.handle('create-deck', input => call({ op: 'create_deck', name: asObject(input).name }));
  ctx.handle('rename-deck', input => {
    const body = asObject(input);
    return call({ op: 'rename_deck', name: body.name, new_name: body.new_name });
  });
  ctx.handle('delete-deck', input => call({ op: 'delete_deck', name: asObject(input).name }));
  ctx.handle('search-notes', input => {
    const body = asObject(input || {});
    return call({ op: 'search_notes', query: body.query || '', limit: body.limit || 50 });
  });
  ctx.handle('get-note', input => call({ op: 'get_note', id: asObject(input).id }));
  ctx.handle('create-note', input => call({ op: 'create_note', ...asObject(input) }));
  ctx.handle('update-note', input => call({ op: 'update_note', ...asObject(input) }));
  ctx.handle('delete-note', input => call({ op: 'delete_note', id: asObject(input).id }));

  ctx.registerInstructions({
    agents: ['teacher', 'practice'],
    text: [
      'Anki flashcards are available through the anki_* tools.',
      'Use them to create, read, update, or delete decks and cards in the local Anki collection.',
      'Create a card only after the learner understands the fact; cards are for later retrieval, not first teaching.',
      'Search before creating a card so you do not duplicate an existing Front.',
      'Prefer short Basic cards: Front is the cue, Back is the answer.',
      'Put cards in a named deck, such as Biology or Study::Biology.',
      'Do not delete decks or cards unless the learner asks.',
    ].join(' '),
  });

  ctx.registerTools({
    agents: ['teacher', 'practice'],
    create: () => [
      {
        name: 'anki_status',
        label: 'Anki status',
        description: 'Show the local Anki collection path and deck/note counts.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        execute: async (_id, _input, signal) => textResult(await call({ op: 'status' }, signal)),
      },
      {
        name: 'anki_list_decks',
        label: 'List Anki decks',
        description: 'List Anki decks and how many notes each contains.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        execute: async (_id, _input, signal) => textResult(await call({ op: 'list_decks' }, signal)),
      },
      {
        name: 'anki_create_deck',
        label: 'Create Anki deck',
        description: 'Create an Anki deck if it does not already exist. Nested decks use :: in the name.',
        parameters: {
          type: 'object',
          properties: { name: { type: 'string', minLength: 1, maxLength: 200 } },
          required: ['name'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'create_deck', name: input.name }, signal)),
      },
      {
        name: 'anki_get_deck',
        label: 'Get Anki deck',
        description: 'Read one Anki deck by name, including its id and note count.',
        parameters: {
          type: 'object',
          properties: { name: { type: 'string', minLength: 1, maxLength: 200 } },
          required: ['name'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'get_deck', name: input.name }, signal)),
      },
      {
        name: 'anki_rename_deck',
        label: 'Rename Anki deck',
        description: 'Rename an Anki deck. Nested child decks keep their relative names.',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200 },
            new_name: { type: 'string', minLength: 1, maxLength: 200 },
          },
          required: ['name', 'new_name'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({
          op: 'rename_deck',
          name: input.name,
          new_name: input.new_name,
        }, signal)),
      },
      {
        name: 'anki_delete_deck',
        label: 'Delete Anki deck',
        description: 'Delete an Anki deck by name. The Default deck cannot be deleted. Use only when the learner asks.',
        parameters: {
          type: 'object',
          properties: { name: { type: 'string', minLength: 1, maxLength: 200 } },
          required: ['name'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'delete_deck', name: input.name }, signal)),
      },
      {
        name: 'anki_search_notes',
        label: 'Search Anki notes',
        description: 'Search Anki notes with an Anki query, for example deck:Biology mitochondria.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', maxLength: 300 },
            limit: { type: 'integer', minimum: 1, maximum: 200 },
          },
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({
          op: 'search_notes',
          query: input.query || '',
          limit: input.limit || 50,
        }, signal)),
      },
      {
        name: 'anki_get_note',
        label: 'Get Anki note',
        description: 'Read one Anki note by numeric id, including Front, Back, tags, and deck.',
        parameters: {
          type: 'object',
          properties: { id: { type: 'integer' } },
          required: ['id'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'get_note', id: input.id }, signal)),
      },
      {
        name: 'anki_create_note',
        label: 'Create Anki note',
        description: 'Create a Basic Anki note with Front and Back. Search first to avoid duplicates.',
        parameters: {
          type: 'object',
          properties: {
            deck: { type: 'string', minLength: 1, maxLength: 200 },
            front: { type: 'string', minLength: 1, maxLength: 2000 },
            back: { type: 'string', minLength: 1, maxLength: 4000 },
            tags: { type: 'array', items: { type: 'string', maxLength: 50 }, maxItems: 20 },
          },
          required: ['front', 'back'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({
          op: 'create_note',
          deck: input.deck || 'Default',
          front: input.front,
          back: input.back,
          tags: input.tags || [],
        }, signal)),
      },
      {
        name: 'anki_update_note',
        label: 'Update Anki note',
        description: 'Update an existing Anki note Front, Back, tags, or deck.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            deck: { type: 'string', minLength: 1, maxLength: 200 },
            front: { type: 'string', minLength: 1, maxLength: 2000 },
            back: { type: 'string', minLength: 1, maxLength: 4000 },
            tags: { type: 'array', items: { type: 'string', maxLength: 50 }, maxItems: 20 },
          },
          required: ['id'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'update_note', ...input }, signal)),
      },
      {
        name: 'anki_delete_note',
        label: 'Delete Anki note',
        description: 'Delete one Anki note by id. Use only when the learner asks to remove the card.',
        parameters: {
          type: 'object',
          properties: { id: { type: 'integer' } },
          required: ['id'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'delete_note', id: input.id }, signal)),
      },
    ],
  });
};
