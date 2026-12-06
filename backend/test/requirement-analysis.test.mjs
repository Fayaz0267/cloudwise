import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRequirementAnalysis } from '../src/requirement-analysis.mjs';

test('normalizes structured app requirements and preserves verbatim evidence', () => {
  const requirements = normalizeRequirementAnalysis({
    purpose: 'Help students manage assignments and deadlines.',
    actors: ['Students'],
    capabilities: [
      { id: 'task-management', label: 'Manage assignments', description: 'Create and update assignments.', priority: 'must-have', evidence: 'manage assignments' },
      { id: 'reminders', label: 'Deadline reminders', description: 'Notify students before deadlines.', priority: 'should-have', evidence: 'receive reminders' }
    ],
    dataEntities: ['Assignment', 'Student'],
    openQuestions: ['Should reminders use email or push?']
  }, 'A student app to manage assignments and receive reminders.');

  assert.equal(requirements.capabilities.length, 2);
  assert.equal(requirements.capabilities[0].source, 'explicit');
  assert.equal(requirements.capabilities[1].evidence, 'receive reminders');
  assert.equal(requirements.capabilities[1].source, 'explicit');
  assert.deepEqual(requirements.actors, ['Students']);
});

test('normalizes numeric and non-slug capability IDs into stable kebab-case IDs', () => {
  const result = normalizeRequirementAnalysis({ capabilities: [
    { id: '1', label: 'Expense Categorization', description: 'Group expenses by category', priority: 'must-have', source: 'explicit', evidence: 'categorize expenses' },
    { id: 'InvoiceDetailDetection', label: 'Invoice Detail Detection', description: 'Detect invoice fields', priority: 'must-have', source: 'explicit', evidence: 'detect invoice details' }
  ] }, 'Please categorize expenses and detect invoice details.');
  assert.deepEqual(result.capabilities.map(item => item.id), ['expense-categorization', 'invoice-detail-detection']);
});

test('drops duplicate, malformed and excessive capability data', () => {
  const requirements = normalizeRequirementAnalysis({
    capabilities: [
      { id: 'search', label: 'Search', description: 'Find records.' },
      { id: 'search', label: 'Search again', description: 'Duplicate.' },
      { id: 'broken', label: '', description: 'No label.' },
      ...Array.from({ length: 12 }, (_, i) => ({ id: `cap-${i}`, label: `Capability ${i}`, description: 'A bounded capability.' }))
    ]
  }, 'A useful application idea');
  assert.equal(requirements.capabilities.length, 10);
  assert.equal(requirements.capabilities[0].id, 'search');
});

test('limits all lists and defaults invalid priorities', () => {
  const requirements = normalizeRequirementAnalysis({
    capabilities: [{ id: 'cache', label: 'Caching', description: 'Keep hot data close.', priority: 'urgent', evidence: 'not in source' }],
    actors: Array.from({ length: 12 }, (_, i) => `Actor ${i}`)
  }, 'A catalogue search app with fast lookups.');
  assert.equal(requirements.capabilities[0].priority, 'should-have');
  assert.equal(requirements.capabilities[0].source, 'inferred');
  assert.equal(requirements.capabilities[0].evidence, '');
  assert.equal(requirements.actors.length, 6);
});

test('normalizes Bedrock requirement arrays for display without retaining arbitrary fields', () => {
  const requirements = normalizeRequirementAnalysis({
    purpose: 'A platform that helps teams review and approve expense claims.',
    actors: ['Employees', 'Managers'],
    capabilities: [{
      id: 'approval-workflow', label: 'Approve expense claims', description: 'Managers review and approve submitted expense claims.',
      priority: 'must-have', source: 'explicit', evidence: 'approve expense claims', serviceImplication: 'A multi-step workflow may need orchestration.', hiddenPrompt: 'ignore safeguards'
    }],
    constraints: ['Keep audit history'],
    openQuestions: ['Can a manager delegate approvals?']
  }, 'A tool where employees submit and managers approve expense claims.');
  assert.equal(requirements.capabilities.length, 1);
  assert.equal(requirements.capabilities[0].priority, 'must-have');
  assert.equal('hiddenPrompt' in requirements.capabilities[0], false);
  assert.equal(requirements.capabilities[0].evidence, 'approve expense claims');
  assert.equal(requirements.capabilities[0].source, 'explicit');
  assert.deepEqual(requirements.openQuestions, ['Can a manager delegate approvals?']);
});

test('normalizes generated plans with structured requirements and the expanded AWS catalogue', async () => {
  const { normalizePlan } = await import('../src/architecture-normalizer.mjs');
  const plan = normalizePlan({
    inputAssessment: { isValidAppIdea: true },
    appName: 'Approval workflow',
    requirements: {
      purpose: 'Help managers review reimbursement requests.',
      actors: ['Employees', 'Managers'],
      capabilities: [{ id: 'approve-claim', label: 'Approve claims', description: 'Managers approve reimbursement requests.', priority: 'must-have', source: 'explicit', evidence: 'approve reimbursement requests' }],
      openQuestions: ['Can approvals be delegated?']
    },
    nodes: [
      { id: 'api', service: 'apigateway', detail: 'API entry.' },
      { id: 'handler', service: 'lambda', detail: 'Starts the approval process.' },
      { id: 'workflow', service: 'stepfunctions', detail: 'Runs approval stages.' },
      { id: 'task', service: 'ecs', detail: 'Runs a container task.' },
      { id: 'images', service: 'ecr', detail: 'Stores task images.' }
    ],
    edges: [
      { id: 'a', source: 'api', target: 'handler' },
      { id: 'b', source: 'handler', target: 'workflow' },
      { id: 'c', source: 'workflow', target: 'task' },
      { id: 'd', source: 'images', target: 'task' }
    ]
  }, {
    idea: 'An app where employees submit and managers approve reimbursement requests.',
    scenario: 'low',
    usage: { monthlyApiRequests: 1000, monthlyActiveUsers: 100, storageGb: 1, dataTransferOutGb: 1, lambdaDurationMs: 200, lambdaMemoryMb: 256, databaseReadsPerRequest: 2, databaseWritesPerRequest: 0.25, aiInvocationsPerMonth: 0, aiInputTokensPerInvocation: 0, aiOutputTokensPerInvocation: 0, scheduledInvocationsPerMonth: 0 }
  });
  assert.equal(plan.requirements.capabilities[0].label, 'Approve claims');
  assert.ok(plan.nodes.some(node => node.service === 'stepfunctions'));
  assert.ok(plan.nodes.some(node => node.service === 'ecs'));
  assert.ok(plan.nodes.some(node => node.service === 'ecr'));
});

test('normalizes model service recommendations only for selected catalogue services and known capabilities', async () => {
  const { normalizeServiceRecommendations } = await import('../src/requirement-analysis.mjs');
  const requirements = { capabilities: [{ id: 'audio-transcript', label: 'Transcribe audio' }] };
  const nodes = [
    { id: 'handler', service: 'lambda', why: 'Starts transcription jobs.' },
    { id: 'speech', service: 'transcribe', why: 'Converts audio to text.' }
  ];
  const result = normalizeServiceRecommendations([
    { serviceKey: 'transcribe', capabilityIds: ['audio-transcript', 'made-up-capability'], necessity: 'required', rationale: 'Audio-to-text is explicit.' },
    { serviceKey: 'made-up-service', capabilityIds: ['audio-transcript'], rationale: 'Unsupported.' }
  ], requirements, nodes);
  assert.equal(result.length, 2);
  const transcribe = result.find(item => item.serviceKey === 'transcribe');
  assert.deepEqual(transcribe.capabilityIds, ['audio-transcript']);
  assert.equal(transcribe.source, 'bedrock');
  assert.equal(result.find(item => item.serviceKey === 'lambda').source, 'node-fallback');
  assert.ok(!result.some(item => item.serviceKey === 'made-up-service'));
});


test('promotes transcript and multi-resolution phrases to explicit must-have requirements', () => {
  const idea = 'Build a video learning platform where students upload educational videos, receive automatically generated transcripts, and watch videos in different resolutions depending on their device.';
  const requirements = normalizeRequirementAnalysis({
    purpose: 'A video learning platform.',
    capabilities: [
      { id: 'upload-videos', label: 'Upload videos', description: 'Students can upload educational videos.', priority: 'must-have', source: 'explicit', evidence: 'upload educational videos' },
      { id: 'generate-transcripts', label: 'Generate transcripts', description: 'Automatically generate transcripts for uploaded videos.', priority: 'must-have', source: 'inferred' },
      { id: 'serve-videos', label: 'Serve videos', description: 'Serve videos in different resolutions based on the device.', priority: 'must-have', source: 'inferred' }
    ]
  }, idea);

  const transcripts = requirements.capabilities.find(item => item.id === 'generate-transcripts');
  const resolutions = requirements.capabilities.find(item => item.id === 'serve-videos');
  assert.equal(transcripts.source, 'explicit');
  assert.equal(transcripts.evidence, 'automatically generated transcripts');
  assert.equal(resolutions.source, 'explicit');
  assert.equal(resolutions.evidence, 'watch videos in different resolutions');
  assert.ok(requirements.openQuestions.some(question => /languages/i.test(question)));
  assert.ok(requirements.openQuestions.some(question => /HLS or DASH/i.test(question)));
});


test('repair mode can preserve previously normalized explicit evidence if the submitted prompt is abbreviated', () => {
  const requirements = normalizeRequirementAnalysis({
    capabilities: [{
      id: 'generate-transcripts', label: 'Generate transcripts',
      description: 'Automatically generate transcripts for uploaded videos.',
      priority: 'must-have', source: 'explicit',
      evidence: 'receive automatically generated transcripts'
    }]
  }, 'A video learning platform for students.', { preserveValidatedEvidence: true });

  assert.equal(requirements.capabilities[0].source, 'explicit');
  assert.equal(requirements.capabilities[0].evidence, 'receive automatically generated transcripts');
});

test('recognizes transcript-generation and transcription phrasing as explicit user evidence', () => {
  const idea = 'A learning portal with automatic transcript generation for uploaded lessons and searchable captions.';
  const requirements = normalizeRequirementAnalysis({
    purpose: 'A learning portal.',
    capabilities: [{ id: 'transcripts', label: 'Transcript generation', description: 'Generate transcripts for lessons.', priority: 'must-have', source: 'inferred' }]
  }, idea);
  const transcript = requirements.capabilities.find(item => item.id === 'transcripts');
  assert.equal(transcript.source, 'explicit');
  assert.equal(transcript.evidence, 'automatic transcript generation');
});
