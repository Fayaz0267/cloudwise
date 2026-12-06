/**
 * CloudWise architecture guardrails.
 * This module deliberately has no AWS SDK dependency so rules can be tested offline.
 */
import { ALLOWED_SERVICE_SET } from './service-catalogue.mjs';

export const ALLOWED_SERVICES = ALLOWED_SERVICE_SET;

const MAX_NODES = 15;
const MAX_EDGES = 32;

const IDEA_FILLER_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'for', 'to', 'of', 'in', 'on', 'at',
  'by', 'with', 'from', 'into', 'about', 'as', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'it', 'its', 'this', 'that', 'these', 'those',
  'i', 'we', 'you', 'they', 'he', 'she', 'my', 'our', 'your', 'their',
  'me', 'us', 'them', 'please', 'want', 'wants', 'need', 'needs', 'would',
  'could', 'should', 'can', 'will', 'like', 'make', 'create', 'build'
]);

/**
 * Cheap, deterministic input-quality check. This is deliberately conservative:
 * it only rejects text that contains too little meaningful language to describe
 * a product. The model performs the semantic check for everything else.
 */
export function preflightIdea(idea) {
  const text = String(idea || '').trim();
  if (text.length < 12) {
    return {
      valid: false,
      message: 'Add a little more detail about the app you want to build.'
    };
  }

  const words = text.toLowerCase().match(/[a-z][a-z0-9'-]*/g) || [];
  const meaningfulWords = words.filter(word => word.length > 1 && !IDEA_FILLER_WORDS.has(word));

  if (meaningfulWords.length < 2) {
    return {
      valid: false,
      message: 'We could not identify an app idea in that text. Describe what the app should help someone do. For example: “A task tracker where students create tasks and receive deadline reminders.”'
    };
  }

  return { valid: true, message: '' };
}

const issue = (code, severity, message, recommendation) => ({
  code,
  severity,
  message,
  recommendation
});

/**
 * Validate a normalized architecture without making network calls.
 * Warnings are advisory; errors represent a structure that should not be shown
 * as a technically sound design without another review.
 */
export function validateArchitecture(plan = {}) {
  const nodes = Array.isArray(plan.nodes) ? plan.nodes : [];
  const edges = Array.isArray(plan.edges) ? plan.edges : [];
  const errors = [];
  const warnings = [];
  const infos = [];
  const ids = new Set();
  const nodesByService = new Map();

  if (nodes.length === 0) {
    errors.push(issue('NO_NODES', 'error', 'The architecture contains no services.', 'Generate the design again with a little more detail about the app.'));
  }
  if (nodes.length > MAX_NODES) {
    errors.push(issue('TOO_MANY_NODES', 'error', `The design contains ${nodes.length} nodes; the MVP limit is ${MAX_NODES}.`, 'Remove optional services and keep the first version small.'));
  }
  if (edges.length > MAX_EDGES) {
    warnings.push(issue('MANY_CONNECTIONS', 'warning', `The design contains ${edges.length} connections.`, 'Review whether every connection is needed for the first version.'));
  }

  for (const node of nodes) {
    if (!node || typeof node !== 'object') {
      errors.push(issue('INVALID_NODE', 'error', 'A node is not a valid object.', 'Regenerate the architecture.'));
      continue;
    }
    const id = String(node.id || '').trim();
    const service = String(node.service || '').toLowerCase();
    if (!id) errors.push(issue('NODE_ID_MISSING', 'error', 'A service is missing its unique node ID.', 'Give every architecture block a unique ID.'));
    if (id && ids.has(id)) errors.push(issue('DUPLICATE_NODE_ID', 'error', `The node ID "${id}" is duplicated.`, 'Use unique IDs for each service block, including multiple Lambda functions.'));
    if (id) ids.add(id);
    if (!ALLOWED_SERVICES.has(service)) errors.push(issue('UNSUPPORTED_SERVICE', 'error', `The service "${service || '(empty)'}" is not in CloudWise's supported catalogue.`, 'Use a supported AWS service or add it to the reviewed catalogue first.'));
    if (ALLOWED_SERVICES.has(service)) {
      if (!nodesByService.has(service)) nodesByService.set(service, []);
      nodesByService.get(service).push(node);
    }
    if (!String(node.detail || '').trim()) warnings.push(issue('NODE_EXPLANATION_MISSING', 'warning', `${service || 'A service'} has no explanation.`, 'Explain its job and why the app needs it in beginner-friendly language.'));
  }

  const edgeKeys = new Set();
  const hasEdge = (source, target) => edges.some(edge => edge?.source === source && edge?.target === target);
  const serviceNodes = service => nodesByService.get(service) || [];
  const hasService = service => serviceNodes(service).length > 0;
  const hasServiceEdge = (sourceService, targetService) => edges.some(edge => {
    const source = nodes.find(node => node?.id === edge?.source);
    const target = nodes.find(node => node?.id === edge?.target);
    return source?.service === sourceService && target?.service === targetService;
  });

  for (const edge of edges) {
    if (!edge || typeof edge !== 'object') {
      errors.push(issue('INVALID_EDGE', 'error', 'A connection is not a valid object.', 'Remove malformed connections.'));
      continue;
    }
    const source = String(edge.source || '');
    const target = String(edge.target || '');
    if (!ids.has(source) || !ids.has(target)) {
      errors.push(issue('DANGLING_EDGE', 'error', `A connection points to a missing node (${source || '?'} → ${target || '?'}).`, 'Ensure both ends of every connection exist.'));
      continue;
    }
    if (source === target) errors.push(issue('SELF_CONNECTION', 'error', `Node "${source}" connects to itself.`, 'Remove the self-connection.'));
    const key = `${source}->${target}`;
    if (edgeKeys.has(key)) warnings.push(issue('DUPLICATE_EDGE', 'warning', `The connection ${key} appears more than once.`, 'Keep one connection and use its label to describe the flow.'));
    edgeKeys.add(key);

    const sourceNode = nodes.find(node => node?.id === source);
    const targetNode = nodes.find(node => node?.id === target);
    if (sourceNode?.service === 'cloudfront' && targetNode?.service === 'bedrock') {
      errors.push(issue('BROWSER_TO_BEDROCK', 'error', 'The diagram connects CloudFront directly to Amazon Bedrock.', 'Route model requests through backend code such as AWS Lambda. Never expose model invocation credentials in the browser.'));
    }
  }

  if (hasService('cloudfront')) {
    if (!hasService('s3')) {
      warnings.push(issue('CLOUDFRONT_ORIGIN_MISSING', 'warning', 'CloudFront is present but no S3 frontend origin is shown.', 'For a static web app, add an S3 bucket for built frontend assets and connect CloudFront to it.'));
    } else if (!hasServiceEdge('cloudfront', 's3')) {
      warnings.push(issue('CLOUDFRONT_S3_LINK_MISSING', 'warning', 'CloudFront and S3 are present but their origin connection is missing.', 'Show CloudFront → S3 for static frontend delivery.'));
    }
  }

  if (hasService('apigateway')) {
    const hasContainerBackend = hasService('ecs') && hasServiceEdge('apigateway', 'ecs');
    if (!hasService('lambda') && !hasContainerBackend) {
      warnings.push(issue('API_HANDLER_MISSING', 'warning', 'API Gateway has no connected application backend.', 'Connect API Gateway to a Lambda handler or an ECS service when a container backend is justified.'));
    } else if (hasService('lambda') && !hasServiceEdge('apigateway', 'lambda') && !hasContainerBackend) {
      warnings.push(issue('API_LAMBDA_LINK_MISSING', 'warning', 'API Gateway and Lambda are present but are not connected.', 'Show API Gateway → request-handler Lambda, or explicitly model an ECS integration.'));
    }
  }

  if ((hasService('dynamodb') || hasService('rds')) && hasService('lambda')) {
    if (hasService('dynamodb') && !hasServiceEdge('lambda', 'dynamodb')) {
      warnings.push(issue('LAMBDA_DYNAMODB_LINK_MISSING', 'warning', 'The design contains Lambda and DynamoDB but no data connection.', 'Show the application Lambda reading from or writing to DynamoDB.'));
    }
    if (hasService('rds') && !hasServiceEdge('lambda', 'rds')) {
      warnings.push(issue('LAMBDA_RDS_LINK_MISSING', 'warning', 'The design contains Lambda and RDS but no SQL connection.', 'Show the backend Lambda connecting to the relational database.'));
    }
  }

  if (hasService('rds')) {
    warnings.push(issue('RDS_NETWORKING_COMPLEXITY', 'warning', 'Amazon RDS usually requires VPC networking, security groups and subnet planning for a Lambda connection.', 'Use RDS only when relational SQL features are necessary. Consider DynamoDB for simpler key-based app data.'));
  }

  if (hasService('bedrock')) {
    if (!hasService('lambda')) {
      errors.push(issue('BEDROCK_BACKEND_MISSING', 'error', 'Amazon Bedrock is included without a backend Lambda function.', 'Call Bedrock from a backend service, not directly from the browser.'));
    } else if (!hasServiceEdge('lambda', 'bedrock')) {
      warnings.push(issue('LAMBDA_BEDROCK_LINK_MISSING', 'warning', 'Amazon Bedrock is present but no backend-to-model connection is shown.', 'Show a backend Lambda calling the Bedrock Runtime API.'));
    }
  }

  if (hasService('scheduler')) {
    const schedulerTargets = edges
      .filter(edge => nodes.find(node => node?.id === edge?.source)?.service === 'scheduler')
      .map(edge => nodes.find(node => node?.id === edge?.target))
      .filter(node => node?.service === 'lambda');
    if (!schedulerTargets.length) {
      warnings.push(issue('SCHEDULER_TARGET_MISSING', 'warning', 'EventBridge Scheduler has no Lambda target.', 'Use a dedicated reminder Lambda as the schedule target. SQS is a queue, not a timer.'));
    } else if (!schedulerTargets.some(node => /remind|worker|schedule|notification/i.test(`${node.id} ${node.detail}`))) {
      warnings.push(issue('SCHEDULER_DEDICATED_WORKER_MISSING', 'warning', 'The schedule target does not look like a dedicated reminder worker.', 'Keep scheduled reminder processing in a separate Lambda instead of reusing the API request handler.'));
    }
    const schedulerSources = edges.filter(edge => {
      const target = nodes.find(node => node?.id === edge?.target);
      return target?.service === 'scheduler';
    });
    if (!schedulerSources.some(edge => nodes.find(node => node?.id === edge?.source)?.service === 'lambda')) {
      warnings.push(issue('SCHEDULE_CREATION_FLOW_MISSING', 'warning', 'No backend flow is shown for creating or updating schedules.', 'When users set due dates, the application backend should create, update or delete the relevant schedule.'));
    }
  }

  if (hasService('sqs')) {
    if (!hasServiceEdge('lambda', 'sqs')) warnings.push(issue('SQS_PRODUCER_MISSING', 'warning', 'SQS is present but no producer sends work to the queue.', 'Connect the API/backend Lambda to SQS when it needs to enqueue background work.'));
    if (!hasServiceEdge('sqs', 'lambda')) warnings.push(issue('SQS_CONSUMER_MISSING', 'warning', 'SQS is present but no Lambda consumer is connected.', 'Connect SQS to a worker Lambda using an event source mapping.'));
  }

  if (hasService('sns') && !hasServiceEdge('lambda', 'sns') && !hasServiceEdge('eventbridge', 'sns')) {
    warnings.push(issue('SNS_PUBLISHER_MISSING', 'warning', 'SNS is present but no service publishes notifications to it.', 'Connect a backend Lambda or EventBridge rule to SNS.'));
  }

  if (hasService('ses') && !hasServiceEdge('lambda', 'ses')) {
    warnings.push(issue('SES_SENDER_MISSING', 'warning', 'Amazon SES is present but no backend Lambda sends email through it.', 'Connect the application or reminder Lambda to Amazon SES. Keep email sending on the backend.'));
  }

  if (hasService('eventbridge')) {
    const hasPublisher = hasServiceEdge('lambda', 'eventbridge') || hasServiceEdge('mediaconvert', 'eventbridge');
    if (!hasPublisher) warnings.push(issue('EVENT_BUS_PUBLISHER_MISSING', 'warning', 'EventBridge is present but no application or AWS service event source is shown.', 'Connect the service that emits application events to the event bus.'));
    if (!hasServiceEdge('eventbridge', 'lambda') && !hasServiceEdge('eventbridge', 'sqs') && !hasServiceEdge('eventbridge', 'sns')) {
      warnings.push(issue('EVENT_BUS_TARGET_MISSING', 'warning', 'EventBridge has no target service.', 'Connect the event bus to a Lambda, SQS queue or SNS topic.'));
    }
  }

  if (hasService('stepfunctions')) {
    const incoming = edges.some(edge => nodes.find(node => node?.id === edge?.target)?.service === 'stepfunctions');
    const outgoing = edges.some(edge => nodes.find(node => node?.id === edge?.source)?.service === 'stepfunctions' && ['lambda', 'ecs', 'sqs'].includes(nodes.find(node => node?.id === edge?.target)?.service));
    if (!incoming || !outgoing) warnings.push(issue('STEP_FUNCTIONS_FLOW_INCOMPLETE', 'warning', 'Step Functions is present but its workflow entry or task targets are incomplete.', 'Show the backend starting the state machine and connect the state machine to its Lambda, ECS, or SQS tasks.'));
  }

  if (hasService('ecs')) {
    const hasImageSource = hasServiceEdge('ecr', 'ecs');
    if (!hasImageSource) infos.push(issue('ECS_IMAGE_SOURCE_REVIEW', 'info', 'ECS is shown without an Amazon ECR image source.', 'Confirm whether the container image is stored in ECR or another trusted registry. ECR is common but not mandatory.'));
    warnings.push(issue('ECS_NETWORKING_REVIEW', 'warning', 'ECS on Fargate requires task networking, subnets, security groups, task roles, and image-pull permissions.', 'Choose public/private subnet placement deliberately, keep tasks private when possible, and grant a least-privilege task role.'));
  }

  if (hasService('ecr') && !hasServiceEdge('ecr', 'ecs')) {
    warnings.push(issue('ECR_ECS_IMAGE_FLOW_MISSING', 'warning', 'ECR is present but no ECS service is shown as an image consumer.', 'Connect Amazon ECR → Amazon ECS to represent the container image used by the task or service.'));
  }

  if (hasService('elasticache')) {
    if (!hasServiceEdge('lambda', 'elasticache') && !hasServiceEdge('ecs', 'elasticache')) warnings.push(issue('ELASTICACHE_CLIENT_MISSING', 'warning', 'ElastiCache is present without an application compute connection.', 'Connect the Lambda or ECS workload that reads and writes cached data.'));
    warnings.push(issue('ELASTICACHE_NETWORKING_REVIEW', 'warning', 'ElastiCache data stores are normally accessed from within a VPC and require network and cache-invalidation design.', 'Plan subnets, security groups, encryption/authentication, TTLs, and cache invalidation before implementation.'));
  }

  if (hasService('opensearch')) {
    if (!hasServiceEdge('lambda', 'opensearch') && !hasServiceEdge('ecs', 'opensearch')) warnings.push(issue('OPENSEARCH_CLIENT_MISSING', 'warning', 'OpenSearch is present without an application search client connection.', 'Connect the backend that queries or updates the search index.'));
    warnings.push(issue('OPENSEARCH_OPERATIONS_REVIEW', 'warning', 'OpenSearch requires index lifecycle, source-data synchronization, access control, and often VPC design.', 'Define indexing, reindexing, retention, shard sizing, and how the search index stays synchronized with the system of record.'));
  }

  if (hasService('appsync')) {
    const dataSource = hasServiceEdge('appsync', 'lambda') || hasServiceEdge('appsync', 'dynamodb');
    if (!dataSource) warnings.push(issue('APPSYNC_DATA_SOURCE_MISSING', 'warning', 'AWS AppSync is present without a connected Lambda or DynamoDB data source.', 'Connect AppSync resolvers to a supported data source and define the GraphQL schema and authorization rules.'));
    infos.push(issue('APPSYNC_CLIENT_INTEGRATION_REVIEW', 'info', 'AppSync is a client-facing GraphQL endpoint; the browser/mobile client calls it directly.', 'Document GraphQL operations, authorization, resolver behavior and subscription authorization. Do not model CloudFront as an AppSync data source.'));
  }

  if (hasService('kinesis')) {
    const producer = hasServiceEdge('lambda', 'kinesis') || hasServiceEdge('ecs', 'kinesis');
    const consumer = hasServiceEdge('kinesis', 'lambda') || hasServiceEdge('kinesis', 'ecs');
    if (!producer) warnings.push(issue('KINESIS_PRODUCER_MISSING', 'warning', 'Kinesis Data Streams has no application producer.', 'Connect the Lambda or ECS producer that writes records to the stream.'));
    if (!consumer) warnings.push(issue('KINESIS_CONSUMER_MISSING', 'warning', 'Kinesis Data Streams has no stream consumer.', 'Connect a Lambda or ECS consumer and define checkpointing, retry and duplicate-processing behavior.'));
    warnings.push(issue('KINESIS_SHARD_CAPACITY_REVIEW', 'warning', 'Kinesis capacity and retention depend on ingestion rate, record size, consumers and retention settings.', 'Estimate records/second, average record size, retention period and consumer count before deployment.'));
  }

  if (hasService('mediaconvert')) {
    const jobStarter = hasServiceEdge('lambda', 'mediaconvert') || hasServiceEdge('ecs', 'mediaconvert');
    const inputBucket = hasServiceEdge('s3', 'mediaconvert') || hasServiceEdge('s3', 'lambda');
    const outputBucket = hasServiceEdge('mediaconvert', 's3');
    const completionRoute = hasServiceEdge('mediaconvert', 'eventbridge') && hasServiceEdge('eventbridge', 'lambda');
    if (!jobStarter) warnings.push(issue('MEDIACONVERT_JOB_STARTER_MISSING', 'warning', 'MediaConvert is present without backend job orchestration.', 'Connect Lambda or ECS to create jobs and handle job status events.'));
    if (!inputBucket || !outputBucket) warnings.push(issue('MEDIACONVERT_BUCKET_FLOW_INCOMPLETE', 'warning', 'MediaConvert needs an input media source and an output destination.', 'Show the S3 input object path and a separate S3 output destination.'));
    if (!completionRoute) warnings.push(issue('MEDIACONVERT_COMPLETION_ROUTE_MISSING', 'warning', 'MediaConvert job completion and failure events are not routed to a backend handler.', 'Connect MediaConvert → EventBridge → a Lambda status handler for COMPLETE, ERROR, and relevant status events.'));
    warnings.push(issue('MEDIACONVERT_JOB_CONFIGURATION_REVIEW', 'warning', 'MediaConvert is represented, but its job settings are not configured in this architecture.', 'Choose an output preset, codec/container, target resolutions, HLS/DASH packaging, an IAM service role, and failure-handling behavior before deployment.'));
  }

  if (hasService('textract')) {
    if (!hasServiceEdge('lambda', 'textract') && !hasServiceEdge('ecs', 'textract')) warnings.push(issue('TEXTRACT_BACKEND_MISSING', 'warning', 'Textract is present without a backend client.', 'Connect Lambda or ECS to start the Textract analysis request and process its result.'));
    if (!hasService('s3')) warnings.push(issue('TEXTRACT_DOCUMENT_SOURCE_MISSING', 'warning', 'Textract is present but no S3 document source is shown.', 'Add S3 for uploaded documents or clearly document another supported input source.'));
    warnings.push(issue('TEXTRACT_FEATURE_REVIEW', 'warning', 'Textract pricing and API choice depend on pages and selected analysis features.', 'Choose text detection, forms, tables or expense/document analysis explicitly and model page counts.'));
  }

  if (hasService('transcribe')) {
    const startsJob = hasServiceEdge('lambda', 'transcribe') || hasServiceEdge('ecs', 'transcribe');
    const inputAudio = hasServiceEdge('s3', 'transcribe');
    const outputTranscript = hasServiceEdge('transcribe', 's3');
    if (!startsJob) warnings.push(issue('TRANSCRIBE_JOB_STARTER_MISSING', 'warning', 'Transcribe is present without a backend job starter.', 'Connect Lambda or ECS to start jobs and process job status.'));
    if (!inputAudio) warnings.push(issue('TRANSCRIBE_AUDIO_SOURCE_MISSING', 'warning', 'Transcribe has no media/audio input source.', 'For batch jobs, connect the original S3 media object (including supported MP4 video) to Amazon Transcribe, or clearly define a streaming audio path.'));
    if (!outputTranscript) warnings.push(issue('TRANSCRIBE_OUTPUT_MISSING', 'warning', 'Transcribe has no transcript output destination.', 'Connect Amazon Transcribe to a dedicated S3 output bucket, or define another approved transcript persistence destination.'));
  }

  if (hasService('cognito') && !hasService('apigateway') && !hasService('cloudfront')) {
    infos.push(issue('AUTH_ENTRY_POINT_NOT_SHOWN', 'info', 'Amazon Cognito is present, but the frontend or API entry point is not shown.', 'Show how the client uses Cognito tokens when calling protected app features.'));
  }

  const status = errors.length ? 'invalid' : warnings.length ? 'review' : 'passed';
  return {
    status,
    errorCount: errors.length,
    warningCount: warnings.length,
    infoCount: infos.length,
    errors,
    warnings,
    infos
  };
}

/**
 * Sanitize model-suggested nodes and edges before normalization.
 * Semantic guardrails are reported by validateArchitecture after high-confidence repairs.
 */
export function sanitizeModelGraph(input = {}, { maxNodes = 12, maxEdges = MAX_EDGES } = {}) {
  const nodes = [];
  const seen = new Set();
  for (const item of Array.isArray(input.nodes) ? input.nodes : []) {
    if (!item || typeof item !== 'object' || nodes.length >= maxNodes) continue;
    const service = String(item.service || '').toLowerCase();
    if (!ALLOWED_SERVICES.has(service)) continue;
    let id = String(item.id || `node-${nodes.length + 1}`)
      .toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    if (!id) id = `node-${nodes.length + 1}`;
    const base = id;
    let suffix = 2;
    while (seen.has(id)) id = `${base}-${suffix++}`;
    seen.add(id);
    const node = {
      id,
      service,
      detail: String(item.detail || '').trim().slice(0, 500)
    };
    for (const key of ['name', 'displayName', 'title', 'role', 'purpose', 'description', 'why', 'notes', 'simplerAlternative']) {
      if (typeof item[key] === 'string') node[key] = item[key].trim().slice(0, key === 'notes' ? 700 : 220);
    }
    nodes.push(node);
  }

  const validIds = new Set(nodes.map(node => node.id));
  const edges = [];
  const edgeKeys = new Set();
  for (const item of Array.isArray(input.edges) ? input.edges : []) {
    if (!item || typeof item !== 'object') continue;
    const source = String(item.source || '');
    const target = String(item.target || '');
    if (!validIds.has(source) || !validIds.has(target) || source === target) continue;
    const key = `${source}->${target}`;
    if (edgeKeys.has(key) || edges.length >= maxEdges) continue;
    edgeKeys.add(key);
    const edge = {
      id: `edge-${edges.length + 1}`,
      source,
      target,
      label: String(item.label || '').trim().slice(0, 70)
    };
    for (const key of ['whatMoves', 'why', 'setup', 'simpleAlternative']) {
      if (typeof item[key] === 'string') edge[key] = item[key].trim().slice(0, 700);
    }
    edges.push(edge);
  }
  return { nodes, edges };
}
