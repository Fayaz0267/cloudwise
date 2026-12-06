import test from 'node:test';
import assert from 'node:assert/strict';
import { preflightIdea, sanitizeModelGraph, validateArchitecture } from '../src/architecture-rules.mjs';

const node = (id, service, detail = `${service} component`) => ({ id, service, detail });
const edge = (source, target, label = '') => ({ source, target, label });

test('preflight rejects a long random string instead of treating it as an app idea', () => {
  const result = preflightIdea('A tasgrergsdfsrfer');
  assert.equal(result.valid, false);
  assert.match(result.message, /could not identify an app idea/i);
});

test('preflight accepts a clear beginner app idea', () => {
  const result = preflightIdea('A task tracker where students create tasks and receive deadline reminders.');
  assert.equal(result.valid, true);
});

test('preflight accepts a concise but recognizable product concept', () => {
  const result = preflightIdea('Portfolio website for local photographers');
  assert.equal(result.valid, true);
});

test('valid serverless CRUD architecture passes the MVP checks', () => {
  const plan = {
    nodes: [
      node('web', 'cloudfront'),
      node('web-assets', 's3', 'S3 stores the static frontend assets.'),
      node('api', 'apigateway'),
      node('handler', 'lambda'),
      node('records', 'dynamodb'),
      node('identity', 'cognito')
    ],
    edges: [
      edge('web', 'web-assets'),
      edge('web', 'api', 'API route'),
      edge('api', 'handler'),
      edge('handler', 'records')
    ]
  };
  const result = validateArchitecture(plan);
  assert.equal(result.status, 'passed');
  assert.equal(result.errorCount, 0);
  assert.equal(result.warningCount, 0);
});

test('valid reminder architecture shows schedule creation, target and notification flow', () => {
  const plan = {
    nodes: [
      node('api', 'apigateway'),
      node('api-handler', 'lambda', 'Handles task create/update requests.'),
      node('due-schedule', 'scheduler'),
      node('reminder-worker', 'lambda', 'Dedicated reminder worker invoked at due time.'),
      node('notifications', 'sns')
    ],
    edges: [
      edge('api', 'api-handler'),
      edge('api-handler', 'due-schedule', 'Create or update schedule'),
      edge('due-schedule', 'reminder-worker', 'Invoke at due time'),
      edge('reminder-worker', 'notifications', 'Publish reminder')
    ]
  };
  const result = validateArchitecture(plan);
  assert.equal(result.status, 'passed');
  assert.equal(result.warningCount, 0);
});

test('scheduler without a Lambda target is flagged', () => {
  const result = validateArchitecture({
    nodes: [node('scheduler', 'scheduler'), node('queue', 'sqs')],
    edges: [edge('scheduler', 'queue')]
  });
  assert.equal(result.status, 'review');
  assert.ok(result.warnings.some(item => item.code === 'SCHEDULER_TARGET_MISSING'));
});

test('SQS without a producer and consumer is flagged', () => {
  const result = validateArchitecture({
    nodes: [node('api', 'apigateway'), node('handler', 'lambda'), node('queue', 'sqs')],
    edges: [edge('api', 'handler')]
  });
  assert.ok(result.warnings.some(item => item.code === 'SQS_PRODUCER_MISSING'));
  assert.ok(result.warnings.some(item => item.code === 'SQS_CONSUMER_MISSING'));
});

test('RDS architecture includes a networking complexity warning', () => {
  const result = validateArchitecture({
    nodes: [node('api', 'apigateway'), node('handler', 'lambda'), node('db', 'rds')],
    edges: [edge('api', 'handler'), edge('handler', 'db')]
  });
  assert.ok(result.warnings.some(item => item.code === 'RDS_NETWORKING_COMPLEXITY'));
});

test('Bedrock cannot be exposed directly from the frontend', () => {
  const result = validateArchitecture({
    nodes: [node('web', 'cloudfront'), node('ai', 'bedrock'), node('backend', 'lambda')],
    edges: [edge('web', 'ai'), edge('backend', 'ai')]
  });
  assert.equal(result.status, 'invalid');
  assert.ok(result.errors.some(item => item.code === 'BROWSER_TO_BEDROCK'));
});


test('SES without a backend email sender is flagged', () => {
  const result = validateArchitecture({
    nodes: [node('api', 'apigateway'), node('handler', 'lambda'), node('email', 'ses')],
    edges: [edge('api', 'handler')]
  });
  assert.ok(result.warnings.some(item => item.code === 'SES_SENDER_MISSING'));
});

test('dangling connections and duplicate node IDs are errors', () => {
  const result = validateArchitecture({
    nodes: [node('handler', 'lambda'), node('handler', 'dynamodb')],
    edges: [edge('handler', 'missing-node')]
  });
  assert.ok(result.errors.some(item => item.code === 'DUPLICATE_NODE_ID'));
  assert.ok(result.errors.some(item => item.code === 'DANGLING_EDGE'));
});

test('sanitizer removes unsupported services and invalid connections', () => {
  const result = sanitizeModelGraph({
    nodes: [
      node('api', 'apigateway'),
      node('unsupported', 'made-up-service'),
      node('handler', 'lambda')
    ],
    edges: [
      edge('api', 'handler'),
      edge('api', 'not-present'),
      edge('handler', 'handler')
    ]
  });
  assert.deepEqual(result.nodes.map(item => item.service), ['apigateway', 'lambda']);
  assert.equal(result.edges.length, 1);
  assert.equal(result.edges[0].source, 'api');
  assert.equal(result.edges[0].target, 'handler');
});

test('sanitizer preserves bounded service and connection explanation metadata', () => {
  const result = sanitizeModelGraph({
    nodes: [
      { id: 'api', service: 'apigateway', name: 'Task API', role: 'Task request entry', why: 'Receives task actions.', notes: 'Apply an authorizer.' },
      { id: 'handler', service: 'lambda', name: 'Task handler', simplerAlternative: 'Keep one function for the prototype.' }
    ],
    edges: [{
      source: 'api', target: 'handler', label: 'Invoke task handler',
      whatMoves: 'An HTTP request event.', why: 'The handler runs business rules.', setup: 'Grant invoke permission.'
    }]
  });
  assert.equal(result.nodes[0].name, 'Task API');
  assert.equal(result.nodes[0].role, 'Task request entry');
  assert.equal(result.nodes[0].notes, 'Apply an authorizer.');
  assert.equal(result.nodes[1].simplerAlternative, 'Keep one function for the prototype.');
  assert.equal(result.edges[0].whatMoves, 'An HTTP request event.');
  assert.equal(result.edges[0].setup, 'Grant invoke permission.');
});

test('expanded catalogue accepts Step Functions, ECS/Fargate, ECR, ElastiCache and OpenSearch', () => {
  const plan = {
    nodes: [
      node('api', 'apigateway'),
      node('handler', 'lambda'),
      node('workflow', 'stepfunctions'),
      node('container', 'ecs'),
      node('image', 'ecr'),
      node('cache', 'elasticache'),
      node('search', 'opensearch')
    ],
    edges: [
      edge('api', 'handler'), edge('handler', 'workflow'), edge('workflow', 'container'),
      edge('image', 'container'), edge('handler', 'cache'), edge('handler', 'search')
    ]
  };
  const sanitized = sanitizeModelGraph(plan, { maxNodes: 15 });
  assert.equal(sanitized.nodes.length, 7);
  assert.deepEqual(new Set(sanitized.nodes.map(item => item.service)), new Set(['apigateway', 'lambda', 'stepfunctions', 'ecs', 'ecr', 'elasticache', 'opensearch']));
});

test('Step Functions without an entry and task target is flagged', () => {
  const result = validateArchitecture({ nodes: [node('workflow', 'stepfunctions')], edges: [] });
  assert.ok(result.warnings.some(item => item.code === 'STEP_FUNCTIONS_FLOW_INCOMPLETE'));
});

test('ECS architecture warns about networking and reports optional image source', () => {
  const result = validateArchitecture({
    nodes: [node('api', 'apigateway'), node('service', 'ecs')],
    edges: [edge('api', 'service')]
  });
  assert.ok(result.warnings.some(item => item.code === 'ECS_NETWORKING_REVIEW'));
  assert.ok(result.infos.some(item => item.code === 'ECS_IMAGE_SOURCE_REVIEW'));
  assert.equal(result.errors.length, 0);
});

test('ElastiCache and OpenSearch require backend client connections', () => {
  const result = validateArchitecture({
    nodes: [node('cache', 'elasticache'), node('search', 'opensearch')],
    edges: []
  });
  assert.ok(result.warnings.some(item => item.code === 'ELASTICACHE_CLIENT_MISSING'));
  assert.ok(result.warnings.some(item => item.code === 'OPENSEARCH_CLIENT_MISSING'));
});

test('expanded service allow-list accepts AppSync, Kinesis, MediaConvert, Textract and Transcribe', () => {
  const graph = sanitizeModelGraph({
    nodes: [
      node('api', 'appsync'), node('stream', 'kinesis'), node('convert', 'mediaconvert'),
      node('ocr', 'textract'), node('speech', 'transcribe')
    ], edges: []
  }, { maxNodes: 15 });
  assert.deepEqual(graph.nodes.map(item => item.service), ['appsync', 'kinesis', 'mediaconvert', 'textract', 'transcribe']);
});

test('AppSync requires a GraphQL data source', () => {
  const result = validateArchitecture({ nodes: [node('graphql', 'appsync')], edges: [] });
  assert.ok(result.warnings.some(item => item.code === 'APPSYNC_DATA_SOURCE_MISSING'));
});

test('Kinesis requires both a producer and a consumer', () => {
  const result = validateArchitecture({
    nodes: [node('producer', 'lambda'), node('stream', 'kinesis')],
    edges: [edge('producer', 'stream')]
  });
  assert.ok(!result.warnings.some(item => item.code === 'KINESIS_PRODUCER_MISSING'));
  assert.ok(result.warnings.some(item => item.code === 'KINESIS_CONSUMER_MISSING'));
});

test('Textract requires backend invocation and a document source', () => {
  const result = validateArchitecture({
    nodes: [node('handler', 'lambda'), node('documents', 's3'), node('textract', 'textract')],
    edges: [edge('handler', 'textract'), edge('documents', 'textract')]
  });
  assert.ok(!result.warnings.some(item => item.code === 'TEXTRACT_BACKEND_MISSING'));
  assert.ok(!result.warnings.some(item => item.code === 'TEXTRACT_DOCUMENT_SOURCE_MISSING'));
});

test('MediaConvert warns when input or output storage flow is missing', () => {
  const result = validateArchitecture({
    nodes: [node('handler', 'lambda'), node('source', 's3'), node('convert', 'mediaconvert')],
    edges: [edge('handler', 'convert'), edge('source', 'convert')]
  });
  assert.ok(result.warnings.some(item => item.code === 'MEDIACONVERT_BUCKET_FLOW_INCOMPLETE'));
});

test('Transcribe requires job starter, audio input and transcript output', () => {
  const result = validateArchitecture({
    nodes: [node('handler', 'lambda'), node('audio', 's3'), node('transcribe', 'transcribe')],
    edges: [edge('handler', 'transcribe'), edge('audio', 'transcribe')]
  });
  assert.ok(result.warnings.some(item => item.code === 'TRANSCRIBE_OUTPUT_MISSING'));
});


test('MediaConvert EventBridge status handling is recognized while job settings remain a review item', () => {
  const result = validateArchitecture({
    nodes: [
      node('source', 's3'), node('starter', 'lambda'), node('convert', 'mediaconvert'),
      node('output', 's3'), node('events', 'eventbridge'), node('status', 'lambda', 'MediaConvert job status handler')
    ],
    edges: [
      edge('source', 'convert'), edge('starter', 'convert'), edge('convert', 'output'),
      edge('convert', 'events'), edge('events', 'status')
    ]
  });
  assert.ok(!result.warnings.some(item => item.code === 'EVENT_BUS_PUBLISHER_MISSING'));
  assert.ok(!result.warnings.some(item => item.code === 'EVENT_BUS_TARGET_MISSING'));
  assert.ok(!result.warnings.some(item => item.code === 'MEDIACONVERT_COMPLETION_ROUTE_MISSING'));
  assert.ok(result.warnings.some(item => item.code === 'MEDIACONVERT_JOB_CONFIGURATION_REVIEW'));
});
