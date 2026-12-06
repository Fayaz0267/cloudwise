import { sanitizeModelGraph, validateArchitecture } from './architecture-rules.mjs';
import { analyzeFeatureCoverage } from './feature-coverage.mjs';
import { normalizeRequirementAnalysis, normalizeServiceRecommendations } from './requirement-analysis.mjs';

const REGION = 'ap-south-1';
const MAX_MODEL_NODES = 12;
const MAX_NODES = 15;

export function normalizePlan(input, context) {
  const sanitized = sanitizeModelGraph(input, { maxNodes: MAX_MODEL_NODES, maxEdges: 24 });
  const nodes = sanitized.nodes.map(item => ({
    ...item,
    detail: item.detail || defaultDetail(item.service)
  }));

  if (!nodes.length) throw new Error('The model did not return any supported AWS services.');

  const addNode = (id, service, detail) => {
    if (nodes.length >= MAX_NODES || nodes.some(n => n.id === id)) return nodes.find(n => n.id === id);
    const node = { id, service, detail };
    nodes.push(node);
    return node;
  };

  const has = service => nodes.some(n => n.service === service);
  const get = service => nodes.find(n => n.service === service);
  const apiLambda = () => nodes.find(n => n.service === 'lambda' && !/remind|worker|schedule/i.test(`${n.id} ${n.detail}`)) || get('lambda');
  const appCompute = () => apiLambda() || get('ecs');
  const reminderLambda = () => nodes.find(n => n.service === 'lambda' && /remind|worker|schedule/i.test(`${n.id} ${n.detail}`));
  const staticBucket = () => nodes.find(n => n.service === 's3' && /static|front.?end|asset|website/i.test(`${n.id} ${n.detail}`));
  const edgeList = [];
  const edgeKeys = new Set();
  const addEdge = (source, target, label = '', metadata = {}) => {
    if (!nodes.some(n => n.id === source) || !nodes.some(n => n.id === target) || source === target) return;
    const key = `${source}->${target}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    const edge = { id: `edge-${edgeList.length + 1}`, source, target, label: String(label).slice(0, 70) };
    for (const field of ['whatMoves', 'why', 'setup', 'simpleAlternative']) {
      if (typeof metadata[field] === 'string') edge[field] = metadata[field].slice(0, 700);
    }
    edgeList.push(edge);
  };

  for (const edge of sanitized.edges) {
    addEdge(edge.source, edge.target, edge.label || '', edge);
  }

  // Repair a few high-confidence structural links so the diagram remains coherent.
  if (has('cloudfront')) {
    let bucket = staticBucket();
    if (!bucket) bucket = addNode('static-assets', 's3', 'Stores the built frontend files. CloudFront uses this bucket as its origin.');
    if (bucket) addEdge(get('cloudfront').id, bucket.id, 'Static frontend origin');
    if (has('apigateway')) addEdge(get('cloudfront').id, get('apigateway').id, 'API route');
  }
  if (has('apigateway') && appCompute()) addEdge(get('apigateway').id, appCompute().id, 'API request');
  if (appCompute() && has('dynamodb')) addEdge(appCompute().id, get('dynamodb').id, 'Read / write data');
  if (appCompute() && has('rds')) addEdge(appCompute().id, get('rds').id, 'SQL query');
  if (appCompute() && has('bedrock')) addEdge(appCompute().id, get('bedrock').id, 'Model inference');
  if (appCompute() && has('ses') && !/\bremind(?:er|ers|ing)?\b/i.test(context.idea)) addEdge(appCompute().id, get('ses').id, 'Send application email');
  if (appCompute() && has('elasticache')) addEdge(appCompute().id, get('elasticache').id, 'Read / write cache');
  if (appCompute() && has('opensearch')) addEdge(appCompute().id, get('opensearch').id, 'Search / index data');
  if (has('ecr') && has('ecs')) addEdge(get('ecr').id, get('ecs').id, 'Pull container image');
  if (has('stepfunctions') && appCompute()) addEdge(appCompute().id, get('stepfunctions').id, 'Start workflow');

  if (has('scheduler')) {
    const schedule = get('scheduler');
    let worker = reminderLambda();
    if (!worker) worker = addNode('reminder-worker', 'lambda', 'A separate Lambda function performs the scheduled reminder work.');
    if (worker) {
      // A Scheduler target should be a dedicated reminder worker, not the API request handler.
      for (let i = edgeList.length - 1; i >= 0; i--) {
        if (edgeList[i].source === schedule.id && edgeList[i].target !== worker.id) {
          edgeKeys.delete(`${edgeList[i].source}->${edgeList[i].target}`);
          edgeList.splice(i, 1);
        }
      }
      addEdge(schedule.id, worker.id, 'Invoke at scheduled time');
      if (appCompute()) addEdge(appCompute().id, schedule.id, 'Create / update schedule');
      const wantsEmail = /\bemail\b/i.test(context.idea);
      const wantsSms = /\b(?:sms|text message)\b/i.test(context.idea);
      if (has('ses') && wantsEmail) addEdge(worker.id, get('ses').id, 'Send email reminder');
      if (has('sns') && (!wantsEmail || wantsSms)) addEdge(worker.id, get('sns').id, 'Publish notification');
    }
  }

  const validIds = new Set(nodes.map(n => n.id));
  const safeEdges = edgeList.filter(edge => validIds.has(edge.source) && validIds.has(edge.target));
  const usage = context.usage;
  const includesAi = has('bedrock');
  const includesScheduler = has('scheduler');

  const assumptions = cleanList(input.assumptions);
  assumptions.unshift(`Workload region: Asia Pacific (Mumbai), ${REGION}.`);
  assumptions.push(`Scenario baseline: ${usage.monthlyApiRequests.toLocaleString('en-US')} API requests/month; ${usage.monthlyActiveUsers.toLocaleString('en-US')} monthly active users.`);

  const validation = validateArchitecture({ nodes, edges: safeEdges });
  const requirements = normalizeRequirementAnalysis(input.requirements || {}, context.idea);
  const featureCoverage = analyzeFeatureCoverage(context.idea, { nodes, edges: safeEdges }, requirements);
  const watchouts = cleanList(input.watchouts);
  for (const item of validation.errors) watchouts.push(`Architecture check: ${item.message} ${item.recommendation}`);
  for (const item of validation.warnings) watchouts.push(`Architecture check: ${item.message} ${item.recommendation}`);
  for (const item of featureCoverage.items.filter(item => item.status !== 'covered')) watchouts.push(`Feature coverage: ${item.message} ${item.recommendation}`);
  if (has('rds')) watchouts.push('Amazon RDS can have an always-on instance/storage baseline; compare the smallest suitable option before choosing it.');
  if (includesAi) watchouts.push('Amazon Bedrock adds model-token charges. Keep model calls behind Lambda, apply quotas, and avoid sending secrets or unnecessary personal data.');
  if (includesScheduler) watchouts.push('EventBridge Scheduler needs an execution role and schedule lifecycle handling; delete or update schedules when the related task changes.');
  if (has('ses')) watchouts.push('Amazon SES requires a verified sender identity; new accounts commonly begin in the SES sandbox, which limits recipients until production access is granted.');
  if (!has('cognito')) watchouts.push('Authentication is intentionally omitted. Add a managed identity service before storing private, user-specific data.');

  const monthlyAiInvocations = includesAi ? usage.aiInvocationsPerMonth : 0;
  const workload = {
    scenario: context.scenario,
    monthlyApiRequests: usage.monthlyApiRequests,
    monthlyActiveUsers: usage.monthlyActiveUsers,
    storageGb: usage.storageGb,
    dataTransferOutGb: usage.dataTransferOutGb,
    lambda: { averageDurationMs: usage.lambdaDurationMs, memoryMb: usage.lambdaMemoryMb },
    database: {
      readsPerApiRequest: usage.databaseReadsPerRequest,
      writesPerApiRequest: usage.databaseWritesPerRequest
    },
    bedrock: {
      invocationsPerMonth: monthlyAiInvocations,
      inputTokensPerInvocation: includesAi ? usage.aiInputTokensPerInvocation : 0,
      outputTokensPerInvocation: includesAi ? usage.aiOutputTokensPerInvocation : 0
    },
    scheduledInvocationsPerMonth: includesScheduler ? usage.scheduledInvocationsPerMonth : 0
  };

  return {
    originalIdea: String(context.idea || '').slice(0, 1200),
    requirements,
    serviceRecommendations: normalizeServiceRecommendations(input.serviceRecommendations, requirements, nodes),
    inputAssessment: {
      isValidAppIdea: true,
      message: String(input.inputAssessment?.message || 'The app purpose is clear.').trim().slice(0, 240),
      suggestedPrompt: String(input.inputAssessment?.suggestedPrompt || '').trim().slice(0, 240)
    },
    appName: String(input.appName || inferName(context.idea)).trim().slice(0, 55),
    summary: String(input.summary || 'A minimal AWS starting architecture for your idea.').trim().slice(0, 320),
    region: REGION,
    regionName: 'Asia Pacific (Mumbai)',
    architectureStyle: String(input.architectureStyle || 'Serverless-first').slice(0, 40),
    nodes,
    edges: safeEdges.slice(0, 24),
    selectedServices: [...new Set(nodes.map(n => n.service))],
    assumptions: dedupe(assumptions).slice(0, 10),
    watchouts: dedupe(watchouts).slice(0, 10),
    learningPath: cleanList(input.learningPath).slice(0, 5),
    workload,
    pricingStatus: 'not-connected',
    validation,
    featureCoverage,
    generation: { provider: 'Amazon Bedrock', modelId: context.modelId || 'apac.amazon.nova-lite-v1:0', inferenceRegion: REGION },
    generatedAt: new Date().toISOString()
  };
}

function cleanList(value) {
  return Array.isArray(value)
    ? value.filter(v => typeof v === 'string').map(v => v.trim().slice(0, 260)).filter(Boolean).slice(0, 8)
    : [];
}

function dedupe(items) {
  return [...new Set(items.filter(Boolean))];
}

function defaultDetail(service) {
  const details = {
    cloudfront: 'Delivers the web frontend to users and can route API traffic to the backend.',
    s3: 'Stores static frontend files or user-uploaded objects, depending on the bucket purpose.',
    apigateway: 'Provides a managed HTTPS entry point for backend API requests.',
    lambda: 'Runs backend code in response to an API request or event.',
    dynamodb: 'Stores application records in a managed NoSQL database.',
    cognito: 'Handles user sign-up, sign-in, and identity tokens.',
    bedrock: 'Provides access to foundation models through backend requests.',
    sqs: 'Buffers work so background processing can happen independently.',
    sns: 'Publishes notifications to subscribed endpoints such as SMS or application fan-out.',
    ses: 'Sends application-generated email such as event reminders and transactional messages.',
    eventbridge: 'Routes application events to services that need to react.',
    scheduler: 'Triggers a target at a specified time or recurring schedule.',
    rds: 'Provides a managed relational SQL database.',
    stepfunctions: 'Orchestrates a multi-step workflow with explicit states, branching, retries and execution history.',
    ecs: 'Runs containerized application tasks using Amazon ECS with AWS Fargate capacity; no EC2 container hosts are managed by the user.',
    ecr: 'Stores versioned private container images that ECS tasks can pull when deploying or starting.',
    elasticache: 'Provides an in-memory cache for frequently accessed data or sessions. It requires deliberate VPC, network and invalidation design.',
    opensearch: 'Indexes application data for full-text, relevance-ranked or faceted search. The app must keep the search index synchronized with its source of truth.',
    appsync: 'Provides a managed GraphQL API with resolver integrations and GraphQL subscriptions for real-time client updates.',
    kinesis: 'Ingests ordered records for near-real-time event stream processing.',
    mediaconvert: 'Transcodes source videos into requested formats and renditions.',
    textract: 'Extracts text, tables and form fields from scanned documents and images.',
    transcribe: 'Converts recorded or streamed audio into text transcripts.'
  };
  return details[service] || 'A managed AWS building block in this architecture.';
}

function inferName(idea) {
  const text = String(idea).toLowerCase();
  if (text.includes('task')) return 'Task management app';
  if (text.includes('food') || text.includes('delivery')) return 'Food delivery app';
  if (text.includes('photo') || text.includes('image')) return 'Photo sharing app';
  if (text.includes('study') || text.includes('notes')) return 'Study assistant';
  return 'Your app architecture';
}
