'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = '/Users/pawelnawrocki/Documents/mcat';
const DEFAULT_PYTHON = path.join(ROOT, '.venv-anki/bin/python');
const DEFAULT_SCRIPT = path.join(ROOT, 'plugins/anki-flashcards/anki_crud.py');

const SIDE_SCHEMA = {
  oneOf: [
    { type: 'string', minLength: 1, maxLength: 4000 },
    {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['text', 'audio', 'image', 'diagram', 'plot'] },
          content: { type: 'string', maxLength: 4000 },
          text: { type: 'string', maxLength: 2000 },
          language: { type: 'string', enum: ['en', 'es'] },
          file: { type: 'string', maxLength: 200 },
          url: { type: 'string', maxLength: 2000 },
          alt: { type: 'string', maxLength: 200 },
          source: { type: 'string', maxLength: 4000 },
          placement: { type: 'string', enum: ['above', 'below', 'left', 'right', 'center'] },
          align: { type: 'string', enum: ['left', 'center', 'right'] },
          chart: { type: 'string', enum: ['line', 'bar', 'scatter'] },
          title: { type: 'string', maxLength: 120 },
          xlabel: { type: 'string', maxLength: 80 },
          ylabel: { type: 'string', maxLength: 80 },
          spec: { type: 'object' },
          series: { type: 'array' },
        },
        additionalProperties: false,
      },
    },
  ],
};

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
  let queue = Promise.resolve();
  const call = (request, signal) => {
    const run = queue.then(() => runAnki(config, request, signal || ctx.signal));
    queue = run.catch(() => {});
    return run;
  };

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
  ctx.handle('speak-card-audio', input => call({ op: 'speak_card_audio', ...asObject(input) }));
  ctx.handle('attach-image', input => call({ op: 'attach_image', ...asObject(input) }));
  ctx.handle('render-plot', input => call({ op: 'render_plot', spec: asObject(input) }));
  ctx.handle('get-media', input => call({ op: 'get_media', file: asObject(input).file }));

  ctx.registerInstructions({
    agents: ['teacher', 'practice'],
    text: [
      'Anki flashcards are available through the anki_* tools.',
      'Use them to create, read, update, or delete decks and cards in the local Anki collection.',
      'Create a card only after the learner understands the fact; cards are for later retrieval, not first teaching.',
      'Search before creating a card so you do not duplicate an existing Front.',
      'Plain Basic cards still work: Front is the cue, Back is the answer.',
      'For rich cards, pass Front and Back as block lists with text, audio, image, diagram, and plot blocks.',
      'Place each block above, below, left, right, or center relative to the side text.',
      'Use Spanish TTS when the card is Spanish or the learner asks to hear Spanish.',
      'Generate a Topview image when the card needs a picture, then attach that URL with anki_attach_image or an image block url.',
      'Use a Mermaid flowchart for pathways, including branches, a mind map for a topic tree, a sequence diagram for ordered exchanges, classDiagram, stateDiagram-v2, or usecase-beta for UML, eventmodeling for UI, command, event, and read-model frames, and a plot for numeric graphs.',
      'Put math in $...$ or $$...$$.',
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
        description: 'Read one Anki note by numeric id, including Front, Back, tags, deck, and rich layout.',
        parameters: {
          type: 'object',
          properties: { id: { type: 'integer' } },
          required: ['id'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'get_note', id: input.id }, signal)),
      },
      {
        name: 'anki_speak_card_audio',
        label: 'Speak Anki card audio',
        description: 'Generate ElevenLabs audio for card text in English or Spanish and save it in the Anki collection. Returns a media filename for an audio block.',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', minLength: 1, maxLength: 2000 },
            language: { type: 'string', enum: ['en', 'es'] },
          },
          required: ['text'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({
          op: 'speak_card_audio',
          text: input.text,
          language: input.language || 'en',
        }, signal)),
      },
      {
        name: 'anki_attach_image',
        label: 'Attach Anki card image',
        description: 'Download an https image, such as a Topview imageUrl, into the Anki collection. Returns a media filename for an image block.',
        parameters: {
          type: 'object',
          properties: {
            url: { type: 'string', minLength: 1, maxLength: 2000 },
          },
          required: ['url'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({
          op: 'attach_image',
          url: input.url,
        }, signal)),
      },
      {
        name: 'anki_render_plot',
        label: 'Render Anki card plot',
        description: 'Render a line, bar, or scatter plot to PNG and save it in the Anki collection. Returns a media filename for a plot block.',
        parameters: {
          type: 'object',
          properties: {
            chart: { type: 'string', enum: ['line', 'bar', 'scatter'] },
            title: { type: 'string', maxLength: 120 },
            xlabel: { type: 'string', maxLength: 80 },
            ylabel: { type: 'string', maxLength: 80 },
            series: {
              type: 'array',
              minItems: 1,
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string', maxLength: 80 },
                  x: { type: 'array' },
                  y: { type: 'array', items: { type: 'number' } },
                },
                required: ['y'],
                additionalProperties: false,
              },
            },
          },
          required: ['series'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => textResult(await call({ op: 'render_plot', spec: input }, signal)),
      },
      {
        name: 'anki_create_note',
        label: 'Create Anki note',
        description: 'Create an Anki note. Front and Back may be plain text or rich block lists with audio, images, diagrams, plots, math, and placement. Search first to avoid duplicates.',
        parameters: {
          type: 'object',
          properties: {
            deck: { type: 'string', minLength: 1, maxLength: 200 },
            front: SIDE_SCHEMA,
            back: SIDE_SCHEMA,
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
        description: 'Update an existing Anki note Front, Back, tags, or deck. Rich cards accept block lists.',
        parameters: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            deck: { type: 'string', minLength: 1, maxLength: 200 },
            front: SIDE_SCHEMA,
            back: SIDE_SCHEMA,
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
