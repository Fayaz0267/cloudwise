import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFeatureCoverage } from '../src/feature-coverage.mjs';

const node = (id, service, detail = `${service} component`) => ({ id, service, detail });
const edge = (source, target, label = '') => ({ source, target, label });

const campusIdea = 'A campus event application where students can browse upcoming events, register for events, and receive reminders before an event starts.';

test('campus events architecture can pass structural checks but still expose missing reminders', () => {
  const result = analyzeFeatureCoverage(campusIdea, {
    nodes: [
      node('web', 'cloudfront'), node('assets', 's3', 'Static frontend assets'),
      node('api', 'apigateway'), node('api-handler', 'lambda'),
      node('events', 'dynamodb'), node('identity', 'cognito')
    ],
    edges: [edge('web', 'assets'), edge('web', 'api'), edge('api', 'api-handler'), edge('api-handler', 'events'), edge('identity', 'api')]
  });
  assert.equal(result.status, 'review');
  assert.ok(result.items.some(item => item.id === 'persistent-data' && item.status === 'covered'));
  assert.ok(result.items.some(item => item.id === 'scheduled-reminders' && item.status === 'gap'));
  assert.ok(result.items.some(item => item.id === 'participant-identity' && item.status === 'covered'));
});


test('event registration asks for an identity decision when neither sign-in nor guest contact is specified', () => {
  const result = analyzeFeatureCoverage(campusIdea, {
    nodes: [node('api', 'apigateway'), node('handler', 'lambda'), node('events', 'dynamodb'), node('identity', 'cognito')],
    edges: [edge('api', 'handler'), edge('handler', 'events')]
  });
  assert.ok(result.items.some(item => item.id === 'participant-identity' && item.status === 'manual-review'));
});

test('complete email reminder workflow is covered when the API creates schedules and worker sends through SES', () => {
  const idea = 'A task app where users sign in, save tasks, and receive email reminders before deadlines.';
  const result = analyzeFeatureCoverage(idea, {
    nodes: [
      node('api', 'apigateway'), node('api-handler', 'lambda'), node('tasks', 'dynamodb'),
      node('identity', 'cognito'), node('scheduler', 'scheduler'),
      node('reminder-worker', 'lambda', 'Dedicated reminder worker'), node('email', 'ses')
    ],
    edges: [
      edge('api', 'api-handler'), edge('identity', 'api'), edge('api-handler', 'tasks'), edge('api-handler', 'scheduler'),
      edge('scheduler', 'reminder-worker'), edge('reminder-worker', 'email')
    ]
  });
  assert.equal(result.status, 'passed');
  assert.equal(result.gapCount, 0);
  assert.equal(result.manualReviewCount, 0);
  assert.ok(result.items.every(item => item.status === 'covered'));
});

test('email reminders are not treated as covered by SNS alone', () => {
  const result = analyzeFeatureCoverage('An app that sends email reminders for appointments.', {
    nodes: [node('api-handler', 'lambda'), node('scheduler', 'scheduler'), node('reminder-worker', 'lambda', 'reminder worker'), node('notifications', 'sns')],
    edges: [edge('api-handler', 'scheduler'), edge('scheduler', 'reminder-worker'), edge('reminder-worker', 'notifications')]
  });
  const reminders = result.items.find(item => item.id === 'scheduled-reminders');
  assert.equal(reminders.status, 'gap');
  assert.match(reminders.recommendation, /Amazon SES for email/i);
});

test('explicit sign-in requirement is flagged when Cognito is missing', () => {
  const result = analyzeFeatureCoverage('A student portal where students sign in and manage their saved assignments.', {
    nodes: [node('api', 'apigateway'), node('handler', 'lambda'), node('assignments', 'dynamodb')],
    edges: [edge('api', 'handler'), edge('handler', 'assignments')]
  });
  assert.ok(result.items.some(item => item.id === 'authentication' && item.status === 'gap'));
});

test('file uploads require a dedicated S3 upload path from backend Lambda', () => {
  const result = analyzeFeatureCoverage('A photo app where members upload images and browse their gallery.', {
    nodes: [node('api', 'apigateway'), node('handler', 'lambda'), node('assets', 's3', 'Static frontend assets')],
    edges: [edge('api', 'handler'), edge('web', 'assets')]
  });
  assert.ok(result.items.some(item => item.id === 'file-uploads' && item.status === 'gap'));
});

test('payment capability is surfaced for manual review rather than silently ignored', () => {
  const result = analyzeFeatureCoverage('An online store where customers browse products and pay online.', { nodes: [], edges: [] });
  assert.ok(result.items.some(item => item.id === 'payments' && item.status === 'manual-review'));
});

test('simple brochure websites report that no explicit feature checks were inferred', () => {
  const result = analyzeFeatureCoverage('A portfolio website for local photographers.', { nodes: [], edges: [] });
  assert.equal(result.status, 'not-assessed');
  assert.equal(result.requiredCount, 0);
});

test('multi-step approval workflows are checked for Step Functions orchestration', () => {
  const idea = 'An expense app with a multi-step approval workflow where managers approve reimbursement requests.';
  const missing = analyzeFeatureCoverage(idea, { nodes: [node('api', 'apigateway'), node('handler', 'lambda')], edges: [edge('api', 'handler')] });
  assert.ok(missing.items.some(item => item.id === 'workflow-orchestration' && item.status === 'manual-review'));

  const complete = analyzeFeatureCoverage(idea, {
    nodes: [node('api', 'apigateway'), node('handler', 'lambda'), node('workflow', 'stepfunctions'), node('approval', 'lambda')],
    edges: [edge('api', 'handler'), edge('handler', 'workflow'), edge('workflow', 'approval')]
  });
  assert.ok(complete.items.some(item => item.id === 'workflow-orchestration' && item.status === 'covered'));
});

test('explicit container requirements are surfaced when ECS/Fargate is missing', () => {
  const result = analyzeFeatureCoverage('A Docker-based image processing service that runs long-running container workers.', { nodes: [], edges: [] });
  assert.ok(result.items.some(item => item.id === 'container-workload' && item.status === 'manual-review'));
});

test('explicit cache and advanced search needs are separately checked', () => {
  const idea = 'A product catalogue with full-text search and caching for hot product data.';
  const result = analyzeFeatureCoverage(idea, { nodes: [node('api', 'apigateway'), node('handler', 'lambda')], edges: [edge('api', 'handler')] });
  assert.ok(result.items.some(item => item.id === 'caching' && item.status === 'manual-review'));
  assert.ok(result.items.some(item => item.id === 'advanced-search' && item.status === 'manual-review'));
});

test('verified explicit requirement interpretation supplements exact prompt keywords', async () => {
  const { normalizeRequirementAnalysis } = await import('../src/requirement-analysis.mjs');
  const idea = 'A team workspace where shared boards update instantly for everyone.';
  const requirements = normalizeRequirementAnalysis({ capabilities: [{
    id: 'live-board-updates', label: 'Real-time board updates', description: 'Board changes appear for connected users immediately.',
    priority: 'must-have', evidence: 'shared boards update instantly'
  }] }, idea);
  const result = analyzeFeatureCoverage(idea, {
    nodes: [node('graphql', 'appsync'), node('data', 'dynamodb')],
    edges: [edge('graphql', 'data')]
  }, requirements);
  assert.ok(result.items.some(item => item.id === 'realtime' && item.status === 'covered'));
});

test('streaming requirements require Kinesis producer and consumer paths', () => {
  const idea = 'A telemetry platform that ingests device telemetry as a continuous event stream and processes it in near real time.';
  const incomplete = analyzeFeatureCoverage(idea, { nodes: [node('stream', 'kinesis'), node('producer', 'lambda')], edges: [edge('producer', 'stream')] });
  assert.ok(incomplete.items.some(item => item.id === 'event-streaming' && item.status === 'gap'));
  const complete = analyzeFeatureCoverage(idea, {
    nodes: [node('producer', 'lambda'), node('stream', 'kinesis'), node('consumer', 'lambda')],
    edges: [edge('producer', 'stream'), edge('stream', 'consumer')]
  });
  assert.ok(complete.items.some(item => item.id === 'event-streaming' && item.status === 'covered'));
});

test('document extraction needs S3 input and a backend Textract request', () => {
  const idea = 'An app that lets users upload scanned invoices and extract text and form fields.';
  const result = analyzeFeatureCoverage(idea, {
    nodes: [node('uploads', 's3'), node('handler', 'lambda'), node('textract', 'textract')],
    edges: [edge('uploads', 'textract'), edge('handler', 'textract')]
  });
  assert.ok(result.items.some(item => item.id === 'document-extraction' && item.status === 'covered'));
});

test('speech transcription needs audio input, job invocation and output storage', () => {
  const idea = 'A meeting app that transcribes uploaded audio into searchable text.';
  const incomplete = analyzeFeatureCoverage(idea, {
    nodes: [node('audio', 's3'), node('handler', 'lambda'), node('transcribe', 'transcribe')],
    edges: [edge('audio', 'transcribe'), edge('handler', 'transcribe')]
  });
  assert.ok(incomplete.items.some(item => item.id === 'speech-to-text' && item.status === 'gap'));
});

test('video transcoding needs a job starter, S3 input and S3 output', () => {
  const idea = 'A video learning app that transcodes uploaded videos into adaptive-bitrate renditions.';
  const complete = analyzeFeatureCoverage(idea, {
    nodes: [node('input', 's3'), node('handler', 'lambda'), node('convert', 'mediaconvert'), node('output', 's3')],
    edges: [edge('input', 'convert'), edge('handler', 'convert'), edge('convert', 'output')]
  });
  assert.ok(complete.items.some(item => item.id === 'video-transcoding' && item.status === 'covered'));
});


test('recognizes automatically generated transcripts and device-dependent video resolutions', () => {
  const idea = 'Build a video learning platform where students upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions depending on their device.';
  const result = analyzeFeatureCoverage(idea, {
    nodes: [node('cdn', 'cloudfront'), node('frontend', 's3'), node('upload-handler', 'lambda'), node('video-storage', 's3')],
    edges: [edge('cdn', 'frontend'), edge('upload-handler', 'video-storage')]
  });
  assert.ok(result.items.some(item => item.id === 'speech-to-text' && item.status === 'gap'));
  assert.ok(result.items.some(item => item.id === 'video-transcoding' && item.status === 'gap'));
  assert.ok(result.items.some(item => item.id === 'file-uploads' && item.status === 'covered'));
});

test('transcription and multi-resolution requirements pass only with their dedicated service paths', () => {
  const idea = 'Build a video learning platform where students upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions depending on their device.';
  const result = analyzeFeatureCoverage(idea, {
    nodes: [
      node('cdn', 'cloudfront'), node('frontend', 's3'), node('upload-handler', 'lambda'),
      node('video-storage', 's3'), node('transcribe', 'transcribe'), node('transcript-output', 's3'),
      node('mediaconvert', 'mediaconvert'), node('video-renditions', 's3')
    ],
    edges: [
      edge('cdn', 'frontend'), edge('upload-handler', 'video-storage'),
      edge('video-storage', 'transcribe'), edge('upload-handler', 'transcribe'), edge('transcribe', 'transcript-output'),
      edge('upload-handler', 'mediaconvert'), edge('video-storage', 'mediaconvert'), edge('mediaconvert', 'video-renditions'), edge('cdn', 'video-renditions')
    ]
  });
  assert.equal(result.items.find(item => item.id === 'speech-to-text')?.status, 'covered');
  assert.equal(result.items.find(item => item.id === 'video-transcoding')?.status, 'covered');
});

test('retains an inferred must-have transcript capability in feature coverage when saved idea text is abbreviated', () => {
  const idea = 'A video learning platform where students upload videos and watch them in different resolutions.';
  const requirements = {
    capabilities: [
      { id: 'generate-transcripts', label: 'Transcript Generation', description: 'Automatically generate transcripts for uploaded educational videos.', priority: 'must-have', source: 'inferred' },
      { id: 'video-playback', label: 'Video playback', description: 'Watch videos in different resolutions depending on device.', priority: 'must-have', source: 'inferred' }
    ]
  };
  const result = analyzeFeatureCoverage(idea, {
    nodes: [node('api', 'apigateway'), node('upload-handler', 'lambda'), node('uploads', 's3', 'Stores uploaded videos.'), node('convert', 'mediaconvert'), node('renditions', 's3', 'Stores video renditions.')],
    edges: [edge('api', 'upload-handler'), edge('upload-handler', 'uploads'), edge('upload-handler', 'convert'), edge('uploads', 'convert'), edge('convert', 'renditions')]
  }, requirements);
  assert.equal(result.requiredCount, 3);
  assert.equal(result.items.find(item => item.id === 'speech-to-text')?.status, 'gap');
  assert.match(result.items.find(item => item.id === 'speech-to-text')?.title || '', /inferred must-have/i);
  assert.match(result.items.find(item => item.id === 'speech-to-text')?.message || '', /confirm this inferred requirement/i);
  assert.equal(result.items.find(item => item.id === 'video-transcoding')?.status, 'covered');
});
