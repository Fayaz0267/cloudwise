const NODE_ROLE_BY_ID = {
  frontend: 'Static web delivery',
  'static-assets': 'Frontend asset bucket',
  'user-uploads': 'User upload bucket',
  storage: 'User upload bucket',
  api: 'Application API entry point',
  logic: 'Application API Lambda',
  'app-api-handler': 'Application API Lambda',
  'reminder-worker': 'Reminder worker Lambda',
  'event-scheduler': 'Reminder schedule',
  schedule: 'Reminder schedule',
  'email-delivery': 'Transactional email delivery',
  'notification-topic': 'Notification fan-out',
  data: 'Application database',
  'app-data': 'Application database',
  auth: 'User identity provider',
  'user-identity': 'User identity provider',
  ai: 'Generative AI integration',
  'foundation-model': 'Generative AI integration',
  workflow: 'Workflow state machine',
  containers: 'Container application service',
  'container-registry': 'Container image registry',
  cache: 'Application cache',
  search: 'Search index'
};

const NODE_NOTES = {
  cloudfront: 'For an S3 origin, keep the bucket private and use CloudFront Origin Access Control (OAC). If CloudFront also routes /api, use a separate behavior and disable inappropriate caching for dynamic API responses.',
  s3: 'Keep frontend assets and user uploads logically separate. Use a private bucket, least-privilege bucket policies, encryption, and lifecycle rules where appropriate. For uploads, consider short-lived pre-signed URLs rather than proxying large files through Lambda.',
  apigateway: 'Define routes and request/response contracts. Attach a Cognito/JWT authorizer when sign-in is required, configure throttling, and avoid caching user-specific responses.',
  lambda: 'Use a separate function only when the trigger, permissions, scaling, timeout, or release cycle needs to differ. Give each function a least-privilege execution role and configure timeouts, retries, and logs.',
  dynamodb: 'Define access patterns before choosing partition and sort keys. Add indexes only for real query needs, and scope the Lambda role to the required table actions.',
  rds: 'Place the database in private subnets, restrict its security group to the application function, enable backups, and confirm connection management. Relational workloads may justify this extra networking complexity.',
  cognito: 'Use a JWT/API authorizer so the backend validates tokens on every protected route. Never trust a user ID supplied only in the request body.',
  bedrock: 'Invoke the model only from backend code. Restrict the IAM role to the required model/inference profile, set quotas and token limits, and avoid sending unnecessary sensitive data.',
  scheduler: 'The application backend creates, updates, and deletes schedules as due dates change. Configure a Scheduler execution role for the target, retries and a dead-letter queue where needed, and delete obsolete one-time schedules.',
  sns: 'Use SNS when one message should fan out to multiple subscribers or an SMS/push-style channel is required. Confirm subscriptions and handle delivery failures. If the only channel is email, direct Lambda-to-SES is usually simpler.',
  ses: 'Verify the sender identity, check whether the account is in the SES sandbox, handle bounces/complaints, and keep sending permissions limited to the intended identity.',
  sqs: 'Use SQS when work should be decoupled, buffered, retried, or processed asynchronously. Configure a visibility timeout, retry policy, and dead-letter queue; avoid adding it for a simple short request with no queueing need.',
  eventbridge: 'Define a clear event schema and rule filters. Use EventBridge for event routing; use EventBridge Scheduler when the requirement is to run at a future time.',
  stepfunctions: 'Model the state machine as explicit states with bounded retries, timeouts, catches, and failure handling. Use execution history for diagnosis, and avoid passing large or sensitive payloads through state input.',
  ecs: 'For Fargate tasks, define CPU/memory, task and execution roles, health checks, logs, private networking, service autoscaling, and deployment strategy. Keep tasks stateless where possible.',
  ecr: 'Use immutable image tags or digests, scan images, expire old images with lifecycle rules, and grant the ECS task execution role pull access to only the required repository.',
  elasticache: 'Plan VPC subnet groups, security groups, encryption in transit/at rest, authentication, TTLs, invalidation, and behavior during cache misses or cluster failure. Keep the durable source of truth in the database.',
  opensearch: 'Design index mappings, analyzers, document IDs, ingestion/update/delete flows, snapshots, access policies, VPC access, shard sizing, and reindex strategy. Keep the primary database or S3 dataset as the source of truth.',
  appsync: 'Define the GraphQL schema, resolver data sources, authorization mode, query/mutation contracts and subscription authorization. Clients call the AppSync endpoint directly; do not route tokens or private data through an untrusted layer.',
  kinesis: 'Estimate records per second, average record size, retention and consumer count. Configure partition keys, shard/on-demand capacity, checkpointing and idempotent consumers.',
  mediaconvert: 'Define input/output S3 paths, job role, output presets, codecs, resolutions, captions and job completion/failure notifications. Keep source uploads separate from generated outputs.',
  textract: 'Choose the correct API for text, forms, tables or expense/document analysis. For asynchronous work, manage job tokens, result retrieval, page counts and S3 permissions.',
  transcribe: 'Choose language, media format, sample rate, vocabulary and batch/streaming mode. Track job status and persist transcript output with access controls.'
};

const SIMPLER_OPTIONS = {
  cloudfront: 'For a private prototype, you can postpone a dedicated CloudFront distribution and use a managed frontend host. Add CloudFront when you need edge delivery, a custom origin setup, or one entry point for web and API routes.',
  s3: 'Keep the frontend bucket if this is a static web app. If the app platform already hosts the frontend, this S3 bucket may be unnecessary; user uploads should be a separate bucket or isolated prefix.',
  apigateway: 'For a very small prototype, a single managed application backend can combine API routing and compute. Keep API Gateway when you want a managed HTTP API in front of Lambda.',
  lambda: 'Avoid splitting a small backend into many Lambdas without a reason. Start with one API handler; split workers when their event trigger, permissions, timeout, or scaling needs differ.',
  dynamodb: 'DynamoDB is a good fit for known key-based access patterns. Consider RDS when the app depends on relational joins, complex transactions, or SQL reporting.',
  rds: 'If the data is simple and key/value access is enough, DynamoDB can reduce database administration. Do not switch if relational transactions and queries are central to the product.',
  cognito: 'Authentication can be postponed for a public demo with no private user data. For a real app with accounts, use a managed identity service rather than storing passwords yourself.',
  bedrock: 'Remove Bedrock entirely if generative AI is not a core feature. A rules-based or ordinary application response is cheaper and simpler when it meets the requirement.',
  scheduler: 'Remove Scheduler if the app has no future-time or recurring trigger. A simple periodic system-wide task may use a recurring schedule, while user-specific due dates need explicit schedule lifecycle management.',
  sns: 'If the only requirement is one-to-one email, use Lambda → SES and remove SNS. Keep SNS when multiple subscribers or an SMS/push fan-out is genuinely needed.',
  ses: 'Remove SES if the app does not send application-generated email. If it only sends email, SES can replace an unnecessary SNS notification hop.',
  sqs: 'For short, reliable work that can run within the request lifecycle, direct Lambda invocation may be simpler. Keep SQS when buffering, retries, or independent consumers matter.',
  eventbridge: 'If there is only one direct event consumer, a direct service integration may be simpler. Do not confuse event routing with time-based scheduling.',
  stepfunctions: 'For a short, fixed sequence with no branching or durable state, direct Lambda calls or a simple queue may be easier. Keep Step Functions when workflow state, retries, waits, branching, or audit history matter.',
  ecs: 'If the workload fits short event-driven functions, Lambda may be cheaper and simpler. Choose ECS/Fargate when containers, long-running processes, custom runtimes, or persistent service processes are real requirements.',
  ecr: 'A trusted external container registry can work. Keep ECR when private AWS-native image storage, IAM integration, and lifecycle management are useful.',
  elasticache: 'Remove the cache if database latency and load are already acceptable. Caching adds invalidation, memory sizing, VPC access and a second data representation to maintain.',
  opensearch: 'For small catalogues or simple exact filters, use database indexes or a simpler search feature first. OpenSearch adds index synchronization, capacity planning and its own cost baseline.',
  appsync: 'For a simple REST CRUD API without subscriptions, API Gateway plus Lambda is usually easier to understand and may be sufficient.',
  kinesis: 'For ordinary background jobs, use SQS; for routing discrete application events, use EventBridge. Kinesis is for retained ordered streams and adds throughput/consumer design.',
  mediaconvert: 'If users only upload and play original files, S3 storage and a playback/CDN strategy may be enough. Do not transcode unless output formats or device compatibility require it.',
  textract: 'If users upload already-searchable PDFs or typed text, store and process the text directly. Use Textract when scanned pages or form/table extraction require OCR.',
  transcribe: 'If users can type text or upload an existing transcript, avoid speech recognition. Use Transcribe only when audio-to-text is a real capability.'
};

const EDGE_GUIDANCE = {
  'cloudfront->s3': {
    title: 'Website origin: CloudFront → Amazon S3',
    whatMoves: 'CloudFront requests static HTML, CSS, JavaScript, images, and other frontend assets from the S3 origin when they are not already cached at the edge.',
    why: 'S3 stores the built website files; CloudFront delivers them to visitors with caching and edge locations.',
    setup: 'Keep the bucket private and configure Origin Access Control (OAC). Set cache policies for versioned static assets and invalidate or version files when deploying.'
  },
  'cloudfront->apigateway': {
    title: 'API routing: CloudFront → API Gateway',
    whatMoves: 'Dynamic HTTPS API requests, headers, query parameters, and request bodies are forwarded to the API origin.',
    why: 'CloudFront can provide one public entry point for the site and its API while API Gateway handles API routes and backend integration.',
    setup: 'Create a separate /api behavior with the correct origin, forward only required headers/cookies/query strings, and disable caching for user-specific or mutation routes unless deliberately designed.'
  },
  'apigateway->lambda': {
    title: 'Backend invocation: API Gateway → AWS Lambda',
    whatMoves: 'API Gateway passes the HTTP method, path, headers, authorizer context, and request body in the Lambda event. Lambda returns a status code, headers, and response body.',
    why: 'API Gateway provides the managed HTTPS API surface; Lambda runs the application code only when requests arrive.',
    setup: 'Grant API Gateway permission to invoke the function. Validate inputs, handle errors, set timeouts, and keep secrets out of source code.'
  },
  'lambda->dynamodb': {
    title: 'Data access: AWS Lambda → DynamoDB',
    whatMoves: 'The function sends signed DynamoDB API operations such as GetItem, Query, PutItem, UpdateItem, or DeleteItem.',
    why: 'Lambda contains the application rules; DynamoDB persists the users, tasks, registrations, or other records the app manages.',
    setup: 'Define access patterns and keys first. Give the function only the required table-level actions and avoid broad wildcard permissions.'
  },
  'lambda->rds': {
    title: 'Relational data access: AWS Lambda → Amazon RDS',
    whatMoves: 'The function sends SQL queries or transactions over a database connection to the relational database.',
    why: 'Lambda runs the application logic; RDS stores relational records and enforces SQL transactions and relationships.',
    setup: 'Place RDS in private subnets, allow inbound database traffic only from the application security group, and manage connection reuse or RDS Proxy for bursty Lambda workloads.'
  },
  'cognito->apigateway': {
    title: 'Identity validation: Amazon Cognito → API Gateway',
    whatMoves: 'Cognito issues signed identity/access tokens after sign-in. The client presents the token in the Authorization header; API Gateway validates it with an authorizer.',
    why: 'This connection represents the trust relationship that protects private API routes. It is not a server push from Cognito into API Gateway.',
    setup: 'Configure the correct user pool or JWT issuer, audience/client ID, token type, and scopes. The backend must still enforce ownership and authorization for each record.'
  },
  'lambda->s3': {
    title: 'Object access: AWS Lambda → Amazon S3',
    whatMoves: 'The function sends S3 API requests to create, read, or delete objects, or generates a short-lived pre-signed URL for direct browser upload/download.',
    why: 'S3 stores user files; Lambda checks authorization and decides which object key the user may access.',
    setup: 'Keep the bucket private, use unique object keys, validate file type/size, and scope the Lambda role to the required bucket and prefix.'
  },
  'lambda->bedrock': {
    title: 'Model inference: AWS Lambda → Amazon Bedrock',
    whatMoves: 'Lambda sends a prompt or structured request to a model/inference profile and receives generated text or structured model output.',
    why: 'The backend protects credentials, applies business rules, and controls which user requests can consume model tokens.',
    setup: 'Never call Bedrock directly from browser code. Restrict bedrock:InvokeModel to the required model/profile, enforce input/output limits, and record token usage.'
  },
  'lambda->scheduler': {
    title: 'Create a timed job: AWS Lambda → EventBridge Scheduler',
    whatMoves: 'The application function calls the Scheduler API with a schedule time, target, payload, execution role, and retry/deletion settings.',
    why: 'The API handler knows when a user creates or changes a due date; Scheduler stores the future trigger and invokes the worker later.',
    setup: 'Give the API function permission to create/update/delete only the intended schedule group. Ensure schedule changes and cancellations are handled when the underlying task changes.'
  },
  'scheduler->lambda': {
    title: 'Timed invocation: EventBridge Scheduler → Reminder Lambda',
    whatMoves: 'At the scheduled time, Scheduler invokes the target Lambda with the reminder payload.',
    why: 'Scheduler handles the clock; the separate Lambda performs the reminder work. This keeps waiting time outside an always-running function.',
    setup: 'Configure Scheduler’s execution role to invoke only this worker. Add retry and dead-letter handling, make the worker idempotent, and check that the task is still due before sending.'
  },
  'lambda->ses': {
    title: 'Email delivery: AWS Lambda → Amazon SES',
    whatMoves: 'Lambda calls SES with the verified sender, recipient, subject, and message content to send a transactional email.',
    why: 'Lambda decides what message should be sent; SES handles email delivery.',
    setup: 'Verify the sender/domain, check sandbox restrictions, handle bounces and complaints, and restrict sending permissions to the required identity.'
  },
  'lambda->sns': {
    title: 'Notification publishing: AWS Lambda → Amazon SNS',
    whatMoves: 'Lambda publishes a message to an SNS topic. SNS delivers it to confirmed subscribers such as SMS endpoints or other supported consumers.',
    why: 'Lambda decides when a notification is needed; SNS fans one published message out to subscribed destinations.',
    setup: 'Confirm topic subscriptions and delivery protocols. For email-only transactional messages, direct Lambda → SES is usually simpler.'
  },
  'lambda->sqs': {
    title: 'Queue a background job: AWS Lambda → Amazon SQS',
    whatMoves: 'The function sends a message containing a job payload to an SQS queue for later processing.',
    why: 'The queue separates request handling from slower or retryable background work and absorbs bursts.',
    setup: 'Set visibility timeout and retention, configure a dead-letter queue, make consumers idempotent, and monitor age-of-oldest-message.'
  },
  'sqs->lambda': {
    title: 'Process queued work: Amazon SQS → AWS Lambda',
    whatMoves: 'Lambda polls messages through an event source mapping and receives batches to process.',
    why: 'SQS retains work until a worker can process it, while Lambda scales consumers based on queue activity.',
    setup: 'Set batch size and visibility timeout carefully, handle partial batch failures, and configure a dead-letter queue for repeated failures.'
  },
  'lambda->eventbridge': {
    title: 'Publish an application event: AWS Lambda → EventBridge',
    whatMoves: 'The function publishes a structured event with a source, detail type, and payload to an EventBridge event bus.',
    why: 'EventBridge routes application events to matching consumers without tightly coupling the producer to each target.',
    setup: 'Version the event schema, use narrow rule patterns, and configure permissions and failure handling for each target.'
  },
  'eventbridge->lambda': {
    title: 'Event target: Amazon EventBridge → AWS Lambda',
    whatMoves: 'When an event matches a rule, EventBridge invokes the target Lambda with the event payload.',
    why: 'EventBridge handles routing; Lambda performs the reaction to that event.',
    setup: 'Keep rule patterns specific, grant EventBridge invoke permission, and configure retries/dead-letter handling where appropriate.'
  },
  'scheduler->sns': {
    title: 'Scheduled notification: EventBridge Scheduler → Amazon SNS',
    whatMoves: 'At the scheduled time, Scheduler publishes the configured payload to the SNS topic.',
    why: 'This direct target is useful for simple notifications that do not need custom application processing first.',
    setup: 'Use a Scheduler execution role allowed to publish to the topic. Add a Lambda worker instead when you must check current task state, preferences, or business rules before delivery.'
  },
  'lambda->stepfunctions': {
    title: 'Start workflow: AWS Lambda → AWS Step Functions',
    whatMoves: 'The backend starts a state machine execution and passes a bounded business payload or reference ID.',
    why: 'The request handler starts the process while Step Functions manages the multi-step sequence, branching, retries and execution history.',
    setup: 'Use StartExecution with an idempotency strategy, keep payloads small, and give the Lambda role permission only for the intended state machine.'
  },
  'stepfunctions->lambda': {
    title: 'Workflow task: AWS Step Functions → AWS Lambda',
    whatMoves: 'A state-machine task invokes a Lambda function with the current workflow state or a reference to the business record.',
    why: 'Step Functions controls the sequence and retry policy; Lambda performs one bounded unit of work.',
    setup: 'Set timeouts, retry/catch behavior and idempotency. Avoid retrying non-idempotent side effects without a deduplication key.'
  },
  'stepfunctions->ecs': {
    title: 'Container workflow task: AWS Step Functions → Amazon ECS',
    whatMoves: 'Step Functions starts or waits for an ECS task and tracks the integration result.',
    why: 'This suits a workflow step that needs a container runtime or longer-running processing than a short Lambda function.',
    setup: 'Define task overrides, networking, task roles, timeout behavior, and how Step Functions observes task completion.'
  },
  'ecr->ecs': {
    title: 'Container image source: Amazon ECR → Amazon ECS',
    whatMoves: 'ECS/Fargate pulls the selected container image by repository and tag or digest when a task is deployed or starts.',
    why: 'ECR stores the image artifact; ECS runs it as a task or service.',
    setup: 'Use immutable image digests for releases, scan images, and grant the task execution role least-privilege image-pull access.'
  },
  'lambda->elasticache': {
    title: 'Cache access: AWS Lambda → Amazon ElastiCache',
    whatMoves: 'The backend reads or writes a cache key and value using the cache engine protocol.',
    why: 'The application can reuse frequently accessed data without repeating a more expensive database or computation step.',
    setup: 'Place the function and cache in compatible VPC networking, define TTLs and invalidation, and treat cache data as disposable.'
  },
  'ecs->elasticache': {
    title: 'Container cache access: Amazon ECS → Amazon ElastiCache',
    whatMoves: 'The containerized application reads or writes cached values over the private network.',
    why: 'ElastiCache reduces repeated database reads or expensive computation for hot data.',
    setup: 'Use private subnets and security-group rules limited to the ECS task security group; define TTL and failure fallback behavior.'
  },
  'lambda->opensearch': {
    title: 'Search query/index update: AWS Lambda → OpenSearch',
    whatMoves: 'The backend sends a search query or index/update/delete request to the OpenSearch domain or collection.',
    why: 'The backend provides the application interface while OpenSearch handles relevance-oriented search and indexing.',
    setup: 'Restrict access to the backend role, keep the index synchronized with the source of truth, and protect the domain/collection endpoint.'
  },
  'ecs->opensearch': {
    title: 'Container search access: Amazon ECS → OpenSearch',
    whatMoves: 'The containerized service sends queries or indexing requests to OpenSearch.',
    why: 'The application service owns product logic; OpenSearch provides a dedicated search index.',
    setup: 'Use private connectivity and service-specific access policies; define index lifecycle and reindex procedures.'
  },
  'appsync->lambda': {
    title: 'GraphQL resolver: AWS AppSync → AWS Lambda',
    whatMoves: 'AppSync passes the GraphQL operation, arguments and identity context to a Lambda resolver and returns the resolver result to the client.',
    why: 'AppSync exposes the GraphQL API and manages subscriptions; Lambda runs custom business logic for a resolver.',
    setup: 'Define schema and resolver contracts, least-privilege invoke permissions, authorization rules and subscription filtering.'
  },
  'appsync->dynamodb': {
    title: 'GraphQL data source: AWS AppSync → Amazon DynamoDB',
    whatMoves: 'A GraphQL resolver reads or writes the requested DynamoDB item through the configured data source/resolver mapping.',
    why: 'AppSync handles the GraphQL API surface while DynamoDB persists the application records.',
    setup: 'Define key access patterns, resolver request/response mapping and authorization so users can access only their records.'
  },
  'lambda->kinesis': {
    title: 'Stream producer: AWS Lambda → Kinesis Data Streams',
    whatMoves: 'The producer writes a record with a partition key and payload to the stream.',
    why: 'Kinesis retains ordered records for independent consumers and near-real-time processing.',
    setup: 'Choose partition keys to distribute traffic, estimate throughput and make producer retries idempotent.'
  },
  'kinesis->lambda': {
    title: 'Stream consumer: Kinesis Data Streams → AWS Lambda',
    whatMoves: 'Lambda receives batches of stream records through an event source mapping and checkpoints processed sequence positions.',
    why: 'Kinesis retains the stream while Lambda independently processes new records.',
    setup: 'Tune batch size, parallelization, retry age and failure destinations; make consumers idempotent because records may be retried.'
  },
  'lambda->mediaconvert': {
    title: 'Create transcode job: AWS Lambda → MediaConvert',
    whatMoves: 'The backend submits a job with input object, output destination and a selected transcoding preset.',
    why: 'Lambda handles the product workflow while MediaConvert performs managed video transcoding.',
    setup: 'Use a dedicated MediaConvert job role and validate input/output paths, presets and completion handling.'
  },
  's3->mediaconvert': {
    title: 'Video input: Amazon S3 → MediaConvert',
    whatMoves: 'MediaConvert reads the uploaded source video from the S3 input object.',
    why: 'S3 stores uploaded source media while MediaConvert transforms it into delivery-ready renditions.',
    setup: 'Restrict the job role to the intended input prefix and validate object type/size before starting the job.'
  },
  'mediaconvert->s3': {
    title: 'Transcoded output: MediaConvert → Amazon S3',
    whatMoves: 'MediaConvert writes the generated video renditions, thumbnails or manifests to the output bucket/prefix.',
    why: 'S3 stores the processed outputs for later delivery through a CDN or application download flow.',
    setup: 'Use a separate output prefix/bucket, lifecycle rules and access controls; do not overwrite source uploads unintentionally.'
  },
  'mediaconvert->eventbridge': {
    title: 'Job-state events: MediaConvert → Amazon EventBridge',
    whatMoves: 'MediaConvert emits durable job-state events such as PROGRESSING, COMPLETE, CANCELED and ERROR to the default EventBridge event bus.',
    why: 'The application can react to successful output creation or processing failures without polling MediaConvert continuously.',
    setup: 'Create an event rule for source aws.mediaconvert and detail-type MediaConvert Job State Change. Route only the needed states to a Lambda target and configure retry/dead-letter handling.'
  },
  'lambda->textract': {
    title: 'Start document analysis: AWS Lambda → Amazon Textract',
    whatMoves: 'The backend submits a document reference and selected text/form/table analysis operation to Textract.',
    why: 'Lambda handles validation and business rules while Textract performs OCR and document structure extraction.',
    setup: 'Choose sync vs async APIs based on document size and processing duration; track job IDs and page-based charges.'
  },
  's3->textract': {
    title: 'Document source: Amazon S3 → Textract',
    whatMoves: 'Textract reads the uploaded document object from the S3 bucket/prefix.',
    why: 'S3 stores source documents while Textract extracts text, forms or tables.',
    setup: 'Restrict Textract access to the intended bucket/prefix and keep original files protected with encryption and access controls.'
  },
  'lambda->transcribe': {
    title: 'Start transcription: AWS Lambda → Amazon Transcribe',
    whatMoves: 'The backend submits the audio object location and transcription settings to Transcribe.',
    why: 'Lambda handles the application request while Transcribe converts the audio into text.',
    setup: 'Validate media format, language, sample rate, object access and job-idempotency before starting transcription.'
  },
  's3->transcribe': {
    title: 'Media input: Amazon S3 → Transcribe',
    whatMoves: 'Transcribe reads the uploaded media object from S3 as the source for a batch transcription job. Supported formats include MP4 video as well as common audio formats.',
    why: 'S3 stores the original media while Transcribe processes its audio track into text.',
    setup: 'Keep input objects private, confirm the media format/language, and grant the job access only to the expected prefix.'
  },
  'transcribe->s3': {
    title: 'Transcript output: Amazon Transcribe → Amazon S3',
    whatMoves: 'Transcribe writes the transcript result to the configured S3 output location.',
    why: 'S3 provides durable storage for transcripts that the application can index or display.',
    setup: 'Apply retention and access policy to transcripts because they may contain sensitive spoken information.'
  }
};

function nodeRole(node, catalog) {
  const explicit = node.role || node.purpose || NODE_ROLE_BY_ID[node.id];
  if (explicit) return explicit;
  if (node.service === 'lambda') {
    const context = `${node.id || ''} ${node.name || ''} ${node.title || ''} ${node.detail || ''} ${node.description || ''}`.toLowerCase();
    if (/remind|scheduled|due.?date/.test(context)) return 'Reminder worker Lambda';
    if (/thumbnail|resize|image processing|file processing/.test(context)) return 'File processing Lambda';
    if (/email|notification/.test(context)) return 'Notification worker Lambda';
    if (/api|request handler|application backend|crud/.test(context)) return 'Application API Lambda';
  }
  return catalog[node.service]?.short || 'Application component';
}

export function nodeLabel(node, catalog) {
  const explicit = node.displayName || node.name || node.title;
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();
  const role = nodeRole(node, catalog);
  if (role !== catalog[node.service]?.short && role !== 'Application component') return role;
  return catalog[node.service]?.name || node.service;
}

function serviceNote(service) {
  return NODE_NOTES[service] || 'Use a least-privilege IAM policy, define the request/response contract, and configure logs, retries, and failure handling appropriate to this integration.';
}

function simplification(service) {
  return SIMPLER_OPTIONS[service] || 'Keep this component only when the application requirement needs it. A direct integration or fewer managed services may be simpler for a small prototype.';
}

export function explainNode(node, architecture, catalog) {
  const nodes = architecture.nodes || [];
  const edges = architecture.edges || [];
  const incoming = edges.filter(edge => edge.target === node.id).map(edge => {
    const source = nodes.find(item => item.id === edge.source);
    return source ? { edgeId: edge.id, label: edge.label || 'Data / request', nodeId: source.id, nodeLabel: nodeLabel(source, catalog) } : null;
  }).filter(Boolean);
  const outgoing = edges.filter(edge => edge.source === node.id).map(edge => {
    const target = nodes.find(item => item.id === edge.target);
    return target ? { edgeId: edge.id, label: edge.label || 'Data / request', nodeId: target.id, nodeLabel: nodeLabel(target, catalog) } : null;
  }).filter(Boolean);
  const metadataRole = node.role || node.purpose || node.description || node.detail;
  return {
    title: nodeLabel(node, catalog),
    serviceName: catalog[node.service]?.name || node.service,
    serviceType: catalog[node.service]?.short || 'AWS component',
    role: metadataRole || `${nodeRole(node, catalog)} is part of this app's AWS design.`,
    serviceOverview: catalog[node.service]?.description || 'A managed AWS building block.',
    why: node.why || catalog[node.service]?.why || 'This service provides a building block used by the requested application flow.',
    beginner: catalog[node.service]?.beginner || 'Think of this as one managed building block in your application.',
    notes: node.notes || serviceNote(node.service),
    simplification: node.simplerAlternative || simplification(node.service),
    incoming,
    outgoing
  };
}

export function explainEdge(edge, architecture, catalog) {
  const nodes = architecture.nodes || [];
  const source = nodes.find(node => node.id === edge.source);
  const target = nodes.find(node => node.id === edge.target);
  const key = source && target ? `${source.service}->${target.service}` : '';
  const guidance = EDGE_GUIDANCE[key] || {};
  const sourceLabel = source ? nodeLabel(source, catalog) : 'Unknown source';
  const targetLabel = target ? nodeLabel(target, catalog) : 'Unknown target';
  return {
    title: guidance.title || `${sourceLabel} → ${targetLabel}`,
    sourceLabel,
    targetLabel,
    label: edge.label || 'Application integration',
    whatMoves: edge.whatMoves || guidance.whatMoves || `A request, event, or data payload moves from ${sourceLabel} to ${targetLabel}. The exact payload should be defined in the application's API or event contract.`,
    why: edge.why || guidance.why || `${sourceLabel} is connected to ${targetLabel} so the application can complete the flow represented by “${edge.label || 'this connection'}”.`,
    setup: edge.setup || guidance.setup || 'Document the payload schema, grant only the permissions required for this direction, and decide how timeouts, retries, and failures are handled.',
    simpleAlternative: edge.simpleAlternative || guidance.simpleAlternative || 'Keep this connection only if the user-facing capability needs it. For a small prototype, consider whether the source can call the target directly with fewer moving parts.'
  };
}
