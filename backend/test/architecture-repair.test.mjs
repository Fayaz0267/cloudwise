import test from 'node:test';
import assert from 'node:assert/strict';
import { repairArchitecture } from '../src/architecture-repair.mjs';

const node = (id, service, detail = `${service} component`) => ({ id, service, detail });
const edge = (source, target, label = '') => ({ source, target, label });

const campusIdea = 'A campus event application where students can browse upcoming events, register for events, and receive reminders before an event starts.';
function campusPlan() {
  return {
    appName: 'Campus Event App',
    architectureStyle: 'Serverless-first',
    nodes: [
      node('frontend', 'cloudfront'), node('static-assets', 's3', 'Static frontend assets'),
      node('api', 'apigateway'), node('app-handler', 'lambda', 'Application API handler'),
      node('events', 'dynamodb'), node('identity', 'cognito')
    ],
    edges: [
      edge('frontend', 'static-assets'), edge('frontend', 'api'), edge('api', 'app-handler'),
      edge('app-handler', 'events'), edge('identity', 'api')
    ],
    assumptions: [],
    watchouts: []
  };
}

test('campus event repair adds scheduler, dedicated reminder worker and generic notification handoff', () => {
  const result = repairArchitecture(campusIdea, campusPlan());
  assert.equal(result.ok, true);
  assert.equal(result.changed, true);
  assert.ok(result.plan.nodes.some(n => n.service === 'scheduler'));
  assert.ok(result.plan.nodes.some(n => n.service === 'lambda' && /reminder-worker/.test(n.id)));
  assert.ok(result.plan.nodes.some(n => n.service === 'sns'));
  assert.equal(result.afterCoverage.items.find(item => item.id === 'scheduled-reminders')?.status, 'covered');
  assert.equal(result.afterCoverage.gapCount, 0);
  assert.ok(result.changes.some(change => change.id === 'scheduled-reminders'));
  assert.match(result.changes.find(change => change.id === 'scheduled-reminders').note, /Confirm whether the product needs push, SMS, or email/);
});

test('email reminder repair uses SES, not SNS', () => {
  const idea = 'A task management app where users save tasks and receive email reminders before deadlines.';
  const plan = {
    nodes: [node('api', 'apigateway'), node('handler', 'lambda', 'Application API handler'), node('tasks', 'dynamodb')],
    edges: [edge('api', 'handler'), edge('handler', 'tasks')]
  };
  const result = repairArchitecture(idea, plan);
  assert.ok(result.plan.nodes.some(n => n.service === 'ses'));
  assert.ok(!result.plan.nodes.some(n => n.service === 'sns'));
  assert.equal(result.afterCoverage.items.find(item => item.id === 'scheduled-reminders')?.status, 'covered');
});

test('upload repair adds a separate S3 bucket instead of reusing static frontend assets', () => {
  const idea = 'A photo sharing app where members upload images and browse their gallery.';
  const plan = {
    nodes: [node('web', 'cloudfront'), node('static-assets', 's3', 'Stores static frontend assets'), node('api', 'apigateway'), node('handler', 'lambda', 'Application API handler'), node('data', 'dynamodb')],
    edges: [edge('web', 'static-assets'), edge('web', 'api'), edge('api', 'handler'), edge('handler', 'data')]
  };
  const result = repairArchitecture(idea, plan);
  const uploadBucket = result.plan.nodes.find(n => n.service === 's3' && /upload/i.test(`${n.id} ${n.detail}`));
  assert.ok(uploadBucket);
  assert.ok(result.plan.edges.some(e => e.source === 'handler' && e.target === uploadBucket.id));
  assert.equal(result.afterCoverage.items.find(item => item.id === 'file-uploads')?.status, 'covered');
});

test('authentication repair adds Cognito and links it to the API', () => {
  const idea = 'A student portal where students sign in and manage their saved assignments.';
  const plan = { nodes: [node('api', 'apigateway'), node('handler', 'lambda', 'Application API handler'), node('data', 'dynamodb')], edges: [edge('api', 'handler'), edge('handler', 'data')] };
  const result = repairArchitecture(idea, plan);
  const identity = result.plan.nodes.find(n => n.service === 'cognito');
  assert.ok(identity);
  assert.ok(result.plan.edges.some(e => e.source === identity.id && e.target === 'api'));
  assert.equal(result.afterCoverage.items.find(item => item.id === 'authentication')?.status, 'covered');
});

test('payment requirement remains manual review and is not fabricated as a repair', () => {
  const idea = 'An online store where customers browse products and pay online.';
  const plan = { nodes: [node('api', 'apigateway'), node('handler', 'lambda', 'Application API handler'), node('products', 'dynamodb')], edges: [edge('api', 'handler'), edge('handler', 'products')] };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.afterCoverage.items.find(item => item.id === 'payments')?.status, 'manual-review');
  assert.ok(!result.plan.nodes.some(n => ['sns', 'ses', 'bedrock'].includes(n.service)));
});

test('repair is idempotent when all detected capabilities are already represented', () => {
  const idea = 'A task app where users sign in, save tasks, and receive email reminders before deadlines.';
  const plan = {
    nodes: [node('api', 'apigateway'), node('handler', 'lambda', 'Application API handler'), node('tasks', 'dynamodb'), node('identity', 'cognito'), node('scheduler', 'scheduler'), node('reminder-worker', 'lambda', 'Dedicated reminder worker'), node('email', 'ses')],
    edges: [edge('api', 'handler'), edge('handler', 'tasks'), edge('identity', 'api'), edge('handler', 'scheduler'), edge('scheduler', 'reminder-worker'), edge('reminder-worker', 'email')]
  };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.equal(result.changes.length, 0);
});

test('repair fails without partial changes when the MVP node limit would be exceeded', () => {
  const idea = 'A task app where users receive email reminders before deadlines.';
  const nodes = Array.from({ length: 12 }, (_, i) => node(`extra-${i}`, 's3', 'Unrelated object storage'));
  const plan = { nodes, edges: [] };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, false);
  assert.equal(result.changed, false);
  assert.equal(result.plan, plan);
  assert.match(result.message, /15-service MVP limit/);
});

test('repair refuses an oversized graph without truncating or modifying it', () => {
  const idea = 'A task app where users receive email reminders before deadlines.';
  const plan = { nodes: Array.from({ length: 16 }, (_, i) => node(`node-${i}`, 's3')), edges: [] };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, false);
  assert.equal(result.changed, false);
  assert.equal(result.plan, plan);
  assert.match(result.message, /exceeds the MVP limit/);
});


test('video learning platform repair adds Transcribe and MediaConvert with separate S3 outputs', () => {
  const idea = 'Build a video learning platform where students upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions depending on their device.';
  const plan = {
    requirements: {
      capabilities: [
        { id: 'upload-videos', label: 'Upload videos', description: 'Students upload educational videos.', source: 'explicit', evidence: 'upload educational videos' },
        { id: 'generate-transcripts', label: 'Generate transcripts', description: 'Automatically generate transcripts for uploaded videos.', source: 'inferred' },
        { id: 'serve-videos', label: 'Serve videos', description: 'Serve videos in different resolutions based on the device.', source: 'inferred' }
      ]
    },
    serviceRecommendations: [
      { serviceKey: 'lambda', capabilityIds: ['generate-transcripts', 'serve-videos'], rationale: 'Lambda processes the files.' }
    ],
    nodes: [
      node('cdn', 'cloudfront'), node('frontend-assets', 's3', 'Stores static frontend assets.'),
      node('video-upload-handler', 'lambda', 'Handles uploaded video objects and starts processing jobs.'),
      node('transcription-handler', 'lambda', 'Handles transcription job status.'),
      node('video-storage', 's3', 'Stores uploaded source videos.')
    ],
    edges: [edge('cdn', 'frontend-assets'), edge('video-upload-handler', 'video-storage')],
    assumptions: [],
    watchouts: []
  };

  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.afterCoverage.items.find(item => item.id === 'file-uploads')?.status, 'covered');
  assert.equal(result.afterCoverage.items.find(item => item.id === 'speech-to-text')?.status, 'covered');
  assert.equal(result.afterCoverage.items.find(item => item.id === 'video-transcoding')?.status, 'covered');
  assert.ok(result.plan.nodes.some(item => item.service === 'transcribe'));
  assert.ok(result.plan.nodes.some(item => item.service === 'mediaconvert'));
  assert.ok(result.plan.nodes.some(item => item.service === 's3' && /transcript-output/.test(item.id)));
  assert.ok(result.plan.nodes.some(item => item.service === 's3' && /video-renditions/.test(item.id)));
  assert.ok(result.plan.edges.some(item => item.source === 'video-storage' && result.plan.nodes.find(n => n.id === item.target)?.service === 'transcribe'));
  assert.ok(result.plan.edges.some(item => item.source === 'transcription-handler' && result.plan.nodes.find(n => n.id === item.target)?.service === 'transcribe'));
  assert.ok(result.plan.edges.some(item => item.source === 'video-upload-handler' && result.plan.nodes.find(n => n.id === item.target)?.service === 'mediaconvert'));
  assert.ok(result.plan.edges.some(item => result.plan.nodes.find(n => n.id === item.source)?.service === 'mediaconvert' && result.plan.nodes.find(n => n.id === item.target)?.service === 's3' && /video-renditions/.test(item.target)));
  assert.equal(result.plan.requirements.capabilities.find(item => item.id === 'generate-transcripts')?.source, 'explicit');
  assert.equal(result.plan.requirements.capabilities.find(item => item.id === 'serve-videos')?.source, 'explicit');
  assert.ok(result.plan.serviceRecommendations.some(item => item.serviceKey === 'transcribe' && item.capabilityIds.includes('generate-transcripts')));
  assert.ok(result.plan.serviceRecommendations.some(item => item.serviceKey === 'mediaconvert' && item.capabilityIds.includes('serve-videos')));
  assert.ok(!result.plan.serviceRecommendations.find(item => item.serviceKey === 'lambda')?.capabilityIds.some(id => ['generate-transcripts', 'serve-videos'].includes(id)));
});

test('repair preserves previously verified explicit transcript evidence when the prompt text is abbreviated', () => {
  const plan = {
    originalIdea: 'A video learning platform for students.',
    requirements: {
      purpose: 'A platform to upload videos, generate transcripts, and serve adaptive video renditions.',
      capabilities: [
        { id: 'upload-videos', label: 'Upload videos', description: 'Students upload educational videos.', priority: 'must-have', source: 'explicit', evidence: 'upload educational videos' },
        { id: 'generate-transcripts', label: 'Generate transcripts', description: 'Automatically generate transcripts for uploaded videos.', priority: 'must-have', source: 'explicit', evidence: 'receive automatically generated transcripts' },
        { id: 'serve-videos', label: 'Serve videos in multiple resolutions', description: 'Watch videos in different resolutions depending on device.', priority: 'must-have', source: 'explicit', evidence: 'watch videos in different resolutions' }
      ]
    },
    nodes: [
      node('cdn', 'cloudfront'),
      node('frontend-assets', 's3', 'Static frontend assets'),
      node('video-upload-handler', 'lambda', 'Handles uploaded videos and starts processing jobs.'),
      node('transcription-handler', 'lambda', 'Starts and tracks transcription jobs.'),
      node('video-storage', 's3', 'Stores uploaded source videos.'),
      node('media-convert', 'mediaconvert', 'Creates adaptive video renditions.'),
      node('video-renditions', 's3', 'Stores video renditions and HLS output.')
    ],
    edges: [
      edge('cdn', 'frontend-assets'),
      edge('video-upload-handler', 'video-storage'),
      edge('video-upload-handler', 'media-convert'),
      edge('video-storage', 'media-convert'),
      edge('media-convert', 'video-renditions')
    ],
    assumptions: [],
    watchouts: []
  };

  const result = repairArchitecture('A video learning platform for students.', plan);
  assert.equal(result.ok, true);
  assert.ok(result.beforeCoverage.items.some(item => item.id === 'speech-to-text' && item.status === 'gap'));
  assert.ok(result.plan.nodes.some(item => item.service === 'transcribe'));
  assert.ok(result.plan.nodes.some(item => item.service === 's3' && /transcript-output/.test(item.id)));
  assert.equal(result.afterCoverage.items.find(item => item.id === 'speech-to-text')?.status, 'covered');
  assert.equal(result.afterCoverage.requiredCount, 3);
  assert.equal(result.afterCoverage.gapCount, 0);
  assert.ok(result.plan.requirements.capabilities.some(item => item.id === 'generate-transcripts' && item.source === 'explicit'));
});


test('repair uses the current detailed video-platform idea when the saved plan has a stale short title', () => {
  const idea = 'Build a video learning platform where students upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions depending on their device.';
  const plan = {
    originalIdea: 'A video learning platform for students.',
    requirements: {
      capabilities: [
        { id: 'upload-videos', label: 'Upload videos', description: 'Students upload educational videos.', priority: 'must-have', source: 'explicit', evidence: 'upload educational videos' },
        { id: 'generate-transcripts', label: 'Transcript generation', description: 'Automatically generate transcripts for uploaded videos.', priority: 'must-have', source: 'inferred' },
        { id: 'serve-videos', label: 'Video playback', description: 'Watch videos in different resolutions depending on device.', priority: 'must-have', source: 'explicit', evidence: 'watch videos in different resolutions' }
      ]
    },
    nodes: [
      node('cdn', 'cloudfront'),
      node('frontend-assets', 's3', 'Stores static frontend assets.'),
      node('api', 'apigateway'),
      node('video-upload-handler', 'lambda', 'Handles video uploads and starts processing jobs.'),
      node('transcription-handler', 'lambda', 'Starts and tracks transcription jobs.'),
      node('video-transcode-handler', 'lambda', 'Creates and monitors video transcoding jobs.'),
      node('video-storage', 's3', 'Stores uploaded source videos.'),
      node('transcribe', 'transcribe', 'Amazon Transcribe converts uploaded video speech into transcript text.'),
      node('media-convert', 'mediaconvert', 'Creates adaptive video renditions.'),
      node('video-renditions', 's3', 'Stores HLS video renditions and manifests.')
    ],
    edges: [
      edge('cdn', 'frontend-assets'),
      edge('api', 'video-upload-handler'),
      edge('video-upload-handler', 'video-storage'),
      edge('video-upload-handler', 'media-convert'),
      edge('video-storage', 'media-convert'),
      edge('media-convert', 'video-renditions')
    ],
    assumptions: [],
    watchouts: []
  };

  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.plan.originalIdea, idea);
  assert.equal(result.afterCoverage.requiredCount, 3);
  assert.equal(result.afterCoverage.coveredCount, 3);
  assert.equal(result.afterCoverage.gapCount, 0);
  assert.equal(result.afterCoverage.items.find(item => item.id === 'speech-to-text')?.status, 'covered');
  assert.ok(result.plan.edges.some(item => item.source === 'video-storage' && item.target === 'transcribe'));
  assert.ok(result.plan.edges.some(item => item.source === 'transcription-handler' && item.target === 'transcribe'));
  assert.ok(result.plan.edges.some(item => item.source === 'transcribe' && item.target === 'transcript-output'));
  assert.ok(result.plan.edges.some(item => item.source === 'media-convert' && item.target === 'media-job-events'));
  assert.ok(result.plan.edges.some(item => item.source === 'media-job-events' && item.target === 'media-job-status-handler'));
  assert.ok(result.changes.some(item => item.id === 'speech-to-text'));
  assert.ok(result.changes.some(item => item.id === 'mediaconvert-job-events'));
  assert.ok(result.plan.validation.warnings.some(item => item.code === 'MEDIACONVERT_JOB_CONFIGURATION_REVIEW'));
  assert.ok(!result.plan.validation.warnings.some(item => ['TRANSCRIBE_AUDIO_SOURCE_MISSING', 'TRANSCRIBE_OUTPUT_MISSING', 'MEDIA_CONVERT_COMPLETION_ROUTE_MISSING'].includes(item.code)));
});

test('repair does not complete an unrequested Transcribe service without a must-have capability', () => {
  const idea = 'A video learning platform for students.';
  const plan = {
    originalIdea: idea,
    nodes: [
      node('upload-handler', 'lambda', 'Handles uploaded video files.'),
      node('video-storage', 's3', 'Stores uploaded source videos.'),
      node('transcribe', 'transcribe', 'Amazon Transcribe speech-to-text service.')
    ],
    edges: [edge('upload-handler', 'video-storage')]
  };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.deepEqual(result.plan.edges, plan.edges);
  assert.ok(!result.plan.nodes.some(item => item.id === 'transcript-output'));
});

test('should-have and nice-to-have ledger gaps do not add Cognito, SES, Bedrock or a database', () => {
  const idea = 'Build a simple personal notes app.';
  const plan = {
    originalIdea: idea,
    requirements: {
      purpose: idea,
      capabilities: [
        { id: 'optional-auth', label: 'User authentication', description: 'Users may sign in.', priority: 'should-have', source: 'inferred', evidence: '' },
        { id: 'optional-notifications', label: 'Email notifications', description: 'Send users email notifications.', priority: 'nice-to-have', source: 'inferred', evidence: '' },
        { id: 'optional-ai', label: 'Generative AI assistant', description: 'Provide an AI writing assistant.', priority: 'should-have', source: 'inferred', evidence: '' }
      ]
    },
    nodes: [node('api', 'apigateway'), node('app-handler', 'lambda', 'Handles note requests.')],
    edges: [edge('api', 'app-handler')]
  };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  for (const service of ['cognito', 'ses', 'sns', 'bedrock', 'dynamodb']) assert.ok(!result.plan.nodes.some(item => item.service === service), service);
  assert.equal(result.unresolvedLedgerItems.length, 3);
  assert.ok(result.unresolvedLedgerItems.every(item => item.repairable === false));
});

test('legacy keyword checks cannot bypass a lower-priority ledger item', () => {
  const idea = 'Build a household spending app that may optionally categorize expenses and let users search records.';
  const plan = {
    originalIdea: idea,
    requirements: {
      purpose: idea,
      capabilities: [
        { id: 'expense-categorization', label: 'Expense Categorization', description: 'Categorize expenses.', priority: 'should-have', source: 'explicit', evidence: 'categorize expenses' },
        { id: 'record-search', label: 'Search records', description: 'Allow users to search records.', priority: 'should-have', source: 'explicit', evidence: 'search records' }
      ]
    },
    nodes: [node('api', 'apigateway'), node('app-handler', 'lambda', 'Handles spending records.')],
    edges: [edge('api', 'app-handler')]
  };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.changed, false);
  assert.ok(!result.plan.nodes.some(item => item.service === 'dynamodb')); 
});

test('repair preserves inferred must-have transcript capability when saved idea text omits that phrase', () => {
  const idea = 'A video learning platform where students upload videos and watch them in different resolutions.';
  const plan = {
    originalIdea: idea,
    requirements: {
      purpose: 'A video learning platform for students to upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions.',
      capabilities: [
        { id: 'upload-videos', label: 'Upload videos', description: 'Students can upload educational videos.', priority: 'must-have', source: 'explicit', evidence: 'upload videos' },
        { id: 'generate-transcripts', label: 'Transcript Generation', description: 'Automatically generate transcripts for uploaded educational videos.', priority: 'must-have', source: 'inferred' },
        { id: 'video-playback', label: 'Video playback', description: 'Watch videos in different resolutions depending on device.', priority: 'must-have', source: 'inferred' }
      ]
    },
    nodes: [
      node('cdn', 'cloudfront'), node('frontend-assets', 's3', 'Static frontend asset bucket.'),
      node('api', 'apigateway'), node('video-upload-handler', 'lambda', 'Handles video uploads.'),
      node('transcript-generation-handler', 'lambda', 'Starts and tracks transcription jobs.'),
      node('video-streaming-handler', 'lambda', 'Handles video playback and rendition lookup.'),
      node('video-storage', 's3', 'Stores original uploaded videos.'),
      node('media-convert', 'mediaconvert', 'Creates multiple video renditions.'),
      node('video-renditions', 's3', 'Stores transcoded video renditions.'),
      node('media-job-events', 'eventbridge'),
      node('media-job-status-handler', 'lambda', 'Handles MediaConvert job status events.')
    ],
    edges: [
      edge('cdn', 'frontend-assets'), edge('api', 'video-upload-handler'),
      edge('video-upload-handler', 'video-storage'), edge('video-upload-handler', 'media-convert'),
      edge('video-storage', 'media-convert'), edge('media-convert', 'video-renditions'),
      edge('media-convert', 'media-job-events'), edge('media-job-events', 'media-job-status-handler')
    ],
    assumptions: [], watchouts: []
  };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.ok, true);
  assert.equal(result.beforeCoverage.requiredCount, 3);
  assert.ok(result.beforeCoverage.items.some(item => item.id === 'speech-to-text' && item.status === 'gap'));
  assert.ok(result.plan.nodes.some(item => item.service === 'transcribe'));
  assert.ok(result.plan.nodes.some(item => item.service === 's3' && /transcript-output/.test(item.id)));
  assert.ok(result.plan.edges.some(item => item.source === 'video-storage' && result.plan.nodes.find(n => n.id === item.target)?.service === 'transcribe'));
  assert.ok(result.plan.edges.some(item => item.source === 'transcript-generation-handler' && result.plan.nodes.find(n => n.id === item.target)?.service === 'transcribe'));
  assert.ok(result.plan.edges.some(item => result.plan.nodes.find(n => n.id === item.source)?.service === 'transcribe' && /transcript-output/.test(item.target)));
  assert.equal(result.afterCoverage.requiredCount, 3);
  assert.equal(result.afterCoverage.coveredCount, 3);
  assert.equal(result.afterCoverage.gapCount, 0);
  assert.ok(result.changes.some(item => item.id === 'speech-to-text'));
});
