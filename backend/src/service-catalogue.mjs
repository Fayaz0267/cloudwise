/**
 * Reviewed CloudWise AWS service catalogue.
 * This is the source of truth for the model allow-list and the capability
 * guidance injected into Bedrock. Pricing support is tracked separately:
 * an unsupported price formula must never stop a technically valid design.
 */
export const SERVICE_CATALOGUE = Object.freeze({
  cloudfront: {
    name: 'Amazon CloudFront', category: 'delivery',
    useWhen: 'A public web app benefits from edge delivery, caching, or a single entry point for static assets and API routes.',
    avoidWhen: 'A private prototype or managed frontend host already meets delivery needs.',
    connections: 'CloudFront may use S3 as a private static origin and may route /api requests to API Gateway. Do not imply that CloudFront is required for AppSync clients.',
    complexity: 'low-to-medium', pricing: 'partial-global-edge'
  },
  s3: {
    name: 'Amazon S3', category: 'storage',
    useWhen: 'Static frontend assets, user-uploaded files, documents, media, or job input/output objects must be stored.',
    avoidWhen: 'The app stores only small structured records that belong in its database.',
    connections: 'Can be an origin for CloudFront, a file source for Lambda or AI/document/media services, and an output destination for processing jobs.',
    complexity: 'low', pricing: 'partial-storage-only'
  },
  apigateway: {
    name: 'Amazon API Gateway', category: 'api',
    useWhen: 'The app needs a managed HTTPS HTTP API in front of Lambda or another supported backend.',
    avoidWhen: 'AppSync is a better direct GraphQL API fit, or the app has no custom backend API.',
    connections: 'Normally API Gateway -> Lambda. Connect a Cognito/JWT authorizer when sign-in is required.',
    complexity: 'low-to-medium', pricing: 'supported-http-api-only'
  },
  lambda: {
    name: 'AWS Lambda', category: 'compute',
    useWhen: 'Short-lived request handlers, event handlers, scheduled workers, or bounded background processing are required.',
    avoidWhen: 'The app needs a continuously running process, custom container runtime, or long-running workload better suited to ECS/Fargate.',
    connections: 'May connect to databases, queues, model APIs, notification services, schedulers, and processing services. Give distinct functions distinct roles when triggers or permissions differ.',
    complexity: 'low-to-medium', pricing: 'supported-requests-and-compute'
  },
  dynamodb: {
    name: 'Amazon DynamoDB', category: 'database',
    useWhen: 'The data model has predictable key-based access patterns and flexible records.',
    avoidWhen: 'The product depends on relational joins, referential constraints, or complex multi-record SQL transactions.',
    connections: 'Application Lambda or ECS accesses the table. Define partition/sort keys and indexes from access patterns.',
    complexity: 'medium', pricing: 'supported-on-demand-basics'
  },
  cognito: {
    name: 'Amazon Cognito User Pools', category: 'identity',
    useWhen: 'Users explicitly need accounts, sign-in, identity federation, or managed authentication.',
    avoidWhen: 'The app is public, has no private user data, or guest contact is sufficient.',
    connections: 'The client obtains tokens from Cognito and presents them to an API authorizer; Cognito does not push tokens into API Gateway.',
    complexity: 'medium', pricing: 'excluded-plan-and-allowance-dependent'
  },
  bedrock: {
    name: 'Amazon Bedrock', category: 'ai',
    useWhen: 'Generative AI, summarization, question answering, or model inference is a core product capability.',
    avoidWhen: 'Rules, search, or ordinary application code satisfy the requirement.',
    connections: 'Only trusted backend compute invokes Bedrock. Never expose model credentials in browser code.',
    complexity: 'medium', pricing: 'excluded-token-model-dependent'
  },
  sqs: {
    name: 'Amazon SQS', category: 'messaging',
    useWhen: 'Work needs buffering, retries, back-pressure, or independently scaled consumers.',
    avoidWhen: 'A short synchronous call or EventBridge event routing already meets the requirement.',
    connections: 'A producer sends messages to SQS; a worker consumes them. Configure visibility timeout and a dead-letter queue.',
    complexity: 'medium', pricing: 'excluded'
  },
  sns: {
    name: 'Amazon SNS', category: 'messaging',
    useWhen: 'One published notification must fan out to multiple subscribers, or SMS/push endpoint delivery is needed.',
    avoidWhen: 'The only channel is transactional email; use SES directly instead.',
    connections: 'Backend publishes to a topic; confirmed subscribers receive endpoint-specific deliveries.',
    complexity: 'low-to-medium', pricing: 'supported-with-endpoint-selection'
  },
  ses: {
    name: 'Amazon SES', category: 'messaging',
    useWhen: 'The application sends transactional or product-generated email.',
    avoidWhen: 'No application-generated email is required, or push/SMS fan-out is the actual need.',
    connections: 'A backend sender calls SES. Verify sender identity and check sandbox/production sending status.',
    complexity: 'low-to-medium', pricing: 'supported-plan-selection-required'
  },
  eventbridge: {
    name: 'Amazon EventBridge', category: 'events',
    useWhen: 'Multiple consumers need to react to application events through rules and event routing.',
    avoidWhen: 'A single direct call or a time-based trigger is enough; use Scheduler for time-based triggers.',
    connections: 'A producer publishes a structured event to an event bus; rules route it to supported targets.',
    complexity: 'medium', pricing: 'excluded'
  },
  scheduler: {
    name: 'Amazon EventBridge Scheduler', category: 'events',
    useWhen: 'A one-time or recurring action must occur at a specified future time, such as a task due date.',
    avoidWhen: 'The app only reacts to immediate events or needs a durable work queue rather than a timer.',
    connections: 'The application backend creates/updates schedules; Scheduler invokes a dedicated target such as a reminder Lambda.',
    complexity: 'medium', pricing: 'excluded-sku-unresolved'
  },
  rds: {
    name: 'Amazon RDS', category: 'database',
    useWhen: 'Relational joins, SQL constraints, or multi-record ACID transactions are central requirements.',
    avoidWhen: 'A simple key-based data model works with DynamoDB; a continuously running DB would be unnecessary baseline cost.',
    connections: 'Backend connects through private networking and security groups. Consider connection pooling/proxy for Lambda concurrency.',
    complexity: 'high', pricing: 'excluded'
  },
  stepfunctions: {
    name: 'AWS Step Functions', category: 'orchestration',
    useWhen: 'A multi-stage, branching, approval, wait-state, or long-running workflow needs durable state and retry logic.',
    avoidWhen: 'A simple two-step request can be handled by direct Lambda calls or a queue.',
    connections: 'Backend starts a state machine; workflow states invoke Lambda, ECS, or supported service integrations.',
    complexity: 'medium-to-high', pricing: 'excluded'
  },
  ecs: {
    name: 'Amazon ECS on AWS Fargate', category: 'compute',
    useWhen: 'Docker containers, custom runtimes, long-running processes, or container-based microservices are explicit requirements.',
    avoidWhen: 'The workload fits short event-driven Lambda functions.',
    connections: 'API Gateway or Step Functions may invoke ECS tasks; ECR can provide private container images.',
    complexity: 'high', pricing: 'excluded'
  },
  ecr: {
    name: 'Amazon ECR', category: 'deployment',
    useWhen: 'A private AWS-native container image registry is required for ECS/Fargate deployments.',
    avoidWhen: 'No container workload exists or a trusted external registry is deliberately used.',
    connections: 'ECS task execution role pulls immutable image tags/digests from ECR.',
    complexity: 'low-to-medium', pricing: 'excluded'
  },
  elasticache: {
    name: 'Amazon ElastiCache', category: 'database',
    useWhen: 'Repeated hot reads, session storage, or strict low-latency cache behavior justifies a separate in-memory layer.',
    avoidWhen: 'Database latency/load is acceptable or cache invalidation would add unnecessary complexity.',
    connections: 'Lambda/ECS connects through compatible VPC networking; the durable source of truth remains the database.',
    complexity: 'high', pricing: 'excluded'
  },
  opensearch: {
    name: 'Amazon OpenSearch Service', category: 'search',
    useWhen: 'Full-text, relevance-ranked, faceted, or log/document search exceeds database query capabilities.',
    avoidWhen: 'Simple exact filters, small catalogues, or database indexes are sufficient.',
    connections: 'Backend queries or updates the search index; the primary DB/S3 remains the source of truth.',
    complexity: 'high', pricing: 'excluded'
  },
  appsync: {
    name: 'AWS AppSync', category: 'api-realtime',
    useWhen: 'The client needs a managed GraphQL API, GraphQL subscriptions, or synchronized real-time data across clients.',
    avoidWhen: 'A straightforward REST/HTTP API is enough or real-time behavior is not required.',
    connections: 'AppSync resolvers connect to DynamoDB or Lambda data sources. Clients call the GraphQL endpoint and may use subscriptions for updates.',
    complexity: 'medium', pricing: 'excluded'
  },
  kinesis: {
    name: 'Amazon Kinesis Data Streams', category: 'streaming',
    useWhen: 'The product ingests ordered, continuous event streams such as telemetry, clickstreams, or device events for near-real-time consumers.',
    avoidWhen: 'The need is simple background jobs (SQS) or event routing (EventBridge) rather than a retained stream.',
    connections: 'Lambda/ECS producers write records to the stream; Lambda/ECS consumers read shards/records and process them.',
    complexity: 'high', pricing: 'excluded'
  },
  mediaconvert: {
    name: 'AWS Elemental MediaConvert', category: 'media-processing',
    useWhen: 'Uploaded video needs managed transcoding, format conversion, thumbnails, or adaptive-bitrate output.',
    avoidWhen: 'The product only stores or plays existing files and does not transform video.',
    connections: 'S3 stores input/output media; backend Lambda creates MediaConvert jobs and configures an output destination.',
    complexity: 'high', pricing: 'excluded'
  },
  textract: {
    name: 'Amazon Textract', category: 'document-ai',
    useWhen: 'The app must extract text, tables, forms, or key-value fields from scanned documents and images.',
    avoidWhen: 'Simple text uploads or metadata storage are enough; no document understanding is required.',
    connections: 'Documents are stored in S3; backend Lambda starts synchronous/asynchronous Textract analysis and handles results.',
    complexity: 'medium-to-high', pricing: 'excluded-page-and-feature-dependent'
  },
  transcribe: {
    name: 'Amazon Transcribe', category: 'speech-ai',
    useWhen: 'The app converts recorded or streamed audio into text, captions, or transcripts.',
    avoidWhen: 'No speech recognition is required or a simple text input is sufficient.',
    connections: 'S3 stores audio input and transcripts; backend Lambda starts and tracks Transcribe jobs.',
    complexity: 'medium', pricing: 'excluded-language-and-mode-dependent'
  }
});

export const ALLOWED_SERVICE_KEYS = Object.freeze(Object.keys(SERVICE_CATALOGUE));
export const ALLOWED_SERVICE_SET = new Set(ALLOWED_SERVICE_KEYS);

export function buildServiceCataloguePrompt() {
  return ALLOWED_SERVICE_KEYS.map(key => {
    const service = SERVICE_CATALOGUE[key];
    return `- ${key} — ${service.name} [${service.category}; complexity ${service.complexity}]: USE WHEN ${service.useWhen} AVOID WHEN ${service.avoidWhen} CONNECTION GUIDANCE ${service.connections}`;
  }).join('\n');
}

export function getServiceCatalogueEntry(key) {
  return SERVICE_CATALOGUE[String(key || '').toLowerCase()] || null;
}
