import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISCOVERY_TOOL_CONFIG,
  DISCOVERY_TOOL_NAME,
  DiscoveryOutputError,
  extractDiscoveryToolInput
} from '../src/discovery-model-output.mjs';

const fullSpec = {
  problem: 'Help citizens submit complaints',
  targetUsers: ['Citizens'], roles: [], capabilities: ['Submit complaints'],
  workflows: ['A citizen submits a complaint'], dataEntities: ['Complaint'],
  dataDecision: 'Store complaint records', integrations: [],
  securityDecision: 'Citizens sign in and see their own complaints',
  scale: '', budget: '', constraints: '', outOfScope: [], acceptanceCriteria: [],
  fieldStatus: {}, evidence: {}, assumptions: [], unknowns: []
};

function validResult(input = {}) {
  return {
    stopReason: 'tool_use',
    output: { message: { content: [{ toolUse: {
      name: DISCOVERY_TOOL_NAME,
      toolUseId: 'test-tool-use',
      input: {
        intent: 'project', message: 'I understand the complaint app.', nextQuestion: 'Who will use it?',
        spec: fullSpec, ...input
      }
    } }] } }
  };
}

test('discovery uses a forced named tool call instead of unbounded JSON text', () => {
  assert.equal(DISCOVERY_TOOL_CONFIG.toolChoice.tool.name, DISCOVERY_TOOL_NAME);
  assert.equal(DISCOVERY_TOOL_CONFIG.tools[0].toolSpec.name, DISCOVERY_TOOL_NAME);
  assert.ok(DISCOVERY_TOOL_CONFIG.tools[0].toolSpec.inputSchema.json.required.includes('spec'));
  assert.equal(Object.hasOwn(DISCOVERY_TOOL_CONFIG.tools[0].toolSpec.inputSchema.json.properties.spec, 'required'), false, 'spec must support incremental partial updates');
});

test('extracts the structured discovery input from a valid Nova tool-use response', () => {
  const input = extractDiscoveryToolInput(validResult());
  assert.equal(input.intent, 'project');
  assert.equal(input.spec.problem, 'Help citizens submit complaints');
});

test('rejects a missing forced tool call with a discovery-specific recoverable error', () => {
  assert.throws(
    () => extractDiscoveryToolInput({ stopReason: 'end_turn', output: { message: { content: [{ text: 'Here is my answer.' }] } } }),
    error => error instanceof DiscoveryOutputError && error.code === 'DISCOVERY_TOOL_MISSING' && /project notes/i.test(error.message)
  );
});

test('reports a token-truncated discovery response without using the architecture JSON error', () => {
  assert.throws(
    () => extractDiscoveryToolInput({ stopReason: 'max_tokens', output: { message: { content: [] } } }),
    error => error instanceof DiscoveryOutputError && error.code === 'DISCOVERY_OUTPUT_TRUNCATED' && /coach response was cut off/i.test(error.message)
  );
});

test('accepts a partial requirement update and fills omitted coach wrapper fields safely', () => {
  const input = extractDiscoveryToolInput({
    stopReason: 'tool_use',
    output: { message: { content: [{ toolUse: { name: DISCOVERY_TOOL_NAME, input: {
      intent: 'project',
      spec: { capabilities: ['Browse constitutional domains'] }
    } } }] } }
  });
  assert.equal(input.intent, 'project');
  assert.equal(input.spec.capabilities[0], 'Browse constitutional domains');
  assert.equal(input.nextQuestion, '');
  assert.match(input.message, /updated the requirements/i);
  assert.equal(input.partial, true);
});

test('recovers a sparse tool update from existing requirement notes without discarding them', () => {
  const previous = { problem: 'Inform citizens about constitutional rules', capabilities: ['Browse domains'] };
  const input = extractDiscoveryToolInput({
    stopReason: 'tool_use',
    output: { message: { content: [{ toolUse: { name: DISCOVERY_TOOL_NAME, input: { intent: 'project' } } }] } }
  }, { fallbackSpec: previous, fallbackIntent: 'project' });
  assert.equal(input.spec.problem, previous.problem);
  assert.deepEqual(input.spec.capabilities, previous.capabilities);
  assert.match(input.message, /kept your existing/i);
});

test('does not accept an entirely empty tool payload without existing notes', () => {
  assert.throws(
    () => extractDiscoveryToolInput({
      stopReason: 'tool_use',
      output: { message: { content: [{ toolUse: { name: DISCOVERY_TOOL_NAME, input: {} } }] } }
    }),
    error => error instanceof DiscoveryOutputError && error.code === 'DISCOVERY_OUTPUT_INVALID'
  );
});
