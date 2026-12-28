'use strict';

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const LANGUAGES = ['python', 'csharp', 'java', 'javascript'];
const TYPES = ['multiple_choice', 'short_answer', 'coding'];
const DRILLS = require('./drills.cjs');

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

function quizPath(dataDirectory) {
  return path.join(dataDirectory, 'current-quiz.json');
}

function bindPath(dataDirectory) {
  return path.join(dataDirectory, 'teaching-bind.json');
}

function readBind(dataDirectory) {
  const file = bindPath(dataDirectory);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeBind(dataDirectory, chatId) {
  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.writeFileSync(bindPath(dataDirectory), JSON.stringify({ chatId }, null, 2) + '\n');
}

function readQuiz(dataDirectory) {
  const file = quizPath(dataDirectory);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeQuiz(dataDirectory, quiz) {
  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.writeFileSync(quizPath(dataDirectory), JSON.stringify(quiz, null, 2) + '\n');
}

function normalizeFollowUp(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const followUp = {};
  for (const band of ['high', 'mid', 'low']) {
    const text = String(value[band] || '').trim();
    if (text) followUp[band] = text;
  }
  return followUp;
}

function scoreBand(result) {
  if (!result || !result.total) return 'low';
  const ratio = result.correct / result.total;
  if (ratio >= 0.8) return 'high';
  if (ratio >= 0.5) return 'mid';
  return 'low';
}

function teachingContent(quiz, band) {
  const custom = quiz.followUp && quiz.followUp[band];
  if (custom) return custom;
  const missed = (quiz.result.items || [])
    .filter(item => !item.correct)
    .map(item => {
      const prompt = quiz.questions.find(question => question.id === item.id)?.prompt || item.id;
      return String(prompt).replace(/```diagram[\s\S]*?```/g, '[diagram]').replace(/\s+/g, ' ').trim();
    });
  const score = `${quiz.result.correct}/${quiz.result.total}`;
  if (band === 'high') return `Score ${score}. This section holds. Continue to the next idea.`;
  if (band === 'mid') return `Score ${score}. Review the missed items before moving on: ${missed.join('; ') || 'the missed questions'}.`;
  return `Score ${score}. Reteach the missed ideas before adding anything new: ${missed.join('; ') || 'the missed questions'}.`;
}

function buildTeachingUpdate(quiz) {
  if (!quiz?.submitted || !quiz.result) return null;
  const band = scoreBand(quiz.result);
  return {
    chatId: quiz.chatId || null,
    quizId: quiz.id,
    title: quiz.title,
    score: quiz.result.correct,
    total: quiz.result.total,
    band,
    content: teachingContent(quiz, band),
  };
}

function attachTeaching(quiz, options, previous, boundChatId) {
  const source = options && typeof options === 'object' ? options : {};
  quiz.chatId = source.chatId || previous?.chatId || boundChatId || null;
  quiz.buttonLabel = String(source.buttonLabel || previous?.buttonLabel || 'Take quiz').trim().slice(0, 48) || 'Take quiz';
  quiz.followUp = Object.keys(normalizeFollowUp(source.followUp)).length
    ? normalizeFollowUp(source.followUp)
    : (previous?.followUp || {});
  quiz.teachingUpdate = null;
  return quiz;
}

function normalizeLanguage(value) {
  const language = String(value || '').trim().toLowerCase();
  if (language === 'c#' || language === 'cs') return 'csharp';
  if (language === 'js' || language === 'node') return 'javascript';
  if (language === 'py') return 'python';
  return language;
}

function sampleQuiz() {
  return {
    id: 'sample',
    title: 'Sample teaching quiz',
    topic: 'programming basics',
    difficulty: 'beginner',
    timed: true,
    timeLimitSeconds: 180,
    perQuestionSeconds: null,
    questions: [
      {
        id: 'q1',
        type: 'multiple_choice',
        prompt: 'Which language runs with python3 on this machine?',
        choices: ['Python', 'HTML', 'CSS', 'SQL'],
        answerIndex: 0,
        explanation: 'Python source is executed with python3.',
      },
      {
        id: 'q2',
        type: 'short_answer',
        prompt: 'What keyword declares a constant in JavaScript?',
        accepted: ['const'],
        explanation: 'const declares a block-scoped constant.',
      },
      {
        id: 'q3',
        type: 'coding',
        prompt: 'Write a Python program that prints 4.',
        language: 'python',
        starterCode: 'print(0)\n',
        tests: { expectedStdout: '4' },
        explanation: 'print(4) writes 4 to standard output.',
      },
      {
        id: 'q4',
        type: 'coding',
        prompt: 'Write a JavaScript program that prints hello.',
        language: 'javascript',
        starterCode: 'console.log("todo");\n',
        tests: { expectedStdout: 'hello' },
        explanation: 'console.log("hello") prints hello.',
      },
    ],
  };
}

function normalizeQuestion(raw, index) {
  const question = asObject(raw);
  const type = String(question.type || '').trim();
  if (!TYPES.includes(type)) fail(`Question ${index + 1} has an unknown type.`);
  const prompt = String(question.prompt || question.query || '').trim();
  if (!prompt) fail(`Question ${index + 1} needs a prompt.`);
  const item = {
    id: String(question.id || `q${index + 1}`),
    type,
    prompt,
    explanation: String(question.explanation || '').trim(),
  };
  if (type === 'multiple_choice') {
    const choices = Array.isArray(question.choices) ? question.choices.map(choice => String(choice)) : [];
    if (choices.length < 2) fail(`Question ${index + 1} needs at least two choices.`);
    let answerIndex = question.answerIndex;
    if (answerIndex == null && question.answer != null) answerIndex = Number(question.answer);
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choices.length) {
      fail(`Question ${index + 1} needs a valid answerIndex.`);
    }
    item.choices = choices;
    item.answerIndex = answerIndex;
  }
  if (type === 'short_answer') {
    const accepted = Array.isArray(question.accepted)
      ? question.accepted.map(value => String(value).trim()).filter(Boolean)
      : [String(question.answer || '').trim()].filter(Boolean);
    if (!accepted.length) fail(`Question ${index + 1} needs an accepted short answer.`);
    item.accepted = accepted;
  }
  if (type === 'coding') {
    const language = normalizeLanguage(question.language);
    if (!LANGUAGES.includes(language)) fail(`Question ${index + 1} needs python, csharp, java, or javascript.`);
    item.language = language;
    item.starterCode = String(question.starterCode || '');
    item.tests = question.tests && typeof question.tests === 'object' ? question.tests : {};
  }
  return item;
}

function normalizeQuiz(raw) {
  const body = asObject(raw);
  const questions = Array.isArray(body.questions) ? body.questions.map(normalizeQuestion) : [];
  if (!questions.length) fail('A quiz needs at least one question.');
  const timeLimitSeconds = body.timeLimitSeconds == null || body.timeLimitSeconds === ''
    ? null
    : Number(body.timeLimitSeconds);
  const perQuestionSeconds = body.perQuestionSeconds == null || body.perQuestionSeconds === ''
    ? null
    : Number(body.perQuestionSeconds);
  if (timeLimitSeconds != null && (!Number.isFinite(timeLimitSeconds) || timeLimitSeconds < 1)) {
    fail('timeLimitSeconds must be a positive number.');
  }
  if (perQuestionSeconds != null && (!Number.isFinite(perQuestionSeconds) || perQuestionSeconds < 1)) {
    fail('perQuestionSeconds must be a positive number.');
  }
  return {
    id: String(body.id || `quiz-${Date.now()}`),
    title: String(body.title || body.topic || 'Teaching quiz'),
    topic: String(body.topic || 'general'),
    difficulty: String(body.difficulty || 'beginner'),
    timed: Boolean(body.timed) || timeLimitSeconds != null || perQuestionSeconds != null,
    timeLimitSeconds,
    perQuestionSeconds,
    questions,
    startedAt: body.startedAt || null,
    answers: body.answers && typeof body.answers === 'object' ? body.answers : {},
    submitted: Boolean(body.submitted),
    result: body.result || null,
  };
}

function extractJson(text) {
  const trimmed = String(text || '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) fail('The model did not return quiz JSON.');
  return JSON.parse(trimmed.slice(start, end + 1));
}

function messageText(message) {
  if (!message) return '';
  if (typeof message.content === 'string') return message.content;
  return (message.content || []).map(part => part && part.type === 'text' ? part.text : '').join('\n');
}

async function pickModel(ctx) {
  const catalog = await ctx.inference.catalog();
  const slot = catalog.slots?.cheap || catalog.slots?.strong || catalog.defaults;
  if (!slot || !slot.model) fail('Connect a model in Settings before generating a quiz.');
  return { ...slot.model, ...(slot.thinkingLevel ? { thinkingLevel: slot.thinkingLevel } : {}) };
}

function generationPrompt(input) {
  const topic = String(input.topic || 'general knowledge').trim();
  const difficulty = String(input.difficulty || 'beginner').trim();
  const count = Math.min(12, Math.max(1, Number(input.numQuestions) || 5));
  const types = Array.isArray(input.types) && input.types.length
    ? input.types.filter(type => TYPES.includes(type))
    : TYPES;
  const languages = Array.isArray(input.languages) && input.languages.length
    ? input.languages.map(normalizeLanguage).filter(language => LANGUAGES.includes(language))
    : LANGUAGES;
  return [
    `Create ${count} quiz questions about ${topic} at ${difficulty} difficulty.`,
    `Use only these question types: ${types.join(', ')}.`,
    `Coding questions must use one of: ${languages.join(', ')}.`,
    'Return only JSON with key "questions".',
    'Each question has type, prompt, and explanation.',
    'multiple_choice also has choices (array of strings) and answerIndex (0-based).',
    'short_answer also has accepted (array of acceptable answers).',
    'coding also has language, starterCode, and tests.expectedStdout.',
    'Prompts, choices, and explanations may use markdown.',
    'When a question needs a process, pathway, topic tree, UML figure, event model, or ordered exchange, include a ```diagram fence with official Mermaid flowchart, mindmap, sequence, classDiagram, stateDiagram-v2, usecase-beta, or eventmodeling syntax.',
    'Flowcharts may branch, join, or include decisions. Use mindmap for a topic tree. Use classDiagram, stateDiagram-v2, or usecase-beta for UML. Use eventmodeling for UI, command, event, and read-model frames.',
    'Keep the diagram as given information, not the hidden answer.',
  ].join(' ');
}

async function generateQuiz(ctx, input, signal) {
  const model = await pickModel(ctx);
  const message = await ctx.inference.complete({
    model,
    purpose: 'user',
    signal,
    options: { temperature: 0.4, maxTokens: 2500, timeoutMs: 60000 },
    context: {
      messages: [{ role: 'user', content: generationPrompt(input) }],
    },
  });
  if (message.stopReason && message.stopReason !== 'stop' && message.stopReason !== 'end') {
    fail(message.errorMessage || `Quiz generation stopped: ${message.stopReason}`);
  }
  const parsed = extractJson(messageText(message));
  return normalizeQuiz({
    title: input.title || `${input.topic || 'Generated'} quiz`,
    topic: input.topic,
    difficulty: input.difficulty,
    timed: input.timed,
    timeLimitSeconds: input.timeLimitSeconds,
    perQuestionSeconds: input.perQuestionSeconds,
    questions: parsed.questions,
  });
}

function firstExisting(paths) {
  return paths.find(candidate => candidate && fs.existsSync(candidate)) || null;
}

function commandOk(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 8000 });
  return result.status === 0;
}

function javaHomes() {
  const homes = [];
  if (process.env.JAVA_HOME) homes.push(process.env.JAVA_HOME);
  homes.push(
    '/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home',
    '/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home',
    '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/usr/local/opt/openjdk/libexec/openjdk.jdk/Contents/Home',
  );
  const vmRoot = '/Library/Java/JavaVirtualMachines';
  if (fs.existsSync(vmRoot)) {
    for (const name of fs.readdirSync(vmRoot)) {
      homes.push(path.join(vmRoot, name, 'Contents', 'Home'));
    }
  }
  return homes;
}

function javaBin(name) {
  for (const home of javaHomes()) {
    const candidate = path.join(home, 'bin', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  const brewBin = firstExisting([
    `/opt/homebrew/opt/openjdk/bin/${name}`,
    `/usr/local/opt/openjdk/bin/${name}`,
  ]);
  return brewBin || name;
}

function csharpSdkMajor() {
  const result = spawnSync('dotnet', ['--list-sdks'], { encoding: 'utf8', timeout: 8000 });
  if (result.status !== 0) return null;
  const majors = String(result.stdout || '')
    .split('\n')
    .map(line => Number.parseInt(line, 10))
    .filter(value => Number.isInteger(value) && value > 0);
  return majors.length ? Math.max(...majors) : null;
}

function runtimes() {
  const javac = javaBin('javac');
  const java = javaBin('java');
  return {
    python: commandOk('python3', ['--version']),
    javascript: commandOk('node', ['--version']),
    csharp: csharpSdkMajor() != null,
    java: javac !== 'javac' && fs.existsSync(javac) && commandOk(javac, ['-version']),
  };
}

function runProcess(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: options.env || process.env,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), options.timeoutMs || 8000);
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => {
      clearTimeout(timer);
      resolve({ ok: false, stdout, stderr: error.message, code: null });
    });
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout, stderr, code });
    });
  });
}

async function runCoding(language, code) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'teaching-quiz-'));
  try {
    if (language === 'python') {
      const file = path.join(dir, 'answer.py');
      await fsp.writeFile(file, code, 'utf8');
      return await runProcess('python3', [file], { cwd: dir });
    }
    if (language === 'javascript') {
      const file = path.join(dir, 'answer.js');
      await fsp.writeFile(file, code, 'utf8');
      return await runProcess('node', [file], { cwd: dir });
    }
    if (language === 'java') {
      const file = path.join(dir, 'Main.java');
      await fsp.writeFile(file, code, 'utf8');
      const compiled = await runProcess(javaBin('javac'), ['Main.java'], { cwd: dir, timeoutMs: 15000 });
      if (!compiled.ok) return compiled;
      return await runProcess(javaBin('java'), ['Main'], { cwd: dir });
    }
    if (language === 'csharp') {
      const major = csharpSdkMajor();
      if (!major) {
        return { ok: false, stdout: '', stderr: 'A .NET SDK is required to run C# answers.', code: null };
      }
      await fsp.writeFile(path.join(dir, 'QuizRun.csproj'), [
        '<Project Sdk="Microsoft.NET.Sdk">',
        '  <PropertyGroup>',
        '    <OutputType>Exe</OutputType>',
        `    <TargetFramework>net${major}.0</TargetFramework>`,
        '    <ImplicitUsings>enable</ImplicitUsings>',
        '    <Nullable>enable</Nullable>',
        '  </PropertyGroup>',
        '</Project>',
        '',
      ].join('\n'), 'utf8');
      await fsp.writeFile(path.join(dir, 'Program.cs'), code, 'utf8');
      return await runProcess('dotnet', ['run', '--project', dir], {
        cwd: dir,
        timeoutMs: 30000,
        env: {
          ...process.env,
          DOTNET_NOLOGO: '1',
          DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1',
          DOTNET_CLI_TELEMETRY_OPTOUT: '1',
        },
      });
    }
    fail(`Unsupported language: ${language}`);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

function normalizeText(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

async function gradeQuestion(question, answer) {
  if (!answer || answer.timedOut) {
    return { correct: false, timedOut: true, detail: 'Timed out.' };
  }
  if (question.type === 'multiple_choice') {
    const choiceIndex = Number(answer.choiceIndex);
    return {
      correct: choiceIndex === question.answerIndex,
      detail: question.explanation,
      expected: question.choices[question.answerIndex],
    };
  }
  if (question.type === 'short_answer') {
    const given = normalizeText(answer.text);
    const correct = question.accepted.some(item => normalizeText(item) === given);
    return { correct, detail: question.explanation, expected: question.accepted[0] };
  }
  const run = await runCoding(question.language, String(answer.code || ''));
  const expected = question.tests && question.tests.expectedStdout != null
    ? String(question.tests.expectedStdout).trim()
    : null;
  const stdout = String(run.stdout || '').trim();
  const correct = Boolean(run.ok) && (expected == null || stdout === expected);
  return {
    correct,
    detail: question.explanation,
    stdout,
    stderr: run.stderr,
    expected,
    runtimeOk: run.ok,
  };
}

async function gradeQuiz(quiz) {
  const items = [];
  for (const question of quiz.questions) {
    items.push({
      id: question.id,
      type: question.type,
      ...(await gradeQuestion(question, quiz.answers[question.id])),
    });
  }
  const correct = items.filter(item => item.correct).length;
  return {
    correct,
    total: items.length,
    items,
  };
}

function publicDrills() {
  return DRILLS.map(subject => ({
    id: subject.id,
    title: subject.title,
    topics: subject.topics.map(topic => ({
      id: topic.id,
      title: topic.title,
      questionCount: topic.questions.length,
    })),
  }));
}

function findDrill(topicId) {
  for (const subject of DRILLS) {
    const topic = subject.topics.find(item => item.id === topicId);
    if (topic) return { subject, topic };
  }
  return null;
}

function publicQuiz(quiz) {
  if (!quiz) return null;
  const { followUp, ...rest } = quiz;
  return {
    ...rest,
    buttonLabel: quiz.buttonLabel || 'Take quiz',
    chatId: quiz.chatId || null,
    teachingUpdate: quiz.submitted ? buildTeachingUpdate(quiz) : null,
    questions: quiz.questions.map(question => {
      const copy = { ...question };
      if (!quiz.submitted) {
        delete copy.answerIndex;
        delete copy.accepted;
        delete copy.explanation;
      }
      return copy;
    }),
  };
}

const mcSchema = {
  type: 'object',
  properties: {
    choices: { type: 'array', items: { type: 'string' }, minItems: 2 },
    answerIndex: { type: 'integer', minimum: 0 },
    explanation: { type: 'string' },
  },
  required: ['choices', 'answerIndex'],
  additionalProperties: false,
};

const shortSchema = {
  type: 'object',
  properties: {
    accepted: { type: 'array', items: { type: 'string' }, minItems: 1 },
    explanation: { type: 'string' },
  },
  required: ['accepted'],
  additionalProperties: false,
};

const codingSchema = {
  type: 'object',
  properties: {
    language: { type: 'string', enum: LANGUAGES },
    starterCode: { type: 'string' },
    expectedStdout: { type: 'string' },
    explanation: { type: 'string' },
  },
  required: ['language'],
  additionalProperties: false,
};

exports.activate = ctx => {
  fs.mkdirSync(ctx.dataDirectory, { recursive: true });

  function publishQuiz(quiz, options) {
    const previous = readQuiz(ctx.dataDirectory);
    attachTeaching(quiz, options, previous, readBind(ctx.dataDirectory)?.chatId);
    quiz.startedAt = Date.now();
    quiz.answers = {};
    quiz.submitted = false;
    quiz.result = null;
    quiz.teachingUpdate = null;
    writeQuiz(ctx.dataDirectory, quiz);
    ctx.events.emit('quiz-offered', { chatId: quiz.chatId, quizId: quiz.id, buttonLabel: quiz.buttonLabel });
    return quiz;
  }

  ctx.handle('status', () => {
    const quiz = readQuiz(ctx.dataDirectory);
    return {
      ok: true,
      quiz: publicQuiz(quiz),
      teaching: quiz ? buildTeachingUpdate(quiz) : null,
      boundChatId: readBind(ctx.dataDirectory)?.chatId || quiz?.chatId || null,
      languages: LANGUAGES,
      types: TYPES,
      runtimes: runtimes(),
      drills: publicDrills(),
    };
  });
  ctx.handle('list-drills', () => ({ ok: true, subjects: publicDrills() }));
  ctx.handle('start-drill', input => {
    const topicId = String(asObject(input).topicId || '').trim();
    const found = findDrill(topicId);
    if (!found) fail('That teaching topic has no drill.');
    const quiz = normalizeQuiz({
      id: `drill-${found.topic.id}-${Date.now()}`,
      title: `${found.subject.title}: ${found.topic.title}`,
      topic: found.topic.title,
      difficulty: 'beginner',
      timed: false,
      timeLimitSeconds: null,
      perQuestionSeconds: null,
      questions: found.topic.questions,
    });
    publishQuiz(quiz, { chatId: null, buttonLabel: 'Start drill' });
    return { ok: true, quiz: publicQuiz(quiz) };
  });
  ctx.handle('bind-session', input => {
    const chatId = String(asObject(input).chatId || '').trim();
    if (!chatId) fail('A teaching session is required.');
    writeBind(ctx.dataDirectory, chatId);
    const quiz = readQuiz(ctx.dataDirectory);
    if (!quiz) return { ok: true, chatId };
    quiz.chatId = chatId;
    writeQuiz(ctx.dataDirectory, quiz);
    return { ok: true, chatId, quiz: publicQuiz(quiz) };
  });
  ctx.handle('sample', input => {
    const options = input && typeof input === 'object' ? { ...input } : {};
    if (options.timed === false) {
      options.timeLimitSeconds = null;
      options.perQuestionSeconds = null;
    }
    const quiz = normalizeQuiz({ ...sampleQuiz(), ...options, questions: sampleQuiz().questions });
    publishQuiz(quiz, options);
    return { ok: true, quiz: publicQuiz(quiz) };
  });
  ctx.handle('start', input => {
    const body = asObject(input);
    const quiz = normalizeQuiz(body);
    publishQuiz(quiz, body);
    return { ok: true, quiz: publicQuiz(quiz) };
  });
  ctx.handle('generate', async (input, signal) => {
    const body = asObject(input || {});
    const quiz = await generateQuiz(ctx, body, signal || ctx.signal);
    publishQuiz(quiz, body);
    return { ok: true, quiz: publicQuiz(quiz) };
  });
  ctx.handle('answer', input => {
    const body = asObject(input);
    const quiz = readQuiz(ctx.dataDirectory);
    if (!quiz || quiz.submitted) fail('No active quiz.');
    quiz.answers[String(body.questionId)] = body.answer;
    writeQuiz(ctx.dataDirectory, quiz);
    return { ok: true };
  });
  ctx.handle('submit', async () => {
    const quiz = readQuiz(ctx.dataDirectory);
    if (!quiz) fail('No active quiz.');
    quiz.submitted = true;
    quiz.result = await gradeQuiz(quiz);
    quiz.teachingUpdate = buildTeachingUpdate(quiz);
    writeQuiz(ctx.dataDirectory, quiz);
    ctx.events.emit('quiz-scored', quiz.teachingUpdate);
    return { ok: true, quiz: publicQuiz(quiz), result: quiz.result, teaching: quiz.teachingUpdate };
  });
  ctx.handle('run-code', async input => {
    const body = asObject(input);
    return { ok: true, run: await runCoding(normalizeLanguage(body.language), String(body.code || '')) };
  });

  ctx.registerQuestionType({
    id: 'quiz-mc',
    label: 'Multiple choice',
    contractVersion: 1,
    showThinking: false,
    questionSchema: mcSchema,
    answerSchema: {
      type: 'object',
      properties: { choiceIndex: { type: 'integer', minimum: 0 } },
      required: ['choiceIndex'],
      additionalProperties: false,
    },
    teach: {
      toolName: 'quiz_multiple_choice',
      description: 'Ask a multiple-choice teaching check. Put the question in question and choices plus answerIndex in payload.',
    },
    gradeAnswer: ({ input, answer }) => ({
      correct: Number(answer.choiceIndex) === Number(input.payload.answerIndex),
      expected: input.payload.choices[input.payload.answerIndex],
      explanation: input.payload.explanation || '',
    }),
  });

  ctx.registerQuestionType({
    id: 'quiz-short',
    label: 'Short answer',
    contractVersion: 1,
    showThinking: true,
    questionSchema: shortSchema,
    answerSchema: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
      additionalProperties: false,
    },
    teach: {
      toolName: 'quiz_short_answer',
      description: 'Ask a short-answer teaching check. Put accepted answers in payload.accepted.',
    },
    gradeAnswer: ({ input, answer }) => ({
      correct: input.payload.accepted.some(item => normalizeText(item) === normalizeText(answer.text)),
      expected: input.payload.accepted[0],
      explanation: input.payload.explanation || '',
    }),
  });

  ctx.registerQuestionType({
    id: 'quiz-code',
    label: 'Coding response',
    contractVersion: 1,
    showThinking: true,
    questionSchema: codingSchema,
    answerSchema: {
      type: 'object',
      properties: { code: { type: 'string' } },
      required: ['code'],
      additionalProperties: false,
    },
    teach: {
      toolName: 'quiz_coding',
      description: 'Ask a coding teaching check in python, csharp, java, or javascript. Optional expectedStdout is compared after a local run.',
    },
    validateQuestion: ({ input }) => {
      if (!LANGUAGES.includes(normalizeLanguage(input.payload.language))) {
        return ['Coding language must be python, csharp, java, or javascript.'];
      }
    },
    gradeAnswer: async ({ input, answer }) => {
      const language = normalizeLanguage(input.payload.language);
      const run = await runCoding(language, String(answer.code || ''));
      const expected = input.payload.expectedStdout == null ? null : String(input.payload.expectedStdout).trim();
      const stdout = String(run.stdout || '').trim();
      return {
        correct: Boolean(run.ok) && (expected == null || stdout === expected),
        stdout,
        stderr: run.stderr,
        expected,
        explanation: input.payload.explanation || '',
      };
    },
  });

  ctx.registerInstructions({
    agents: ['teacher'],
    text: [
      'Teaching quizzes are available.',
      'After a section holds together, call quiz_offer. That places a Take quiz button in the teaching page.',
      'Supply questions, or a topic so the quiz can be generated.',
      'Quizzes may include multiple choice, short answer, and coding in python, csharp, java, or javascript.',
      'A prompt, choice, or explanation may include a ```diagram fence when the item needs an animated process, pathway, topic tree, UML figure, event model, or ordered exchange.',
      'Diagrams may use flowchart TD or flowchart LR with branches, joins, and decisions, mindmap for a topic tree, a sequence diagram, classDiagram, stateDiagram-v2, usecase-beta, or eventmodeling.',
      'Set followUp.high, followUp.mid, and followUp.low to the teaching text that should replace the lesson after each score band.',
      'High is 80 percent or better, mid is 50 to 79 percent, and low is below 50 percent.',
      'The learner takes the quiz in the same teaching window. The button is replaced by the quiz, then by the score follow-up.',
      'After submission, call quiz_status and continue from teachingUpdate.content. Do not reveal answers before submission.',
    ].join(' '),
  });

  ctx.registerTools({
    agents: ['teacher'],
    create: context => [
      {
        name: 'quiz_generate',
        label: 'Generate teaching quiz',
        description: 'Generate a teaching quiz with multiple choice, short answer, and/or coding questions. Optional timed limits.',
        parameters: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            difficulty: { type: 'string' },
            numQuestions: { type: 'integer', minimum: 1, maximum: 12 },
            types: { type: 'array', items: { type: 'string', enum: TYPES } },
            languages: { type: 'array', items: { type: 'string', enum: LANGUAGES } },
            timed: { type: 'boolean' },
            timeLimitSeconds: { type: 'integer', minimum: 1 },
            perQuestionSeconds: { type: 'integer', minimum: 1 },
          },
          required: ['topic'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => {
          const quiz = await generateQuiz(ctx, input, signal);
          publishQuiz(quiz, { ...input, chatId: context.chatId });
          return textResult({
            ok: true,
            buttonLabel: quiz.buttonLabel,
            title: quiz.title,
            chatId: quiz.chatId,
            quiz: publicQuiz(quiz),
          });
        },
      },
      {
        name: 'quiz_offer',
        label: 'Offer teaching quiz',
        description: 'Create a teaching-page button that opens a quiz. After the learner submits, the teaching page updates from the score band.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            topic: { type: 'string' },
            buttonLabel: { type: 'string' },
            difficulty: { type: 'string' },
            numQuestions: { type: 'integer', minimum: 1, maximum: 12 },
            types: { type: 'array', items: { type: 'string', enum: TYPES } },
            languages: { type: 'array', items: { type: 'string', enum: LANGUAGES } },
            timed: { type: 'boolean' },
            timeLimitSeconds: { type: 'integer', minimum: 1 },
            perQuestionSeconds: { type: 'integer', minimum: 1 },
            questions: { type: 'array', minItems: 1 },
            followUp: {
              type: 'object',
              properties: {
                high: { type: 'string' },
                mid: { type: 'string' },
                low: { type: 'string' },
              },
              additionalProperties: false,
            },
          },
          required: ['topic'],
          additionalProperties: false,
        },
        execute: async (_id, input, signal) => {
          const quiz = Array.isArray(input.questions) && input.questions.length
            ? normalizeQuiz(input)
            : await generateQuiz(ctx, input, signal);
          publishQuiz(quiz, { ...input, chatId: context.chatId });
          return textResult({
            ok: true,
            buttonLabel: quiz.buttonLabel,
            title: quiz.title,
            chatId: quiz.chatId,
            quiz: publicQuiz(quiz),
          });
        },
      },
      {
        name: 'quiz_start',
        label: 'Start teaching quiz',
        description: 'Start a teaching quiz from authored questions. Supports timed limits.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            topic: { type: 'string' },
            timed: { type: 'boolean' },
            timeLimitSeconds: { type: 'integer', minimum: 1 },
            perQuestionSeconds: { type: 'integer', minimum: 1 },
            questions: { type: 'array', minItems: 1 },
          },
          required: ['questions'],
          additionalProperties: false,
        },
        execute: async (_id, input) => {
          const quiz = normalizeQuiz(input);
          publishQuiz(quiz, { ...input, chatId: context.chatId });
          return textResult({
            ok: true,
            buttonLabel: quiz.buttonLabel,
            title: quiz.title,
            chatId: quiz.chatId,
            quiz: publicQuiz(quiz),
          });
        },
      },
      {
        name: 'quiz_status',
        label: 'Teaching quiz status',
        description: 'Show the current teaching quiz, timer settings, and score if submitted.',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        execute: async () => textResult({ ok: true, quiz: publicQuiz(readQuiz(ctx.dataDirectory)) }),
      },
    ],
  });
};
