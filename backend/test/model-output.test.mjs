import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelOutputError, parseModelJson } from '../src/model-output.mjs';

test('parses a clean JSON architecture object', () => {
  const plan = parseModelJson('{"appName":"Video app","nodes":[],"edges":[]}');
  assert.equal(plan.appName, 'Video app');
});

test('extracts JSON from a fenced response', () => {
  const plan = parseModelJson('```json\n{"appName":"Video app","nodes":[],"edges":[]}\n```');
  assert.equal(plan.appName, 'Video app');
});

test('repairs a missing comma between array elements', () => {
  const plan = parseModelJson('{"capabilities":["upload videos"\n "generate transcripts"]}');
  assert.deepEqual(plan.capabilities, ['upload videos', 'generate transcripts']);
});

test('repairs a missing comma between object properties', () => {
  const plan = parseModelJson('{"appName":"Video app"\n "summary":"A learning platform"}');
  assert.equal(plan.summary, 'A learning platform');
});

test('repairs more than one explicitly detected missing separator', () => {
  const plan = parseModelJson('{"items":["one" "two" "three"],"meta":{"a":1 "b":2}}');
  assert.deepEqual(plan.items, ['one', 'two', 'three']);
  assert.deepEqual(plan.meta, { a: 1, b: 2 });
});

test('does not confuse braces inside JSON strings with object boundaries', () => {
  const plan = parseModelJson('{"summary":"Use { and } as literal characters","nodes":[]}');
  assert.equal(plan.summary, 'Use { and } as literal characters');
});

test('rejects truncated max-token responses with a clear error', () => {
  assert.throws(
    () => parseModelJson('{"appName":"unfinished"', { stopReason: 'max_tokens' }),
    error => error instanceof ModelOutputError && error.code === 'MODEL_OUTPUT_TRUNCATED'
  );
});

test('does not guess repairs for unrelated malformed JSON', () => {
  assert.throws(
    () => parseModelJson('{"appName": undefined, "nodes":[]}'),
    error => error instanceof ModelOutputError && error.code === 'MODEL_OUTPUT_INVALID_JSON'
  );
});

test('rejects a response without a complete root object', () => {
  assert.throws(
    () => parseModelJson('Here is the plan: {"appName":"unfinished"'),
    error => error instanceof ModelOutputError && error.code === 'MODEL_OUTPUT_INVALID_JSON'
  );
});
