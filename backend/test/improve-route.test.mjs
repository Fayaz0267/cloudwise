import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../src/index.mjs';

const post = (path, body) => handler({
  rawPath: path,
  httpMethod: 'POST',
  body: JSON.stringify(body)
});

test('improve route rejects meaningless app ideas before invoking Bedrock', async () => {
  const result = await post('/api/improve', {
    idea: 'A task and the',
    plan: { nodes: [{ id: 'api', service: 'apigateway' }], edges: [] }
  });
  assert.equal(result.statusCode, 422);
  assert.equal(JSON.parse(result.body).code, 'INVALID_APP_IDEA');
});

test('improve route requires an existing architecture', async () => {
  const result = await post('/api/improve', {
    idea: 'A task tracker where students create tasks and set due dates.'
  });
  assert.equal(result.statusCode, 400);
  assert.match(JSON.parse(result.body).message, /plan with nodes and edges/i);
});

test('improve route rejects an empty graph without invoking Bedrock', async () => {
  const result = await post('/api/improve', {
    idea: 'A task tracker where students create tasks and set due dates.',
    plan: { nodes: [], edges: [] }
  });
  assert.equal(result.statusCode, 400);
});


test('repair route prefers the saved original idea so explicit media requirements are not lost', async () => {
  const originalIdea = 'Build a video learning platform where students upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions depending on their device.';
  const plan = {
    originalIdea,
    requirements: { capabilities: [
      { id: 'upload-videos', label: 'Upload videos', description: 'Students upload educational videos.', priority: 'must-have', source: 'explicit', evidence: 'upload educational videos' },
      { id: 'generate-transcripts', label: 'Generate transcripts', description: 'Automatically generate transcripts for uploaded videos.', priority: 'must-have', source: 'explicit', evidence: 'receive automatically generated transcripts' },
      { id: 'serve-videos', label: 'Serve videos in multiple resolutions', description: 'Watch videos in different resolutions depending on the device.', priority: 'must-have', source: 'explicit', evidence: 'watch videos in different resolutions' }
    ] },
    nodes: [
      { id: 'cdn', service: 'cloudfront' },
      { id: 'frontend-assets', service: 's3', detail: 'Static frontend assets' },
      { id: 'video-upload-handler', service: 'lambda', detail: 'Handles video uploads and starts processing jobs.' },
      { id: 'transcription-handler', service: 'lambda', detail: 'Starts and tracks transcription jobs.' },
      { id: 'video-storage', service: 's3', detail: 'Stores uploaded source videos.' },
      { id: 'media-convert', service: 'mediaconvert' },
      { id: 'video-renditions', service: 's3', detail: 'Stores video renditions.' }
    ],
    edges: [
      { source: 'cdn', target: 'frontend-assets' },
      { source: 'video-upload-handler', target: 'video-storage' },
      { source: 'video-upload-handler', target: 'media-convert' },
      { source: 'video-storage', target: 'media-convert' },
      { source: 'media-convert', target: 'video-renditions' }
    ]
  };
  const result = await post('/api/repair', { idea: 'A video learning platform for students.', plan });
  assert.equal(result.statusCode, 200);
  const payload = JSON.parse(result.body);
  assert.ok(payload.plan.nodes.some(node => node.service === 'transcribe'));
  assert.equal(payload.plan.featureCoverage.items.find(item => item.id === 'speech-to-text')?.status, 'covered');
  assert.equal(payload.plan.featureCoverage.requiredCount, 3);
});


test('repair route prefers the detailed current idea over a stale abbreviated originalIdea', async () => {
  const idea = 'Build a video learning platform where students upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions depending on their device.';
  const plan = {
    originalIdea: 'A video learning platform for students.',
    requirements: { capabilities: [
      { id: 'upload-videos', label: 'Upload videos', description: 'Students upload educational videos.', priority: 'must-have', source: 'explicit', evidence: 'upload educational videos' },
      { id: 'generate-transcripts', label: 'Transcript generation', description: 'Automatically generate transcripts for uploaded videos.', priority: 'must-have', source: 'inferred' },
      { id: 'serve-videos', label: 'Video playback', description: 'Watch videos in different resolutions depending on the device.', priority: 'must-have', source: 'explicit', evidence: 'watch videos in different resolutions' }
    ] },
    nodes: [
      { id: 'upload-handler', service: 'lambda', detail: 'Handles video uploads.' },
      { id: 'transcription-handler', service: 'lambda', detail: 'Starts transcription jobs.' },
      { id: 'video-storage', service: 's3', detail: 'Stores uploaded source videos.' },
      { id: 'transcribe', service: 'transcribe', detail: 'Amazon Transcribe speech-to-text.' },
      { id: 'media-convert', service: 'mediaconvert', detail: 'Creates adaptive video outputs.' },
      { id: 'video-renditions', service: 's3', detail: 'Stores video renditions.' }
    ],
    edges: [
      { source: 'upload-handler', target: 'video-storage' },
      { source: 'upload-handler', target: 'media-convert' },
      { source: 'video-storage', target: 'media-convert' },
      { source: 'media-convert', target: 'video-renditions' }
    ]
  };
  const result = await post('/api/repair', { idea, plan });
  assert.equal(result.statusCode, 200);
  const payload = JSON.parse(result.body);
  assert.equal(payload.plan.originalIdea, idea);
  assert.equal(payload.plan.featureCoverage.requiredCount, 3);
  assert.equal(payload.plan.featureCoverage.coveredCount, 3);
  assert.equal(payload.plan.featureCoverage.items.find(item => item.id === 'speech-to-text')?.status, 'covered');
  assert.ok(payload.plan.nodes.some(node => node.service === 'eventbridge'));
});
