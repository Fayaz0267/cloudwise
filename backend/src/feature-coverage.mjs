/**
 * Deterministic feature-to-architecture coverage checks.
 * This is intentionally separate from graph-structure validation: a graph can
 * be structurally valid while still omitting a capability requested by the user.
 */

import { buildCapabilityLedger } from './capability-ledger.mjs';

const patterns = {
  authentication: /\b(sign[\s-]?up|sign[\s-]?in|log[\s-]?in|login|authentication|authenticate|user accounts?|account creation|passwords?)\b/i,
  persistentData: /\b(create|add|save|store|manage|management|track|submit|register|registration|book|booking|order|post|edit|update|delete|record|maintain|categori[sz]e|categori[sz]es|categori[sz]ing)\b/i,
  reminders: /\b(remind(?:er|ers|ing)?|notify|notifications?|alerts?|due[- ]date|before\s+(?:an?\s+)?(?:event|task|appointment|meeting)\s+(?:starts?|begins?|is\s+due))\b/i,
  uploads: /\b(upload|attach|photo|image|document|pdf|video|file)\b/i,
  generativeAi: /\b(ai|artificial intelligence|chatbot|generative|language model|summari[sz]e|recommendation engine|ask questions about)\b/i,
  email: /\b(email|e-mail)\b/i,
  outboundEmail: /\b(send|deliver|receive)\s+(?:an?\s+)?(?:email|e-mail)s?\b|\bemail\s+(?:notifications?|alerts?|updates?|reminders?)\b/i,
  sms: /\b(sms|text message|text alert)\b/i,
  payments: /\b(payment|payments|checkout|billing|subscription payment|pay online)\b/i,
  realtime: /\b(real[ -]?time|live chat|instant messaging|live updates|presence)\b/i,
  eventRegistration: /\b(register|registration|book|booking)\b/i,
  workflowOrchestration: /\b(multi[- ]step|approval workflow|approvals?|orchestrat(?:e|ion)|saga pattern|human[- ]in[- ]the[- ]loop)\b/i,
  containerWorkload: /\b(containers?|docker|containeri[sz]ed|microservices?|long[- ]running service)\b/i,
  caching: /\b(cache|caching|hot data|low[- ]latency lookup|session store)\b/i,
  advancedSearch: /\b(full[- ]text search|relevance[- ]ranked|faceted search|search across (?:documents|catalog|records)|search engine)\b/i,
  eventStreaming: /\b(event stream|data stream|streaming (?:events|telemetry|data)|clickstream|device telemetry|continuous event ingestion|near[- ]real[- ]time stream)\b/i,
  documentExtraction: /\b(ocr|extract (?:text|tables?|form fields|key[- ]value)|scanned (?:documents?|forms?|invoices?|receipts?|pdfs?)|document understanding|read (?:invoices?|receipts?|forms?)|photograph(?:s|ed)? (?:receipts?|invoices?|documents?)|(?:reads?|pulls? out|detects?|parses?|captures?)\s+(?:the\s+)?(?:amounts?|totals?|vendors?|line items?|invoice details?|receipt details?))\b/i,
  speechToText: /\b(speech[- ]to[- ]text|transcri(?:be|bes|bed|bing|ption|ptions)|audio transcription|voice transcription|generate captions from audio|automatically generated transcripts?|auto[- ]generated transcripts?|(?:automatic(?:ally)?\s+)?transcript(?:ion)? generation|(?:generate|create|produce|receive|provide)\s+(?:automatic(?:ally)? generated\s+)?(?:video\s+)?transcripts?|transcripts?\s+(?:for|from|of)\s+(?:uploaded\s+)?(?:audio|videos?)|video captions?)\b/i,
  videoTranscoding: /\b(video transcoding|transcod(?:e|es|ed|ing)|convert videos? (?:to|into)|video renditions?|adaptive[- ]bitrate(?: video)?|video encoding|(?:watch|stream|play|serve|deliver)\s+videos?\s+(?:in|at)\s+(?:different|multiple|various)\s+resolutions?|videos?\s+(?:in|at)\s+(?:different|multiple|various)\s+resolutions?|(?:different|multiple|various)\s+(?:video\s+)?resolutions?\s+(?:depending\s+on|based\s+on|for)\s+(?:the\s+)?devices?)\b/i
};

const issue = (id, title, status, message, recommendation) => ({
  id, title, status, message, recommendation
});

function serviceNodes(nodes, service) {
  return nodes.filter(node => node?.service === service);
}

function hasServiceEdge(nodes, edges, sourceService, targetService, predicate = () => true) {
  return edges.some(edge => {
    const source = nodes.find(node => node?.id === edge?.source);
    const target = nodes.find(node => node?.id === edge?.target);
    return source?.service === sourceService && target?.service === targetService && predicate(source, target, edge);
  });
}

function appLambda(nodes) {
  return serviceNodes(nodes, 'lambda').find(node => !/remind|worker|schedule|notification/i.test(`${node.id} ${node.detail || ''}`));
}

function appBackend(nodes) {
  return appLambda(nodes) || serviceNodes(nodes, 'ecs')[0] || null;
}

function reminderLambda(nodes) {
  return serviceNodes(nodes, 'lambda').find(node => /remind|worker|schedule|notification/i.test(`${node.id} ${node.detail || ''}`));
}

function result(items) {
  const coveredCount = items.filter(item => item.status === 'covered').length;
  const gapCount = items.filter(item => item.status === 'gap').length;
  const manualReviewCount = items.filter(item => item.status === 'manual-review').length;
  return {
    status: items.length === 0 ? 'not-assessed' : (gapCount || manualReviewCount ? 'review' : 'passed'),
    requiredCount: items.length,
    coveredCount,
    gapCount,
    manualReviewCount,
    items
  };
}

/**
 * Analyze only capabilities explicitly signalled by the submitted idea.
 * Unsupported capabilities are surfaced as manual-review items instead of
 * being silently omitted or represented by invented AWS services.
 */
export function analyzeFeatureCoverage(idea, plan = {}, requirements = null) {
  const explicitRequirementContext = Array.isArray(requirements?.capabilities)
    ? requirements.capabilities.filter(item => item?.source === 'explicit' && item?.evidence).map(item => `${item.label || ''} ${item.description || ''}`).join(' ')
    : '';
  // Only model-extracted capabilities backed by verbatim user evidence supplement
  // the submitted text. Inferred model ideas are displayed as assumptions, not
  // promoted into hard feature-coverage requirements.
  const text = `${String(idea || '')} ${explicitRequirementContext}`.trim();
  const requirementCapabilities = Array.isArray(requirements?.capabilities) ? requirements.capabilities : [];
  const inferredMustHave = pattern => requirementCapabilities.find(item => {
    const descriptor = `${item?.id || ''} ${item?.label || ''} ${item?.description || ''} ${item?.serviceImplication || ''}`;
    return item?.priority === 'must-have' && pattern.test(descriptor);
  });
  // A model-extracted must-have capability must not disappear merely because its
  // source was marked inferred or the saved project's editable idea text is stale.
  // It is still labelled as an inference in the Requirements panel; this check
  // surfaces the architecture gap without rewriting its provenance as explicit.
  const inferredTranscript = inferredMustHave(/transcript|transcrib|speech[- ]to[- ]text|caption/i);
  const inferredMultiResolution = inferredMustHave(/video.{0,24}(?:resolution|rendition|adaptive)|(?:resolution|rendition|adaptive).{0,24}video/i);
  const nodes = Array.isArray(plan.nodes) ? plan.nodes : [];
  const edges = Array.isArray(plan.edges) ? plan.edges : [];
  const items = [];
  const api = serviceNodes(nodes, 'apigateway').length > 0;
  const handler = appBackend(nodes);
  const hasDb = serviceNodes(nodes, 'dynamodb').length > 0 || serviceNodes(nodes, 'rds').length > 0;
  const dbNodes = [...serviceNodes(nodes, 'dynamodb'), ...serviceNodes(nodes, 'rds')];
  const dbFlow = Boolean(handler && dbNodes.some(db => edges.some(edge => edge.source === handler.id && edge.target === db.id)));
  const apiFlow = Boolean(handler && edges.some(edge => nodes.find(node => node?.id === edge.source)?.service === 'apigateway' && edge.target === handler.id));

  if (patterns.authentication.test(text)) {
    const identityNode = serviceNodes(nodes, 'cognito')[0];
    const identityConnected = Boolean(identityNode && edges.some(edge => (edge.source === identityNode.id && ['cloudfront', 'apigateway', 'lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.target)?.service)) || (edge.target === identityNode.id && ['cloudfront', 'apigateway', 'lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service))));
    items.push(identityConnected
      ? issue('authentication', 'User sign-in', 'covered', 'Amazon Cognito is included and connected to the client or application API path.', 'Keep authentication tokens on API requests and enforce authorization in the backend.')
      : issue('authentication', 'User sign-in', 'gap', 'The idea asks users to sign in or manage accounts, but no connected identity flow is shown.', 'Add Amazon Cognito and connect the authenticated client to the protected API.')
    );
  }

  if (patterns.persistentData.test(text)) {
    const covered = Boolean(api && handler && hasDb && dbFlow && apiFlow);
    items.push(covered
      ? issue('persistent-data', 'Save and manage app data', 'covered', 'The API handler has a path to a managed database for persistent records.', 'Define the data model and access patterns before choosing table keys or indexes.')
      : issue('persistent-data', 'Save and manage app data', 'gap', 'The idea includes creating, registering, booking, or managing records, but the API-to-database path is incomplete.', 'Show API Gateway → application backend (Lambda or ECS) → DynamoDB or RDS, with the database selected for the data relationships.')
    );
  }

  if (patterns.reminders.test(text)) {
    const scheduler = serviceNodes(nodes, 'scheduler')[0];
    const worker = reminderLambda(nodes);
    const schedulerToWorker = Boolean(scheduler && worker && edges.some(edge => edge.source === scheduler.id && edge.target === worker.id));
    const appToScheduler = Boolean(handler && scheduler && edges.some(edge => edge.source === handler.id && edge.target === scheduler.id));
    const deliveryService = patterns.email.test(text)
      ? 'ses'
      : patterns.sms.test(text)
        ? 'sns'
        : (serviceNodes(nodes, 'sns').length ? 'sns' : serviceNodes(nodes, 'ses').length ? 'ses' : null);
    const workerToDelivery = Boolean(worker && deliveryService && edges.some(edge => {
      const target = nodes.find(node => node?.id === edge.target);
      return edge.source === worker.id && target?.service === deliveryService;
    }));
    const fullyCovered = Boolean(scheduler && worker && schedulerToWorker && appToScheduler && deliveryService && workerToDelivery);
    const requiredChannel = patterns.email.test(text) ? 'Amazon SES for email' : patterns.sms.test(text) ? 'Amazon SNS for SMS' : 'Amazon SNS or Amazon SES for delivery';
    items.push(fullyCovered
      ? issue('scheduled-reminders', 'Timed reminders', 'covered', `A backend-created schedule invokes a separate worker and sends through ${deliveryService === 'ses' ? 'Amazon SES' : 'Amazon SNS'}.`, 'Add schedule cleanup when a user changes or cancels the related event, task, or appointment.')
      : issue('scheduled-reminders', 'Timed reminders', 'gap', 'The idea promises reminders, but the complete timed workflow is not represented.', `Include EventBridge Scheduler → dedicated reminder Lambda, connect the API Lambda to create or update schedules, and add ${requiredChannel}.`)
    );
  }

  if (patterns.uploads.test(text)) {
    const uploadBucket = serviceNodes(nodes, 's3').find(node => /upload|user file|photo|image|document|attachment|media|video/i.test(`${node.id} ${node.detail || ''}`));
    const uploadFlow = Boolean(handler && uploadBucket && edges.some(edge => edge.source === handler.id && edge.target === uploadBucket.id));
    items.push(uploadFlow
      ? issue('file-uploads', 'File and media uploads', 'covered', 'A dedicated S3 upload bucket is connected to the application backend.', 'Keep file ownership and metadata in the database, and use short-lived pre-signed URLs for direct uploads when appropriate.')
      : issue('file-uploads', 'File and media uploads', 'gap', 'The idea includes files or media, but a dedicated upload-storage path is not shown.', 'Add a separate S3 bucket for user uploads and connect the backend Lambda to it. Keep it distinct from the static website bucket.')
    );
  }

  if (patterns.generativeAi.test(text)) {
    const modelFlow = Boolean(serviceNodes(nodes, 'bedrock').length && handler && edges.some(edge => edge.source === handler.id && nodes.find(node => node?.id === edge.target)?.service === 'bedrock'));
    items.push(modelFlow
      ? issue('generative-ai', 'AI-powered capability', 'covered', 'Amazon Bedrock is called from backend compute rather than directly from the browser.', 'Add request limits, token budgets, input validation, and privacy controls before launch.')
      : issue('generative-ai', 'AI-powered capability', 'gap', 'The idea describes an AI feature, but no backend-to-Bedrock path is shown.', 'Add Amazon Bedrock and connect trusted backend compute to the model. Never call Bedrock directly from browser code.')
    );
  }

  if (patterns.outboundEmail.test(text) && !patterns.reminders.test(text)) {
    const sender = serviceNodes(nodes, 'ses')[0];
    const emailFlow = Boolean(handler && sender && edges.some(edge => edge.source === handler.id && edge.target === sender.id));
    items.push(emailFlow
      ? issue('email-delivery', 'Application email', 'covered', 'The application backend is connected to Amazon SES for outbound email.', 'Verify the sender identity and request production sending access before sending to arbitrary recipients.')
      : issue('email-delivery', 'Application email', 'gap', 'The idea includes sending email, but no backend-to-SES delivery path is shown.', 'Add Amazon SES and connect the application backend to it. Verify the sender identity before launch.')
    );
  }

  if (patterns.eventRegistration.test(text) && /\bevents?\b/i.test(text)) {
    const identityNode = serviceNodes(nodes, 'cognito')[0];
    const identityConnected = Boolean(identityNode && edges.some(edge => edge.source === identityNode.id || edge.target === identityNode.id));
    const hasParticipantIdentity = identityConnected || /\b(email address|contact details|guest registration|without an account)\b/i.test(text);
    items.push(hasParticipantIdentity
      ? issue('participant-identity', 'Identify event participants', 'covered', 'The design connects Cognito or the app description specifies a guest contact method for identifying attendees.', 'Confirm whether the registration flow should support guest users as well as signed-in users.')
      : issue('participant-identity', 'Identify event participants', 'manual-review', 'The idea includes event registration, but does not say how the app identifies each attendee.', 'Decide whether attendees sign in with Cognito or register as guests by providing an email address. Do not add Cognito automatically without making this product decision.')
    );
  }

  if (patterns.payments.test(text)) {
    items.push(issue('payments', 'Payment processing', 'manual-review', 'Payment processing is outside the current CloudWise MVP service catalogue.', 'Choose and review a payment provider and its security/compliance requirements separately. Do not treat a database record as proof that a payment was processed.'));
  }

  if (patterns.workflowOrchestration.test(text)) {
    const stateMachine = serviceNodes(nodes, 'stepfunctions')[0];
    const starts = Boolean(stateMachine && edges.some(edge => edge.target === stateMachine.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service)));
    const tasks = Boolean(stateMachine && edges.some(edge => edge.source === stateMachine.id && ['lambda', 'ecs', 'sqs'].includes(nodes.find(node => node?.id === edge.target)?.service)));
    items.push(starts && tasks
      ? issue('workflow-orchestration', 'Workflow orchestration', 'covered', 'A backend starts a Step Functions state machine and the workflow has at least one task target.', 'Define state transitions, retries, timeouts, error branches, and execution input/output contracts.')
      : issue('workflow-orchestration', 'Multi-step workflow', 'manual-review', 'The idea describes an approval or multi-step workflow, but the exact stages, wait states, and approval rules need clarification before choosing an orchestrator.', 'Review AWS Step Functions for durable state, branching, retries, and human approval. A simple linear process may need only direct Lambda calls.')
    );
  }

  if (patterns.containerWorkload.test(text)) {
    const ecs = serviceNodes(nodes, 'ecs')[0];
    const imageSource = serviceNodes(nodes, 'ecr').length > 0 || Boolean(ecs && /external registry|public registry|docker hub/i.test(`${ecs.detail || ''} ${ecs.notes || ''}`));
    items.push(ecs
      ? issue('container-workload', 'Container-based workload', 'covered', 'Amazon ECS is represented for the container workload.', imageSource ? 'Keep the image registry private and scan/version images in the deployment pipeline.' : 'Confirm whether the image comes from Amazon ECR or another trusted container registry.')
      : issue('container-workload', 'Container-based workload', 'manual-review', 'The idea explicitly mentions containers or Docker, but the deployment shape and runtime requirements need confirmation.', 'Review Amazon ECS on AWS Fargate for managed container execution. Confirm CPU/memory, task duration, networking, image source, and whether Lambda is unsuitable before adding it.')
    );
  }

  if (patterns.caching.test(text)) {
    const cache = serviceNodes(nodes, 'elasticache')[0];
    const connected = Boolean(cache && edges.some(edge => edge.target === cache.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service)));
    items.push(connected
      ? issue('caching', 'Low-latency cache', 'covered', 'An application backend is connected to ElastiCache.', 'Define cache keys, TTLs, invalidation, and behavior when the cache is unavailable.')
      : issue('caching', 'Low-latency cache', 'manual-review', 'The prompt mentions caching, but the cache keys, hit rate, consistency needs, and eviction policy are not defined.', 'Review ElastiCache only if repeated reads or latency justify a separate in-memory data layer; include VPC and invalidation design.')
    );
  }

  if (patterns.advancedSearch.test(text)) {
    const search = serviceNodes(nodes, 'opensearch')[0];
    const connected = Boolean(search && edges.some(edge => edge.target === search.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service)));
    items.push(connected
      ? issue('advanced-search', 'Full-text or relevance search', 'covered', 'OpenSearch is represented as an application search index.', 'Define the source of truth, indexing pipeline, reindexing strategy, and access controls.')
      : issue('advanced-search', 'Advanced search', 'manual-review', 'The idea asks for full-text, relevance-ranked, or faceted search, but data volume and search behavior need clarification before selecting a search engine.', 'Review OpenSearch when database queries are insufficient. Keep the primary database as the source of truth and synchronize the search index.')
    );
  }

  if (patterns.realtime.test(text)) {
    const appSync = serviceNodes(nodes, 'appsync')[0];
    const hasDataSource = Boolean(appSync && (edges.some(edge => edge.source === appSync.id && ['lambda', 'dynamodb'].includes(nodes.find(node => node?.id === edge.target)?.service))));
    items.push(hasDataSource
      ? issue('realtime', 'Real-time client updates', 'covered', 'AWS AppSync is connected to an application data source and can provide GraphQL subscriptions.', 'Define subscription filters and authorization so a user only receives updates they are allowed to see.')
      : issue('realtime', 'Real-time client updates', 'manual-review', 'The idea requests real-time behavior, but the transport and subscription model are not fully represented.', 'Consider AppSync GraphQL subscriptions for synchronized data or API Gateway WebSocket APIs for custom bidirectional messaging. Confirm presence, fan-out and authorization needs before choosing.')
    );
  }

  if (patterns.eventStreaming.test(text)) {
    const stream = serviceNodes(nodes, 'kinesis')[0];
    const producer = Boolean(stream && edges.some(edge => edge.target === stream.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service)));
    const consumer = Boolean(stream && edges.some(edge => edge.source === stream.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.target)?.service)));
    items.push(producer && consumer
      ? issue('event-streaming', 'Continuous event streaming', 'covered', 'A producer writes to Kinesis Data Streams and a separate consumer processes records.', 'Estimate records per second, retention, partition keys, consumer lag and duplicate handling.')
      : issue('event-streaming', 'Continuous event streaming', 'gap', 'The idea describes a retained event or telemetry stream, but a producer/consumer stream path is missing.', 'Use Kinesis Data Streams only when ordered retained records and independent near-real-time consumers are required. Show both producer and consumer; use SQS for ordinary jobs.')
    );
  }

  if (patterns.documentExtraction.test(text)) {
    const textract = serviceNodes(nodes, 'textract')[0];
    const invoked = Boolean(textract && edges.some(edge => edge.target === textract.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service)));
    const source = Boolean(textract && edges.some(edge => edge.target === textract.id && nodes.find(node => node?.id === edge.source)?.service === 's3'));
    items.push(invoked && source
      ? issue('document-extraction', 'Document text and form extraction', 'covered', 'A backend invokes Textract and the architecture includes an S3 document source.', 'Choose text, form, table or expense extraction deliberately and estimate pages by feature type.')
      : issue('document-extraction', 'Document text and form extraction', 'gap', 'The idea requires OCR or structured document extraction, but the Textract backend/document path is incomplete.', 'Add S3 for source documents and connect a backend Lambda to Amazon Textract. Choose the required analysis API and handle asynchronous results for larger documents.')
    );
  }

  if (patterns.speechToText.test(text) || inferredTranscript) {
    const transcribe = serviceNodes(nodes, 'transcribe')[0];
    const invoked = Boolean(transcribe && edges.some(edge => edge.target === transcribe.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service)));
    const source = Boolean(transcribe && edges.some(edge => edge.target === transcribe.id && nodes.find(node => node?.id === edge.source)?.service === 's3'));
    const output = Boolean(transcribe && edges.some(edge => edge.source === transcribe.id && nodes.find(node => node?.id === edge.target)?.service === 's3'));
    items.push(invoked && source && output
      ? issue('speech-to-text', 'Audio transcription', 'covered', 'A backend starts Transcribe jobs with S3 audio input and transcript output.', 'Confirm supported language, media type, sample rate, batch/streaming mode and transcript retention.')
      : issue('speech-to-text', inferredTranscript && !patterns.speechToText.test(text) ? 'Generate video transcripts (inferred must-have)' : 'Audio transcription', 'gap', inferredTranscript && !patterns.speechToText.test(text) ? 'CloudWise extracted transcript generation as a must-have capability, but the saved idea text does not clearly evidence it. Confirm this inferred requirement; its AWS workflow is incomplete.' : 'The idea needs speech-to-text, but its audio input, backend job and transcript output path is incomplete.', 'If transcript generation is intended, show S3 video/audio input, Lambda job orchestration, Amazon Transcribe and a separate transcript output destination.')
    );
  }

  if (patterns.videoTranscoding.test(text) || inferredMultiResolution) {
    const media = serviceNodes(nodes, 'mediaconvert')[0];
    const invoked = Boolean(media && edges.some(edge => edge.target === media.id && ['lambda', 'ecs'].includes(nodes.find(node => node?.id === edge.source)?.service)));
    const input = Boolean(media && edges.some(edge => edge.target === media.id && nodes.find(node => node?.id === edge.source)?.service === 's3'));
    const output = Boolean(media && edges.some(edge => edge.source === media.id && nodes.find(node => node?.id === edge.target)?.service === 's3'));
    items.push(invoked && input && output
      ? issue('video-transcoding', 'Video transcoding', 'covered', 'A backend starts MediaConvert jobs with S3 input and output destinations.', 'Confirm output codecs, resolutions, presets, job events and expected minutes of processed video.')
      : issue('video-transcoding', 'Video transcoding', 'gap', 'The app requires transformed video output, but the MediaConvert job and S3 input/output paths are incomplete.', 'Show S3 input, a backend job starter, AWS Elemental MediaConvert and a distinct S3 output destination.')
    );
  }

  const summary = result(items);
  // v1.1.6: report the true denominator. The legacy checks above are keyword-based and
  // can assess only what the wording signals; the ledger assesses every extracted capability.
  const ledger = buildCapabilityLedger(requirements, { nodes, edges });
  const extracted = requirementCapabilities.length;
  const assessed = ledger ? ledger.extractedCount : 0;
  // A ledger with any non-covered item must never be reported as a clean pass.
  const ledgerHasOpenItems = Boolean(ledger && ledger.items.some(item => item.status !== 'covered'));
  let status = summary.status;
  if (ledgerHasOpenItems) status = 'review';
  else if (ledger && status === 'not-assessed') status = 'passed';
  else if (!ledger && extracted > 0 && status !== 'review') status = 'review';
  return {
    ...summary,
    status,
    capabilitiesExtracted: extracted,
    // Legacy keyword checks that actually ran (may be 0 even when capabilities exist).
    coverageChecksRun: summary.requiredCount,
    // Extracted capabilities the ledger assessed against the graph.
    capabilitiesAssessed: assessed,
    unassessedCapabilityCount: Math.max(0, extracted - assessed),
    capabilityLedger: ledger
  };
}
