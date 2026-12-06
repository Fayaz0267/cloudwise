import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../src/index.mjs';

const post = (path, body) => handler({ rawPath: path, httpMethod: 'POST', body: JSON.stringify(body) });

test('discovery route rejects an empty message without calling Bedrock', async () => {
  const result = await post('/api/discover', { message: '   ' });
  assert.equal(result.statusCode, 400);
  assert.equal(JSON.parse(result.body).code, 'INVALID_DISCOVERY_MESSAGE');
});

test('direct design calls cannot bypass requirement confirmation', async () => {
  const result = await post('/api/design', {
    idea: 'A student task tracker where students create tasks and set due dates.'
  });
  assert.equal(result.statusCode, 409);
  assert.equal(JSON.parse(result.body).code, 'REQUIREMENTS_NOT_CONFIRMED');
});

test('design route rejects confirmed-but-incomplete requirements without calling Bedrock', async () => {
  const result = await post('/api/design', {
    idea: 'A student task tracker.',
    requirementsConfirmed: true,
    requirements: { problem: 'Track student work', fieldStatus: { problem: 'confirmed' } },
    discoveryMessages: [{ role: 'user', content: 'I need to track student work.' }]
  });
  assert.equal(result.statusCode, 409);
  assert.equal(JSON.parse(result.body).code, 'REQUIREMENTS_NOT_READY');
});
