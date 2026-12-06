import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRequirementAnalysis } from '../src/requirement-analysis.mjs';
import { analyzeFeatureCoverage } from '../src/feature-coverage.mjs';
import { buildCapabilityLedger, classifyCapability } from '../src/capability-ledger.mjs';
import { repairArchitecture } from '../src/architecture-repair.mjs';

const INVOICE_IDEA = 'Build a document management platform where users upload scanned invoices and receipts. The application should extract text, detect invoice details, categorize expenses, allow users to search documents, and generate monthly expense summaries.';

const cap = (id, label, priority, source, evidence) => ({ id, label, description: label, priority, source, evidence, serviceImplication: '' });
const invoiceCapabilities = () => [
  cap('document-upload', 'Document Upload', 'must-have', 'explicit', 'users upload scanned invoices and receipts'),
  cap('text-extraction', 'Text Extraction', 'must-have', 'explicit', 'extract text'),
  cap('invoice-detail-detection', 'Invoice Detail Detection', 'must-have', 'explicit', 'detect invoice details'),
  cap('expense-categorization', 'Expense Categorization', 'must-have', 'explicit', 'categorize expenses'),
  cap('document-search', 'Document Search', 'should-have', 'explicit', 'search documents'),
  cap('monthly-expense-summaries', 'Monthly Expense Summaries', 'must-have', 'explicit', 'generate monthly expense summaries')
];

// The Test B graph exactly as Bedrock produced it: only generic services, one Lambda per capability.
const invoicePlan = () => ({
  originalIdea: INVOICE_IDEA,
  requirements: { purpose: INVOICE_IDEA, capabilities: invoiceCapabilities(), dataEntities: ['Uploaded documents', 'Extracted text', 'Invoice details', 'Categorized expenses'], actors: ['Users'] },
  nodes: [
    { id: 'cdn', service: 'cloudfront', detail: 'frontend' },
    { id: 'api', service: 'apigateway', detail: 'api' },
    { id: 'upload-lambda', service: 'lambda', detail: 'document upload' },
    { id: 'extract-lambda', service: 'lambda', detail: 'text extraction' },
    { id: 'invoice-lambda', service: 'lambda', detail: 'invoice detail detection' },
    { id: 'categorize-lambda', service: 'lambda', detail: 'expense categorization' },
    { id: 'search-lambda', service: 'lambda', detail: 'search' },
    { id: 'summary-lambda', service: 'lambda', detail: 'summary' },
    { id: 'site', service: 's3', detail: 'static website' }
  ],
  edges: [
    { id: 'e1', source: 'cdn', target: 'site' },
    { id: 'e2', source: 'cdn', target: 'api' },
    ...['upload', 'extract', 'invoice', 'categorize', 'search', 'summary'].map((name, i) => ({ id: `a${i}`, source: 'api', target: `${name}-lambda` }))
  ]
});

const servicesOf = plan => plan.nodes.map(node => node.service);

// ---- Provenance (principle 14) ----------------------------------------------------------------

test('model-claimed explicit capabilities without verifiable evidence become inferred', () => {
  const raw = { capabilities: [
    { id: 'fake', label: 'Payments', description: 'Take payments', priority: 'must-have', source: 'explicit', evidence: 'users pay with credit card' },
    { id: 'empty', label: 'Search', description: 'Search tasks', priority: 'must-have', source: 'explicit', evidence: '' },
    { id: 'real', label: 'Todo', description: 'Todo list', priority: 'must-have', source: 'explicit', evidence: 'todo app' }
  ] };
  const result = normalizeRequirementAnalysis(raw, 'Build a todo app for students.');
  const bySource = Object.fromEntries(result.capabilities.map(item => [item.id, item.source]));
  assert.deepEqual(bySource, { fake: 'inferred', empty: 'inferred', real: 'explicit' });
});

test('a hallucinated explicit capability does not create a hard coverage gap', () => {
  const idea = 'Build a todo app for students.';
  const requirements = normalizeRequirementAnalysis({ capabilities: [
    { id: 'fake', label: 'Payments', description: 'Take payments', priority: 'must-have', source: 'explicit', evidence: 'users pay with credit card' }
  ] }, idea);
  const coverage = analyzeFeatureCoverage(idea, { nodes: [], edges: [] }, requirements);
  assert.ok(!coverage.items.some(item => item.id === 'payments'));
});

test('capabilities beyond the 10-item limit are counted, not silently dropped', () => {
  const raw = { capabilities: Array.from({ length: 12 }, (_, i) => ({ id: `cap-${i}`, label: `Capability ${i}`, description: `Does thing ${i}`, priority: 'should-have', source: 'inferred', evidence: '' })) };
  const result = normalizeRequirementAnalysis(raw, 'idea');
  assert.equal(result.capabilities.length, 10);
  assert.equal(result.droppedCapabilityCount, 2);
});

// ---- True denominator -------------------------------------------------------------------------

test('Test B: ledger reports every extracted capability plus a labelled derived one', () => {
  const plan = invoicePlan();
  const requirements = normalizeRequirementAnalysis(plan.requirements, INVOICE_IDEA);
  const ledger = buildCapabilityLedger(requirements, plan);
  assert.equal(ledger.extractedCount, 6);
  assert.equal(ledger.derivedCount, 1);
  assert.equal(ledger.total, 7);
  assert.equal(ledger.items.reduce((sum, item) => sum + 1, 0), ledger.total);
  const byId = Object.fromEntries(ledger.items.map(item => [item.capabilityId, item]));
  assert.equal(byId['text-extraction'].status, 'missing');
  assert.equal(byId['invoice-detail-detection'].archetype, 'document_extraction');
  assert.equal(byId['expense-categorization'].status, 'partial');
  assert.equal(byId['derived-persistent-records'].source, 'derived');
  assert.equal(byId['derived-persistent-records'].status, 'missing');
});

test('coverage output exposes capabilitiesExtracted and the ledger', () => {
  const plan = invoicePlan();
  const requirements = normalizeRequirementAnalysis(plan.requirements, INVOICE_IDEA);
  const coverage = analyzeFeatureCoverage(INVOICE_IDEA, { ...plan, requirements }, requirements);
  assert.equal(coverage.capabilitiesExtracted, 6);
  assert.equal(coverage.capabilityLedger.total, 7);
});

test('generic Lambda alone is never treated as covering OCR, transcription or transcoding', () => {
  const plan = { nodes: [{ id: 'api', service: 'apigateway' }, { id: 'fn', service: 'lambda' }], edges: [{ source: 'api', target: 'fn' }] };
  for (const [label, archetype] of [['Text Extraction from scanned receipts', 'document_extraction'], ['Generate video transcripts', 'speech_to_text'], ['Serve videos in multiple resolutions', 'media_transcode']]) {
    const ledger = buildCapabilityLedger({ capabilities: [cap('c', label, 'must-have', 'explicit', label)] }, plan);
    assert.equal(ledger.items[0].archetype, archetype);
    assert.equal(ledger.items[0].status, 'missing');
  }
});

test('unclassified capabilities fall back to application logic instead of disappearing', () => {
  assert.equal(classifyCapability({ id: 'x', label: 'Tag colour picker', description: 'Pick a colour for a tag' }), 'application_logic');
});

test('only must-have capabilities with recipes are marked auto-repairable', () => {
  const plan = { nodes: [{ id: 'api', service: 'apigateway' }, { id: 'fn', service: 'lambda' }], edges: [{ source: 'api', target: 'fn' }] };
  const requirements = { capabilities: [
    cap('required-auth', 'User authentication', 'must-have', 'inferred', ''),
    cap('optional-auth', 'Optional user authentication', 'should-have', 'inferred', ''),
    cap('nice-email', 'Email notifications', 'nice-to-have', 'inferred', '')
  ] };
  const ledger = buildCapabilityLedger(requirements, plan);
  const byId = Object.fromEntries(ledger.items.map(item => [item.capabilityId, item]));
  assert.equal(byId['required-auth'].repairable, true);
  assert.equal(byId['optional-auth'].repairable, false);
  assert.equal(byId['nice-email'].repairable, false);
  assert.match(byId['optional-auth'].repairBlockedReason, /must-have/);
  assert.match(byId['nice-email'].repairBlockedReason, /must-have/);
});

test('lower-priority requirements do not derive a must-have persistence repair', () => {
  const requirements = {
    dataEntities: ['expense records', 'categories', 'monthly summaries'],
    capabilities: [
      cap('optional-search', 'Document Search', 'should-have', 'inferred', ''),
      cap('optional-categorization', 'Expense Categorization', 'nice-to-have', 'inferred', '')
    ]
  };
  const ledger = buildCapabilityLedger(requirements, { nodes: [], edges: [] });
  assert.equal(ledger.derivedCount, 0);
  assert.ok(ledger.items.every(item => item.priority !== 'must-have'));
});

test('payments are reported unsupported and are never auto-repaired', () => {
  const plan = { nodes: [{ id: 'api', service: 'apigateway' }, { id: 'fn', service: 'lambda' }], edges: [{ source: 'api', target: 'fn' }] };
  const ledger = buildCapabilityLedger({ capabilities: [cap('pay', 'Online payments', 'must-have', 'explicit', 'pay online')] }, plan);
  assert.equal(ledger.items[0].status, 'unsupported');
  assert.equal(ledger.items[0].repairable, false);
});

// ---- Keyword-independence ---------------------------------------------------------------------

test('rephrased prompts no longer pass vacuously (regression for keyword brittleness)', () => {
  const plan = { nodes: [{ id: 'api', service: 'apigateway' }, { id: 'h', service: 'lambda', detail: 'handler' }], edges: [{ source: 'api', target: 'h' }] };
  const prompts = [
    ['Build an app where users photograph receipts and the app reads the totals and vendors automatically.', 'document-extraction'],
    ['Build an app where users upload scanned invoices and the app pulls out amounts, dates and vendor names.', 'document-extraction'],
    ['Build an expense tracker that categorizes spending and shows monthly summaries.', 'persistent-data']
  ];
  for (const [idea, expectedGap] of prompts) {
    const coverage = analyzeFeatureCoverage(idea, plan, null);
    assert.ok(coverage.items.some(item => item.id === expectedGap && item.status === 'gap'), idea);
  }
});

test('ledger finds a gap even when no legacy keyword pattern matches, and repair fixes it', () => {
  const idea = 'Help me tidy up my household spending automatically.';
  const plan = {
    originalIdea: idea,
    requirements: { purpose: idea, capabilities: [cap('spending-categorization', 'Spending Categorization', 'must-have', 'inferred', '')], dataEntities: [] },
    nodes: [{ id: 'api', service: 'apigateway' }, { id: 'fn', service: 'lambda', detail: 'handler' }],
    edges: [{ id: 'e', source: 'api', target: 'fn' }]
  };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.beforeCoverage.items.length, 0, 'legacy checks see nothing');
  assert.equal(result.changed, true);
  assert.ok(servicesOf(result.plan).includes('dynamodb'));
  assert.equal(result.afterLedger.items[0].status, 'covered');
});

// ---- Repair: Textract + persistence -----------------------------------------------------------

test('Test B repair adds Textract, an S3 document source and a database, and rechecks every capability', () => {
  const plan = invoicePlan();
  const result = repairArchitecture(INVOICE_IDEA, plan);
  assert.equal(result.ok, true);
  const services = servicesOf(result.plan);
  assert.ok(services.includes('textract'));
  assert.ok(services.includes('dynamodb'));
  assert.ok(!services.includes('opensearch'), 'OpenSearch stays an optional decision, not an automatic addition');
  assert.ok(!services.includes('rds'), 'DynamoDB vs RDS is a decision, not silently both');
  const nodesById = Object.fromEntries(result.plan.nodes.map(node => [node.id, node]));
  const textract = result.plan.nodes.find(node => node.service === 'textract');
  const into = result.plan.edges.filter(edge => edge.target === textract.id).map(edge => nodesById[edge.source].service);
  assert.ok(into.includes('s3') && into.includes('lambda'));
  const dbNode = result.plan.nodes.find(node => node.service === 'dynamodb');
  assert.ok(result.plan.edges.some(edge => edge.target === dbNode.id && nodesById[edge.source].service === 'lambda'));
  // Every extracted capability is still assessed afterwards (denominator unchanged).
  assert.equal(result.afterLedger.total, result.beforeLedger.total);
  assert.equal(result.afterLedger.counts.missing, 0);
  assert.equal(result.afterLedger.items.find(item => item.capabilityId === 'text-extraction').status, 'covered');
  // Search stays a manual decision and is reported as unresolved, not claimed complete.
  assert.equal(result.afterLedger.items.find(item => item.capabilityId === 'document-search').status, 'manual');
  assert.ok(result.unresolvedLedgerItems.some(item => item.capabilityId === 'document-search'));
});

test('repair never creates a second upload bucket for documents', () => {
  const result = repairArchitecture(INVOICE_IDEA, invoicePlan());
  const buckets = result.plan.nodes.filter(node => node.service === 's3');
  assert.equal(buckets.length, 2, 'static website bucket + one document/upload bucket');
});

test('repair preserves every original node and edge (additive only)', () => {
  const plan = invoicePlan();
  const result = repairArchitecture(INVOICE_IDEA, plan);
  for (const node of plan.nodes) assert.ok(result.plan.nodes.some(item => item.id === node.id), node.id);
  for (const edge of plan.edges) assert.ok(result.plan.edges.some(item => item.source === edge.source && item.target === edge.target), `${edge.source}->${edge.target}`);
});

test('repair is idempotent: repairing a repaired plan changes nothing', () => {
  const first = repairArchitecture(INVOICE_IDEA, invoicePlan());
  const second = repairArchitecture(INVOICE_IDEA, first.plan);
  assert.equal(second.changed, false);
  assert.equal(second.plan.nodes.length, first.plan.nodes.length);
  assert.equal(second.plan.edges.length, first.plan.edges.length);
});

test('Lambda is not credited with document extraction after repair; Textract is', () => {
  const result = repairArchitecture(INVOICE_IDEA, invoicePlan());
  const lambdaRec = result.plan.serviceRecommendations.find(item => item.serviceKey === 'lambda');
  const textractRec = result.plan.serviceRecommendations.find(item => item.serviceKey === 'textract');
  assert.ok(textractRec && textractRec.capabilityIds.includes('text-extraction'));
  assert.ok(!(lambdaRec?.capabilityIds || []).includes('text-extraction'));
  assert.ok(!(lambdaRec?.capabilityIds || []).includes('invoice-detail-detection'));
});

test('repair records the DynamoDB-vs-RDS decision as an assumption', () => {
  const result = repairArchitecture(INVOICE_IDEA, invoicePlan());
  assert.ok(result.plan.assumptions.some(text => /Amazon RDS/.test(text)));
});

test('repair does not claim configuration; it flags Textract settings as unconfigured', () => {
  const result = repairArchitecture(INVOICE_IDEA, invoicePlan());
  assert.ok(result.plan.assumptions.some(text => /not configured by this repair/i.test(text)));
});

// ---- No over-engineering ----------------------------------------------------------------------

test('a simple task app that is already complete is left unchanged', () => {
  const idea = 'Build a task manager where students create and edit tasks.';
  const plan = {
    originalIdea: idea,
    requirements: { purpose: idea, capabilities: [cap('task-crud', 'Create and edit tasks', 'must-have', 'explicit', 'create and edit tasks')], dataEntities: ['Tasks'] },
    nodes: [{ id: 'api', service: 'apigateway' }, { id: 'app-api-handler', service: 'lambda', detail: 'handles api requests' }, { id: 'db', service: 'dynamodb' }],
    edges: [{ id: 'e1', source: 'api', target: 'app-api-handler' }, { id: 'e2', source: 'app-api-handler', target: 'db' }]
  };
  const result = repairArchitecture(idea, plan);
  assert.equal(result.changed, false);
  assert.deepEqual(servicesOf(result.plan).sort(), ['apigateway', 'dynamodb', 'lambda']);
});

// ---- Streaming (previously detected but had no repair handler) --------------------------------

test('event-streaming gap now has a repair: producer and consumer around Kinesis', () => {
  const idea = 'Build a dashboard that ingests continuous device telemetry from sensors.';
  const plan = {
    originalIdea: idea,
    requirements: { purpose: idea, capabilities: [cap('telemetry', 'Ingest device telemetry', 'must-have', 'explicit', 'continuous device telemetry')], dataEntities: [] },
    nodes: [{ id: 'api', service: 'apigateway' }, { id: 'app-api-handler', service: 'lambda', detail: 'api handler' }],
    edges: [{ id: 'e1', source: 'api', target: 'app-api-handler' }]
  };
  const result = repairArchitecture(idea, plan);
  assert.ok(servicesOf(result.plan).includes('kinesis'));
  assert.ok(result.plan.nodes.some(node => node.id === 'stream-consumer'));
  assert.equal(repairArchitecture(idea, result.plan).changed, false);
});
