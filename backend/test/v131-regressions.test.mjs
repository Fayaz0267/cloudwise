import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discoverRequirements, buildUserTranscript } from '../src/index.mjs';
import { sanitizeDiscoveryHistory, toConverseMessages, classifyLocalDiscoveryIntent, describeFallback, classifyFallbackError } from '../src/discovery-reliability.mjs';
import { hasExplicitProceedIntent, normalizeRequirementSpec, extractExplicitRequirementsFromMessages } from '../src/requirement-discovery.mjs';

const U = content => ({ role: 'user', content });
const A = content => ({ role: 'assistant', content });
const toolReply = spec => ({ stopReason: 'tool_use', output: { message: { content: [{ toolUse: { name: 'submit_discovery_turn', input: { intent: 'project', spec } } }] } }, usage: {} });

// A mock that enforces the Bedrock Converse conversation rules.
function strictBedrock(spec = {}) {
  const calls = [];
  const invoke = async request => {
    calls.push(request);
    const messages = request.messages;
    if (messages[0]?.role !== 'user') throw Object.assign(new Error('A conversation must start with a user message'), { name: 'ValidationException' });
    for (let i = 1; i < messages.length; i += 1) {
      if (messages[i].role === messages[i - 1].role) throw Object.assign(new Error('Conversation must alternate roles'), { name: 'ValidationException' });
    }
    return toolReply(spec);
  };
  return { invoke, calls };
}
const run = (args, bedrock = strictBedrock()) => discoverRequirements({ ...args, dependencies: { invokeConverse: bedrock.invoke, retryOptions: { sleep: async () => {} } } });

// ---- Converse message validity -----------------------------------------------------------------

test('history that starts with an assistant message no longer forces local fallback', async () => {
  const turn = await run({ message: 'students', history: [A('Hi, what do you want to build?'), U('a school app'), A('Who uses it?')] });
  assert.equal(turn.degraded, false);
});

test('two consecutive user messages are merged instead of rejected by Bedrock', async () => {
  const bedrock = strictBedrock();
  const turn = await run({ message: 'students', history: [U('Build a school app'), U('for 2000 students'), A('Is that right?')] }, bedrock);
  assert.equal(turn.degraded, false);
  assert.deepEqual(bedrock.calls[0].messages.map(m => m.role), ['user', 'assistant', 'user']);
});

test('toConverseMessages always starts with user, alternates, and keeps only recent turns', () => {
  const messages = toConverseMessages([A('x'), U('a'), U('b'), A('c'), A('d'), U('e')], { maxMessages: 12 });
  assert.deepEqual(messages.map(m => m.role), ['user', 'assistant', 'user']);
  assert.match(messages[0].content, /a[\s\S]*b/);
  const long = Array.from({ length: 80 }, (_, i) => (i % 2 ? A(`a${i}`) : U(`u${i}`)));
  assert.ok(toConverseMessages(long, { maxMessages: 12 }).length <= 12);
});

// ---- Evidence survives long sessions -----------------------------------------------------------

test('a confirmed requirement stays confirmed after the conversation outgrows the old 30-message window', async () => {
  const spec = { problem: 'Track daily attendance', fieldStatus: { problem: 'confirmed' }, evidence: { problem: 'track daily attendance' } };
  const history = [U('Build a school app'), A('What problem?'), U('We need to track daily attendance for each class'), A('Who uses it?')];
  for (let i = 0; i < 30; i += 1) { history.push(U(`filler detail ${i}`)); history.push(A(`ok ${i}`)); }
  const turn = await run({ message: 'one more thing', history, spec }, strictBedrock({}));
  assert.equal(turn.spec.fieldStatus.problem, 'confirmed');
});

test('history shedding removes assistant messages first and protects the original idea and latest turns', () => {
  const history = [];
  for (let i = 0; i < 100; i += 1) { history.push(U(`user ${i}`)); history.push(A(`assistant ${i}`)); }
  const safe = sanitizeDiscoveryHistory(history, { maxMessages: 120 });
  assert.ok(safe.length <= 120);
  for (let i = 0; i < 100; i += 1) assert.ok(safe.some(m => m.content === `user ${i}`), `user ${i} must survive`);
  assert.equal(safe.at(-1).content, 'assistant 99');
});

test('a long transcript keeps the original idea and the newest messages', () => {
  const messages = ['ORIGINAL IDEA about a school app', ...Array.from({ length: 200 }, (_, i) => `middle message number ${i} with some padding text`), 'NEWEST ANSWER'];
  const text = buildUserTranscript(messages, 2000);
  assert.ok(text.length <= 2000);
  assert.match(text, /ORIGINAL IDEA/);
  assert.match(text, /NEWEST ANSWER/);
  assert.match(text, /earlier messages omitted/);
  assert.equal(buildUserTranscript(['short'], 2000), '1. short');
});

// ---- Honest failure messages ---------------------------------------------------------------------

test('fallback notices describe the real failure kind', () => {
  const kinds = [
    [{ name: 'ThrottlingException' }, 'transient', /temporarily unavailable/i],
    [{ name: 'AccessDeniedException', message: 'not authorized' }, 'access', /bedrock:InvokeModel/],
    [{ name: 'CredentialsProviderError' }, 'credentials', /credentials/i],
    [{ name: 'ExpiredTokenException' }, 'credentials', /expired/i],
    [{ name: 'ValidationException' }, 'request', /request format/i],
    [{ name: 'DiscoveryOutputError', code: 'DISCOVERY_TOOL_MISSING' }, 'output', /unusable format/i],
    [{ name: 'Error', code: 'ERR_MODULE_NOT_FOUND', message: "Cannot find package '@aws-sdk/client-bedrock-runtime'" }, 'setup', /npm install/],
    [{ name: 'SomethingElse' }, 'unknown', /could not be reached/i]
  ];
  for (const [error, kind, pattern] of kinds) {
    assert.equal(classifyFallbackError(error), kind, JSON.stringify(error));
    assert.match(describeFallback(error).notice, pattern);
  }
});

test('a permanent AccessDenied is not described as a temporary outage and is not retried', async () => {
  let attempts = 0;
  const turn = await discoverRequirements({
    message: 'Build a school attendance app',
    dependencies: { invokeConverse: async () => { attempts += 1; throw Object.assign(new Error('denied'), { name: 'AccessDeniedException' }); }, retryOptions: { sleep: async () => {} } }
  });
  assert.equal(attempts, 1);
  assert.equal(turn.degraded, true);
  assert.equal(turn.fallbackKind, 'access');
  assert.doesNotMatch(turn.message, /temporarily unavailable/i);
});

// ---- Intent --------------------------------------------------------------------------------------

test('a question about the active project stays a project turn; general questions still switch', () => {
  const history = [U('Build a school attendance app'), A('Who uses it?')];
  const spec = { problem: 'School attendance', capabilities: ['attendance'] };
  assert.equal(classifyLocalDiscoveryIntent({ message: 'How does login work for the app we are building?', history, spec }), 'project');
  assert.equal(classifyLocalDiscoveryIntent({ message: 'Explain how teachers will mark attendance in this app', history, spec }), 'project');
  assert.equal(classifyLocalDiscoveryIntent({ message: 'What is DynamoDB?', history, spec }), 'question');
  assert.equal(classifyLocalDiscoveryIntent({ message: 'What is DynamoDB?', history: [], spec: {} }), 'question');
});

// ---- Evidence matching ---------------------------------------------------------------------------

test('evidence must match whole words and be at least 3 characters', () => {
  const messages = ['please send email notifications to parents'];
  const status = quote => normalizeRequirementSpec({ capabilities: ['x'], fieldStatus: { capabilities: 'confirmed' }, evidence: { capabilities: quote } }, messages).fieldStatus.capabilities;
  assert.equal(status('ai'), 'inferred', '"ai" is inside "email", not a quote');
  assert.equal(status('a'), 'inferred');
  assert.equal(status('mail'), 'inferred', 'partial word');
  assert.equal(status('email notifications'), 'confirmed');
  assert.equal(status('Email   notifications!'), 'confirmed', 'punctuation and spacing are still ignored');
});

// ---- Proceed intent ------------------------------------------------------------------------------

test('proceed intent ignores unrelated negatives but still honours real stop instructions', () => {
  const proceed = [
    'go ahead', "that's all", 'nothing more, use defaults',
    'Not sure about payments yet, but go ahead and start building',
    'I do not know the budget, just start building',
    "don't forget teachers, then go ahead",
    'hold off on payments, otherwise go ahead',
    "don't wait, go ahead"
  ];
  const block = ['do not start building yet', 'wait, do not use defaults', "don't proceed", 'stop', 'no, stop', 'hold off, do not build it yet', 'not yet, wait'];
  for (const message of proceed) assert.equal(hasExplicitProceedIntent(message), true, message);
  for (const message of block) assert.equal(hasExplicitProceedIntent(message), false, message);
});

// ---- Extraction ----------------------------------------------------------------------------------

test('a permission statement does not erase earlier audiences, but an explicit correction does', () => {
  const added = extractExplicitRequirementsFromMessages(['Build a school app for students and parents', 'Only teachers can edit grades']);
  assert.deepEqual(added.targetUsers.sort(), ['Parents', 'Students', 'Teachers']);
  assert.deepEqual(added.replaceFields, []);
  const corrected = extractExplicitRequirementsFromMessages(['Build a school app for students and parents', 'Actually it is only for teachers']);
  assert.deepEqual(corrected.targetUsers, ['Teachers']);
  assert.deepEqual(corrected.replaceFields, ['targetUsers']);
});

test('audience size understands 5k and 2 thousand', () => {
  assert.match(extractExplicitRequirementsFromMessages(['App for 5k teachers to upload homework']).scale, /5k teachers/);
  assert.match(extractExplicitRequirementsFromMessages(['An app for 2 thousand students']).scale, /2 thousand students/);
  assert.match(extractExplicitRequirementsFromMessages(['An app for 2,000 students']).scale, /2,000 students/);
});

// ---- Deployment parity (guards the original "API serves it, template does not" bug) ---------------

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');

test('every route the backend serves is exposed by the SAM template', () => {
  const backendRoutes = [...read('backend/src/index.mjs').matchAll(/path\.endsWith\('\/(\w+)'\)/g)].map(match => match[1]);
  const templateRoutes = new Set([...read('backend/template.yaml').matchAll(/Path:\s*\/(\w+)/g)].map(match => match[1]));
  assert.ok(backendRoutes.length >= 7, 'route discovery regex must find the routes');
  for (const route of backendRoutes) assert.ok(templateRoutes.has(route), `/${route} is served by the backend but missing from backend/template.yaml`);
});

test('every endpoint the browser calls exists in the SAM template', () => {
  const used = new Set([...read('src/app.js').matchAll(/\+'\/(\w+)'/g)].map(match => match[1]));
  const templateRoutes = new Set([...read('backend/template.yaml').matchAll(/Path:\s*\/(\w+)/g)].map(match => match[1]));
  for (const route of ['discover', 'design', 'pricing']) assert.ok(used.has(route), `browser should call /${route}`);
  for (const route of used) assert.ok(templateRoutes.has(route), `browser calls /${route} but the template does not expose it`);
});

test('Lambda timeout stays under the 30 second API Gateway HTTP API limit', () => {
  const timeout = Number(read('backend/template.yaml').match(/Timeout:\s*(\d+)/)?.[1]);
  assert.ok(timeout > 0 && timeout < 30, `Timeout ${timeout} must be below 30 s`);
});
