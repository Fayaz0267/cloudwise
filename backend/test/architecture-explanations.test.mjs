import test from 'node:test';
import assert from 'node:assert/strict';
import { explainEdge, explainNode, nodeLabel } from '../../src/architecture-explanations.js';

const catalog = {
  lambda: { name: 'AWS Lambda', short: 'Serverless logic', description: 'Runs code on demand.', why: 'No server to manage.', beginner: 'Small on-demand code.' },
  scheduler: { name: 'EventBridge Scheduler', short: 'Scheduled triggers', description: 'Runs at a chosen time.', why: 'Handles timing.', beginner: 'An alarm clock.' },
  ses: { name: 'Amazon SES', short: 'Email delivery', description: 'Sends application email.', why: 'Email delivery.', beginner: 'Your app email sender.' },
  sns: { name: 'Amazon SNS', short: 'Notifications', description: 'Publishes notifications.', why: 'Fan-out delivery.', beginner: 'A broadcast bell.' },
  apigateway: { name: 'API Gateway', short: 'API entry', description: 'Accepts API calls.', why: 'Managed HTTPS API.', beginner: 'Reception desk.' },
  cognito: { name: 'Amazon Cognito', short: 'Authentication', description: 'Handles identity.', why: 'Managed identity.', beginner: 'Sign-in manager.' },
  dynamodb: { name: 'DynamoDB', short: 'NoSQL database', description: 'Stores records.', why: 'Managed database.', beginner: 'Online records.' }
};

test('distinguishes application and reminder Lambda roles', () => {
  assert.equal(nodeLabel({ id: 'logic', service: 'lambda' }, catalog), 'Application API Lambda');
  assert.equal(nodeLabel({ id: 'reminder-worker', service: 'lambda' }, catalog), 'Reminder worker Lambda');
});

test('preserves an explicit model-generated node display name', () => {
  assert.equal(nodeLabel({ id: 'worker-2', service: 'lambda', name: 'Image resize worker' }, catalog), 'Image resize worker');
});

test('explains a node role and its incoming/outgoing connections', () => {
  const architecture = {
    nodes: [
      { id: 'api', service: 'apigateway' },
      { id: 'logic', service: 'lambda', role: 'Create and update tasks' },
      { id: 'data', service: 'dynamodb' }
    ],
    edges: [
      { id: 'e1', source: 'api', target: 'logic', label: 'API request' },
      { id: 'e2', source: 'logic', target: 'data', label: 'Read/write task' }
    ]
  };
  const detail = explainNode(architecture.nodes[1], architecture, catalog);
  assert.equal(detail.role, 'Create and update tasks');
  assert.equal(detail.incoming[0].nodeLabel, 'Application API entry point');
  assert.equal(detail.outgoing[0].label, 'Read/write task');
  assert.match(detail.notes, /least-privilege/i);
});

test('explains the Lambda-to-Scheduler control-plane call', () => {
  const architecture = { nodes: [{ id: 'api-handler', service: 'lambda' }, { id: 'schedule', service: 'scheduler' }], edges: [] };
  const detail = explainEdge({ source: 'api-handler', target: 'schedule', label: 'Create schedule' }, architecture, catalog);
  assert.match(detail.whatMoves, /calls the Scheduler API/i);
  assert.match(detail.setup, /create\/update\/delete/i);
});

test('explains Scheduler invoking a dedicated reminder Lambda', () => {
  const architecture = { nodes: [{ id: 'schedule', service: 'scheduler' }, { id: 'reminder-worker', service: 'lambda' }], edges: [] };
  const detail = explainEdge({ source: 'schedule', target: 'reminder-worker', label: 'Invoke at due time' }, architecture, catalog);
  assert.match(detail.why, /Scheduler handles the clock/i);
  assert.match(detail.setup, /execution role/i);
});

test('explains Cognito token validation instead of implying a push integration', () => {
  const architecture = { nodes: [{ id: 'auth', service: 'cognito' }, { id: 'api', service: 'apigateway' }], edges: [] };
  const detail = explainEdge({ source: 'auth', target: 'api', label: 'Identity token' }, architecture, catalog);
  assert.match(detail.whatMoves, /client presents the token/i);
  assert.match(detail.why, /not a server push/i);
});

test('distinguishes SES email from SNS fan-out', () => {
  const architecture = { nodes: [{ id: 'sender', service: 'lambda' }, { id: 'email', service: 'ses' }, { id: 'topic', service: 'sns' }], edges: [] };
  const email = explainEdge({ source: 'sender', target: 'email' }, architecture, catalog);
  const fanout = explainEdge({ source: 'sender', target: 'topic' }, architecture, catalog);
  assert.match(email.why, /SES handles email delivery/i);
  assert.match(fanout.why, /fans one published message out/i);
  assert.match(fanout.setup, /email-only transactional messages/i);
});

test('provides a useful explanation for an unmapped edge', () => {
  const architecture = { nodes: [{ id: 'api', service: 'apigateway' }, { id: 'data', service: 'dynamodb' }], edges: [] };
  const detail = explainEdge({ source: 'api', target: 'data', label: 'Custom integration' }, architecture, catalog);
  assert.match(detail.whatMoves, /exact payload should be defined/i);
  assert.match(detail.setup, /payload schema/i);
});

test('explains when a service can be simplified or postponed', () => {
  const architecture = { nodes: [{ id: 'bedrock-node', service: 'bedrock' }], edges: [] };
  const reducedCatalog = { ...catalog, bedrock: { name: 'Amazon Bedrock', short: 'AI', description: 'AI models.', why: 'AI.', beginner: 'AI.' } };
  const detail = explainNode(architecture.nodes[0], architecture, reducedCatalog);
  assert.match(detail.simplification, /Remove Bedrock entirely if generative AI is not a core feature/i);
});


test('infers role-specific labels from descriptive Lambda details', () => {
  assert.equal(nodeLabel({ id: 'lambda-2', service: 'lambda', detail: 'A function that sends due-date reminders after Scheduler invokes it.' }, catalog), 'Reminder worker Lambda');
  assert.equal(nodeLabel({ id: 'lambda-3', service: 'lambda', detail: 'Handles incoming API requests and task CRUD operations.' }, catalog), 'Application API Lambda');
});

test('prefers model-provided connection explanations over generic guidance', () => {
  const architecture = { nodes: [{ id: 'api', service: 'apigateway' }, { id: 'worker', service: 'lambda' }], edges: [] };
  const detail = explainEdge({
    source: 'api', target: 'worker', label: 'Invoke worker',
    whatMoves: 'The event contains an uploaded document key.',
    why: 'This worker extracts text from uploaded documents.',
    setup: 'Validate file ownership before reading the object.'
  }, architecture, catalog);
  assert.equal(detail.whatMoves, 'The event contains an uploaded document key.');
  assert.equal(detail.why, 'This worker extracts text from uploaded documents.');
  assert.equal(detail.setup, 'Validate file ownership before reading the object.');
});
