/**
 * Conservative, deterministic repair for high-confidence feature-coverage gaps.
 * This module never invokes Bedrock and never auto-resolves product decisions
 * that need user input (payments, real-time transport, attendee identity, etc.).
 */
import { ALLOWED_SERVICES, sanitizeModelGraph, validateArchitecture } from './architecture-rules.mjs';
import { analyzeFeatureCoverage } from './feature-coverage.mjs';
import { normalizeRequirementAnalysis } from './requirement-analysis.mjs';

const MAX_NODES = 15;
const MAX_EDGES = 32;

const DETAILS = {
  apigateway: 'Provides the HTTPS API entry point for application requests.',
  lambda: 'Runs application backend logic in response to API requests.',
  dynamodb: 'Stores application records in a managed NoSQL database. Confirm the data model and access patterns before launch.',
  cognito: 'Handles user sign-up, sign-in, and identity tokens for protected application APIs.',
  scheduler: 'Creates one-time or recurring triggers for due-time reminders. The backend must manage schedule creation, updates, and deletion.',
  ses: 'Sends application-generated email. Verify a sender identity and check SES sandbox restrictions before launch.',
  sns: 'Publishes notifications to subscribed endpoints. Confirm the actual delivery channel and recipient experience before launch.',
  s3: 'Stores user-uploaded files separately from static website assets. Keep ownership metadata in the application database.',
  bedrock: 'Provides foundation-model inference through backend code. Apply token limits, request validation, and privacy controls.',
  transcribe: 'Amazon Transcribe converts speech in uploaded media, including supported MP4 files, into transcript text. A backend Lambda starts and tracks the batch job; S3 stores the source media and transcript output.',
  mediaconvert: 'AWS Elemental MediaConvert transcodes uploaded videos into multiple output renditions such as HLS or DASH. A backend Lambda creates the job; S3 stores input and output files.',
  textract: 'Amazon Textract performs OCR and structured extraction (text, forms, tables, and invoice/receipt fields via AnalyzeExpense). A backend Lambda calls it; S3 holds the source documents. Choose the analysis API deliberately and confirm async handling for multi-page PDFs.',
  kinesis: 'Amazon Kinesis Data Streams retains an ordered stream of events. A producer writes records and a separate consumer processes them; use SQS instead for ordinary background jobs.',
  eventbridge: 'Receives AWS Elemental MediaConvert job-state events so a backend can handle COMPLETE, ERROR, and progress notifications.'
};

const LABELS = {
  authentication: 'Add user identity flow',
  'persistent-data': 'Complete application data path',
  'scheduled-reminders': 'Complete scheduled reminder workflow',
  'file-uploads': 'Add dedicated upload storage',
  'generative-ai': 'Connect backend to Amazon Bedrock',
  'email-delivery': 'Add application email delivery',
  'speech-to-text': 'Add an actual transcription service',
  'video-transcoding': 'Add multi-resolution video processing',
  'document-extraction': 'Add Amazon Textract document extraction',
  'event-streaming': 'Add a producer/consumer event stream',
  'app-path': 'Add the API-to-backend path'
};

// Ledger recipe → repair handler id. Recipes missing here are reported, never silently "repaired".
const RECIPE_TO_GAP = {
  'file-uploads': 'file-uploads',
  authentication: 'authentication',
  'scheduled-reminders': 'scheduled-reminders',
  'email-delivery': 'email-delivery',
  'generative-ai': 'generative-ai',
  'transcribe-workflow': 'speech-to-text',
  'mediaconvert-workflow': 'video-transcoding',
  'textract-workflow': 'document-extraction',
  'persistent-records': 'persistent-data',
  'kinesis-stream': 'event-streaming',
  'app-path': 'app-path'
};

function isReminderLambda(node) {
  return node?.service === 'lambda' && /remind|worker|schedule|notification/i.test(`${node.id} ${node.detail || ''}`);
}

function appLambda(nodes) {
  return nodes.find(node => node.service === 'lambda' && !isReminderLambda(node));
}

function serviceNode(nodes, service, predicate = () => true) {
  return nodes.find(node => node.service === service && predicate(node));
}

function uniqueStrings(values) {
  return [...new Set(values.filter(Boolean))];
}

/** Prefer the current project idea when it is more complete than a stale plan snapshot.
 * If the submitted text is an abbreviated phrase contained in the saved original, keep
 * the saved original. Otherwise the current project idea is authoritative.
 */
export function resolveRepairIdea(submittedIdea, storedIdea, fallbackIdea = '') {
  const submitted = String(submittedIdea || '').trim();
  const stored = String(storedIdea || '').trim();
  const fallback = String(fallbackIdea || '').trim();
  if (!submitted) return stored || fallback;
  if (!stored) return submitted;
  const norm = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const current = norm(submitted);
  const saved = norm(stored);
  if (saved.includes(current)) return stored;
  if (current.includes(saved)) return submitted;
  const currentTokens = new Set(current.split(/\s+/).filter(token => token.length > 2));
  const savedTokens = new Set(saved.split(/\s+/).filter(token => token.length > 2));
  const overlap = [...currentTokens].filter(token => savedTokens.has(token)).length;
  const similarity = overlap / Math.max(1, Math.min(currentTokens.size, savedTokens.size));
  if (similarity >= 0.6) return submitted.length >= stored.length ? submitted : stored;
  return submitted;
}

export function repairArchitecture(idea, inputPlan = {}) {
  if (!inputPlan || !Array.isArray(inputPlan.nodes) || !Array.isArray(inputPlan.edges)) {
    return { ok: false, changed: false, message: 'A plan with nodes and edges is required for automatic repair.', plan: inputPlan, changes: [], beforeCoverage: null, afterCoverage: null, unresolvedItems: [] };
  }
  if (inputPlan.nodes.length > MAX_NODES || inputPlan.edges.length > MAX_EDGES) {
    return { ok: false, changed: false, message: `The architecture exceeds the MVP limit of ${MAX_NODES} services or ${MAX_EDGES} connections. Remove optional components before automatic repair.`, plan: inputPlan, changes: [], beforeCoverage: null, afterCoverage: null, unresolvedItems: [] };
  }
  const sourceIdea = resolveRepairIdea(idea, inputPlan.originalIdea, inputPlan.requirements?.purpose);
  const normalizedRequirements = normalizeRequirementAnalysis(inputPlan.requirements || {}, sourceIdea, { preserveValidatedEvidence: true });
  const coveragePlan = { ...inputPlan, requirements: normalizedRequirements };
  const beforeCoverage = analyzeFeatureCoverage(sourceIdea, coveragePlan, normalizedRequirements);
  const ledgerRows = beforeCoverage.capabilityLedger?.items || [];
  const isMustHaveRepairable = item => item?.priority === 'must-have' && Boolean(RECIPE_TO_GAP[item?.recipe]);
  const rowsForGap = gapId => ledgerRows.filter(item => RECIPE_TO_GAP[item.recipe] === gapId);
  // The regex checks remain a backstop for clearly signalled features the model
  // omitted. But when the ledger did classify a feature, its priority governs
  // whether that older check may trigger an automatic service addition.
  const legacyGaps = beforeCoverage.items.filter(item => {
    if (item.status !== 'gap') return false;
    const relatedRows = rowsForGap(item.id);
    return !relatedRows.length || relatedRows.some(isMustHaveRepairable);
  });
  // Ledger-only repairs cover requirements that the legacy keyword checks miss.
  // A recipe is not sufficient: only a must-have capability can trigger repair.
  const knownGapIds = new Set(legacyGaps.map(item => item.id));
  const ledgerGaps = [];
  for (const item of ledgerRows) {
    const gapId = RECIPE_TO_GAP[item.recipe];
    if (isMustHaveRepairable(item) && (item.status === 'missing' || item.status === 'partial') && gapId && !knownGapIds.has(gapId)) {
      knownGapIds.add(gapId);
      ledgerGaps.push({ id: gapId, title: LABELS[gapId] || gapId, status: 'gap', viaLedger: true });
    }
  }
  const initialGaps = [...legacyGaps, ...ledgerGaps];
  const manualItems = beforeCoverage.items.filter(item => item.status === 'manual-review');
  const inputNodes = inputPlan.nodes;
  const inputEdges = inputPlan.edges;
  const inputService = service => inputNodes.find(node => node?.service === service);
  const inputEdge = (sourceService, targetService) => inputEdges.some(edge =>
    inputNodes.find(node => node?.id === edge?.source)?.service === sourceService &&
    inputNodes.find(node => node?.id === edge?.target)?.service === targetService
  );
  const hasMustHaveArchetype = archetype => ledgerRows.some(item =>
    item.archetype === archetype && item.priority === 'must-have'
  );
  const transcribeNodePresent = Boolean(inputService('transcribe'));
  const transcribeFlowIncomplete = transcribeNodePresent && hasMustHaveArchetype('speech_to_text') && (
    !inputEdge('lambda', 'transcribe') || !inputEdge('s3', 'transcribe') || !inputEdge('transcribe', 's3')
  );
  const mediaConvertNodePresent = Boolean(inputService('mediaconvert'));
  const mediaConvertStatusFlowIncomplete = mediaConvertNodePresent && hasMustHaveArchetype('media_transcode') && (
    !inputEdge('mediaconvert', 'eventbridge') || !inputEdge('eventbridge', 'lambda')
  );
  const structuralRepairsNeeded = transcribeFlowIncomplete || mediaConvertStatusFlowIncomplete;
  if (!initialGaps.length && !structuralRepairsNeeded) {
    return {
      ok: true,
      changed: false,
      message: manualItems.length
        ? 'There are no automatic repairs to apply. The remaining items need a product or architecture decision.'
        : 'No feature-coverage gaps or supported media-workflow repairs were found. The architecture was left unchanged.',
      plan: inputPlan,
      changes: [],
      beforeCoverage,
      afterCoverage: beforeCoverage,
      unresolvedItems: beforeCoverage.items.filter(item => item.status !== 'covered'),
      beforeLedger: beforeCoverage.capabilityLedger || null,
      afterLedger: beforeCoverage.capabilityLedger || null,
      unresolvedLedgerItems: ledgerRows.filter(item => item.status !== 'covered')
    };
  }

  // Sanitize external input before mutation. Unsupported services and dangling edges
  // are not carried into an automatically repaired result.
  const safe = sanitizeModelGraph(inputPlan, { maxNodes: MAX_NODES, maxEdges: MAX_EDGES });
  const nodes = safe.nodes.map(node => ({ ...node }));
  const edges = safe.edges.map(edge => ({ ...edge }));
  const changes = [];
  const assumptions = Array.isArray(inputPlan.assumptions) ? [...inputPlan.assumptions] : [];
  const watchouts = (Array.isArray(inputPlan.watchouts) ? inputPlan.watchouts : [])
    .filter(item => !String(item).startsWith('Feature coverage:'));

  const findNode = id => nodes.find(node => node.id === id);
  const hasEdge = (source, target) => edges.some(edge => edge.source === source && edge.target === target);
  const addNode = (preferredId, service, detail = DETAILS[service]) => {
    if (!ALLOWED_SERVICES.has(service)) throw new Error(`Unsupported repair service: ${service}`);
    const existing = serviceNode(nodes, service, node => {
      const role = `${node.id} ${node.detail || ''} ${node.name || ''}`;
      if (service === 'lambda') {
        if (preferredId === 'reminder-worker') return isReminderLambda(node);
        if (preferredId === 'transcription-worker') return /transcrib|transcript|caption|speech/i.test(role);
        if (preferredId === 'video-processing-worker') return /video|media|transcod|upload/i.test(role);
        if (preferredId === 'document-processing-worker') return /document|extract|ocr|invoice|receipt|textract/i.test(role);
        if (preferredId === 'stream-consumer') return /stream|consumer|kinesis|telemetry/i.test(role);
        if (preferredId === 'media-job-status-handler') return /media.?convert|job.?status|completion handler|transcod(?:e|ing) status/i.test(role);
        return !isReminderLambda(node);
      }
      if (service === 's3' && preferredId === 'user-uploads') {
        // Exclusions look at the node identity only: repair-generated descriptions legitimately say
        // "separate from static website assets", which must not disqualify the upload bucket itself.
        const identity = `${node.id} ${node.name || ''}`;
        return /upload|user file|photo|image|document|attachment|media|video/i.test(role) && !/static|front.?end|website|asset|rendition|transcript|output/i.test(identity);
      }
      if (service === 's3' && preferredId === 'document-source') {
        const identity = `${node.id} ${node.name || ''}`;
        return /upload|document|invoice|receipt|scan|attachment/i.test(role) && !/static|front.?end|website|asset|output|result|transcript|rendition/i.test(identity);
      }
      if (service === 's3' && preferredId === 'transcript-output') {
        return /transcript|caption|transcription/i.test(role) && /output|result|transcript|caption/i.test(role) && !/static|front.?end|website|asset/i.test(role);
      }
      if (service === 's3' && preferredId === 'video-renditions') {
        return /rendition|transcoded|processed|hls|dash|streaming output/i.test(role) && !/static|front.?end|website|asset|source|input/i.test(role);
      }
      return true;
    });
    if (existing) return { node: existing, added: false };
    if (nodes.length >= MAX_NODES) throw new Error(`The architecture has reached the ${MAX_NODES}-service MVP limit. Remove optional services before applying automatic repairs.`);
    let id = preferredId;
    let suffix = 2;
    while (findNode(id)) id = `${preferredId}-${suffix++}`;
    const node = { id, service, detail: detail || DETAILS[service] || 'A managed AWS building block.' };
    nodes.push(node);
    return { node, added: true };
  };
  const addEdge = (source, target, label) => {
    if (!findNode(source) || !findNode(target) || source === target || hasEdge(source, target)) return false;
    if (edges.length >= MAX_EDGES) throw new Error(`The architecture has reached the ${MAX_EDGES}-connection MVP limit. Remove unnecessary connections before applying automatic repairs.`);
    edges.push({ id: `repair-edge-${edges.length + 1}`, source, target, label });
    return true;
  };
  const record = (id, servicesAdded, connectionsAdded, message, note = '') => {
    if (servicesAdded.length || connectionsAdded.length) {
      changes.push({
        id,
        title: LABELS[id] || id,
        addedServices: uniqueStrings(servicesAdded),
        addedConnections: connectionsAdded,
        message,
        note
      });
    }
  };
  const ensureAppPath = () => {
    const apiResult = addNode('api', 'apigateway');
    const handlerResult = addNode('app-api-handler', 'lambda', 'Handles normal application API requests. It is kept separate from scheduled/background workers.');
    const handler = handlerResult.node;
    const api = apiResult.node;
    const connected = addEdge(api.id, handler.id, 'API request');
    const frontend = serviceNode(nodes, 'cloudfront');
    const frontendApiConnected = frontend ? addEdge(frontend.id, api.id, 'API route') : false;
    return {
      handler,
      added: [apiResult.added ? 'apigateway' : null, handlerResult.added ? 'lambda' : null].filter(Boolean),
      connections: [connected, frontendApiConnected].filter(Boolean).length
    };
  };

  const ensureTranscribeWorkflow = () => {
    const transcribeResult = serviceNode(nodes, 'transcribe')
      ? { node: serviceNode(nodes, 'transcribe'), added: false }
      : addNode('amazon-transcribe', 'transcribe');
    const handlerResult = serviceNode(nodes, 'lambda', node => /transcrib|transcript|caption|speech/i.test(`${node.id} ${node.detail || ''}`))
      ? { node: serviceNode(nodes, 'lambda', node => /transcrib|transcript|caption|speech/i.test(`${node.id} ${node.detail || ''}`)), added: false }
      : appLambda(nodes)
        ? { node: appLambda(nodes), added: false }
        : addNode('transcription-worker', 'lambda', 'Starts and tracks Amazon Transcribe batch jobs for uploaded video/audio media.');
    const inputBucketResult = serviceNode(nodes, 's3', node => {
      const role = `${node.id} ${node.detail || ''}`;
      return /video|upload|media|source|input/i.test(role) && !/static|front.?end|website|asset|rendition|transcript|output/i.test(role);
    }) ? { node: serviceNode(nodes, 's3', node => {
      const role = `${node.id} ${node.detail || ''}`;
      return /video|upload|media|source|input/i.test(role) && !/static|front.?end|website|asset|rendition|transcript|output/i.test(role);
    }), added: false } : addNode('video-source', 's3', 'Stores original uploaded video/audio media used as the Amazon Transcribe batch input.');
    const outputBucketResult = addNode('transcript-output', 's3', 'Stores generated transcript JSON and related caption files, separate from source videos and frontend assets.');
    const c1 = addEdge(inputBucketResult.node.id, transcribeResult.node.id, 'S3 video/audio media input');
    const c2 = addEdge(handlerResult.node.id, transcribeResult.node.id, 'Start / track batch transcription job');
    const c3 = addEdge(transcribeResult.node.id, outputBucketResult.node.id, 'Write transcript output');
    const c4 = addEdge(inputBucketResult.node.id, handlerResult.node.id, 'Upload event / media key');
    return {
      added: [
        transcribeResult.added ? 'transcribe' : null,
        handlerResult.added ? 'lambda (transcription worker)' : null,
        inputBucketResult.added ? 's3 (video source)' : null,
        outputBucketResult.added ? 's3 (transcript output)' : null
      ].filter(Boolean),
      connections: [c1, c2, c3, c4].filter(Boolean).length
    };
  };

  const ensureMediaConvertStatusFlow = () => {
    const media = serviceNode(nodes, 'mediaconvert');
    if (!media) return { added: [], connections: 0 };
    const eventBusResult = serviceNode(nodes, 'eventbridge')
      ? { node: serviceNode(nodes, 'eventbridge'), added: false }
      : addNode('media-job-events', 'eventbridge', DETAILS.eventbridge);
    const statusHandlerResult = serviceNode(nodes, 'lambda', node => /media.?convert|job.?status|completion handler|transcod(?:e|ing) status/i.test(`${node.id} ${node.detail || ''}`))
      ? { node: serviceNode(nodes, 'lambda', node => /media.?convert|job.?status|completion handler|transcod(?:e|ing) status/i.test(`${node.id} ${node.detail || ''}`)), added: false }
      : addNode('media-job-status-handler', 'lambda', 'Handles AWS Elemental MediaConvert COMPLETE, ERROR, and status-change events delivered through Amazon EventBridge.');
    const c1 = addEdge(media.id, eventBusResult.node.id, 'MediaConvert job state-change events');
    const c2 = addEdge(eventBusResult.node.id, statusHandlerResult.node.id, 'COMPLETE / ERROR / progress events');
    return {
      added: [
        eventBusResult.added ? 'eventbridge (MediaConvert job events)' : null,
        statusHandlerResult.added ? 'lambda (MediaConvert status handler)' : null
      ].filter(Boolean),
      connections: [c1, c2].filter(Boolean).length
    };
  };

  const ensurePersistenceFlow = () => {
    const path = ensureAppPath();
    const database = serviceNode(nodes, 'dynamodb') || serviceNode(nodes, 'rds')
      ? { node: serviceNode(nodes, 'dynamodb') || serviceNode(nodes, 'rds'), added: false }
      : addNode('app-data', 'dynamodb');
    const links = [addEdge(path.handler.id, database.node.id, 'Read / write records')];
    // Workers that produce data (e.g. Textract callers) must be able to persist their results.
    for (const worker of nodes.filter(node => node.service === 'lambda' && edges.some(edge => edge.source === node.id && findNode(edge.target)?.service === 'textract'))) {
      links.push(addEdge(worker.id, database.node.id, 'Persist extracted results'));
    }
    if (database.added && database.node.service === 'dynamodb') {
      assumptions.push('CloudWise added DynamoDB as the default managed store. If you need ad-hoc relational reporting (joins or GROUP BY across months or categories), review Amazon RDS instead; this is a decision CloudWise cannot make for you.');
    }
    return {
      added: [...path.added, database.added ? database.node.service : null].filter(Boolean),
      connections: path.connections + links.filter(Boolean).length
    };
  };

  const ensureTextractWorkflow = () => {
    const textract = serviceNode(nodes, 'textract') ? { node: serviceNode(nodes, 'textract'), added: false } : addNode('amazon-textract', 'textract');
    const source = addNode('document-source', 's3', 'Stores scanned invoices, receipts and other uploaded documents that Textract reads. Keep it separate from static website assets.');
    const docWorker = serviceNode(nodes, 'lambda', node => /document|extract|ocr|invoice|receipt|textract/i.test(`${node.id} ${node.detail || ''}`));
    const handler = docWorker ? { node: docWorker, added: false } : (appLambda(nodes) ? { node: appLambda(nodes), added: false } : addNode('document-processing-worker', 'lambda', 'Starts Amazon Textract analysis for uploaded documents and handles the results.'));
    const c1 = addEdge(source.node.id, textract.node.id, 'Read scanned document from S3');
    const c2 = addEdge(handler.node.id, textract.node.id, 'Start document analysis');
    const c3 = addEdge(source.node.id, handler.node.id, 'Upload event / document key');
    const database = serviceNode(nodes, 'dynamodb') || serviceNode(nodes, 'rds');
    const c4 = database ? addEdge(handler.node.id, database.id, 'Persist extracted results') : false;
    return {
      added: [textract.added ? 'textract' : null, source.added ? 's3 (document source)' : null, handler.added ? 'lambda (document worker)' : null].filter(Boolean),
      connections: [c1, c2, c3, c4].filter(Boolean).length
    };
  };

  const ensureKinesisFlow = () => {
    const path = ensureAppPath();
    const stream = serviceNode(nodes, 'kinesis') ? { node: serviceNode(nodes, 'kinesis'), added: false } : addNode('event-stream', 'kinesis');
    const consumer = addNode('stream-consumer', 'lambda', 'Reads records from Kinesis Data Streams and processes them independently of the producer.');
    const c1 = addEdge(path.handler.id, stream.node.id, 'Write event records');
    const c2 = addEdge(stream.node.id, consumer.node.id, 'Deliver records to consumer');
    return {
      added: [...path.added, stream.added ? 'kinesis' : null, consumer.added ? 'lambda (stream consumer)' : null].filter(Boolean),
      connections: path.connections + [c1, c2].filter(Boolean).length
    };
  };

  try {
    for (const gap of initialGaps) {
      const beforeNodeCount = nodes.length;
      const beforeEdgeCount = edges.length;
      let note = '';

      if (gap.id === 'authentication') {
        const path = ensureAppPath();
        const identity = addNode('user-identity', 'cognito');
        const linked = addEdge(identity.node.id, serviceNode(nodes, 'apigateway').id, 'Identity token');
        record(gap.id,
          [...path.added, identity.added ? 'cognito' : null].filter(Boolean),
          [path.connections, linked ? 1 : 0].reduce((sum, count) => sum + count, 0),
          'Added Amazon Cognito and connected its identity flow to the application API.');
      }

      if (gap.id === 'persistent-data') {
        const flow = ensurePersistenceFlow();
        record(gap.id, flow.added, flow.connections, 'Completed the API → application Lambda → database path.');
      }

      if (gap.id === 'scheduled-reminders') {
        const path = ensureAppPath();
        const scheduler = addNode('event-scheduler', 'scheduler');
        const worker = addNode('reminder-worker', 'lambda', 'A dedicated worker runs when EventBridge Scheduler triggers it. It prepares and sends the reminder.');
        const wantsEmail = /\bemail\b|e-mail/i.test(sourceIdea);
        const wantsSms = /\b(?:sms|text message|text alert)\b/i.test(sourceIdea);
        const deliveryService = wantsEmail ? 'ses' : 'sns';
        const delivery = addNode(wantsEmail ? 'email-delivery' : 'notification-topic', deliveryService);
        const c1 = addEdge(path.handler.id, scheduler.node.id, 'Create / update reminder schedule');
        const c2 = addEdge(scheduler.node.id, worker.node.id, 'Invoke at scheduled time');
        const c3 = addEdge(worker.node.id, delivery.node.id, wantsEmail ? 'Send reminder email' : 'Publish reminder notification');
        const added = [
          ...path.added,
          scheduler.added ? 'scheduler' : null,
          worker.added ? 'lambda (reminder worker)' : null,
          delivery.added ? deliveryService : null
        ].filter(Boolean);
        const connectionCount = path.connections + [c1, c2, c3].filter(Boolean).length;
        if (!wantsEmail && !wantsSms) {
          note = 'SNS was selected as a generic notification handoff because no delivery channel was specified. Confirm whether the product needs push, SMS, or email; use SES for email delivery.';
          assumptions.push(note);
        }
        if (wantsSms) {
          note = 'SNS is shown as the SMS notification publisher. Configure and verify the intended SMS destination and regional availability before launch.';
        }
        record(gap.id, added, connectionCount,
          `Added EventBridge Scheduler, a separate reminder Lambda, and ${wantsEmail ? 'Amazon SES for email' : 'Amazon SNS for notification delivery'}.`, note);
      }

      if (gap.id === 'file-uploads') {
        const path = ensureAppPath();
        const uploadBucket = addNode('user-uploads', 's3', 'Stores user-uploaded photos, documents, and other files. Keep this bucket separate from the static frontend bucket.');
        const linked = addEdge(path.handler.id, uploadBucket.node.id, 'Store / retrieve uploaded files');
        record(gap.id,
          [...path.added, uploadBucket.added ? 's3 (upload bucket)' : null].filter(Boolean),
          path.connections + (linked ? 1 : 0),
          'Added a dedicated S3 bucket for user uploads and connected it to the application backend.');
      }

      if (gap.id === 'generative-ai') {
        const path = ensureAppPath();
        const model = addNode('foundation-model', 'bedrock');
        const linked = addEdge(path.handler.id, model.node.id, 'Backend model inference');
        record(gap.id,
          [...path.added, model.added ? 'bedrock' : null].filter(Boolean),
          path.connections + (linked ? 1 : 0),
          'Added an application Lambda → Amazon Bedrock path. The browser does not call Bedrock directly.');
      }

      if (gap.id === 'email-delivery') {
        const path = ensureAppPath();
        const sender = addNode('email-delivery', 'ses');
        const linked = addEdge(path.handler.id, sender.node.id, 'Send application email');
        record(gap.id,
          [...path.added, sender.added ? 'ses' : null].filter(Boolean),
          path.connections + (linked ? 1 : 0),
          'Added Amazon SES and connected it to backend Lambda for application-generated email.',
          'Verify a sender identity and confirm the SES account is out of sandbox before sending to arbitrary recipients.');
      }

      if (gap.id === 'speech-to-text') {
        const flow = ensureTranscribeWorkflow();
        record(gap.id, flow.added, flow.connections,
          'Completed the batch transcription workflow with S3 video/audio input, backend job orchestration, Amazon Transcribe, and a separate S3 transcript output.',
          'Confirm transcription languages, supported media formats, retention and whether word-level timestamps are required.');
      }

      if (gap.id === 'video-transcoding') {
        const handler = serviceNode(nodes, 'lambda', node => /video|media|transcod|upload/i.test(`${node.id} ${node.detail || ''}`))
          || appLambda(nodes)
          || addNode('video-processing-worker', 'lambda', 'Creates MediaConvert jobs and handles job status for uploaded videos.').node;
        const inputBucket = serviceNode(nodes, 's3', node => {
          const role = `${node.id} ${node.detail || ''}`;
          return /video|upload|media|source|input/i.test(role) && !/static|front.?end|website|asset|rendition|transcript|output/i.test(role);
        }) || addNode('video-source', 's3', 'Stores uploaded source videos before transcoding.').node;
        const media = addNode('media-convert', 'mediaconvert');
        const outputBucket = addNode('video-renditions', 's3', 'Stores transcoded adaptive-bitrate video renditions and HLS/DASH manifests, separate from source uploads.');
        const eventBus = addNode('media-job-events', 'eventbridge');
        const statusHandler = addNode('media-job-status-handler', 'lambda', 'Handles AWS Elemental MediaConvert COMPLETE, ERROR, and status-change events delivered through Amazon EventBridge.');
        const c1 = addEdge(handler.id, media.node.id, 'Create MediaConvert job');
        const c2 = addEdge(inputBucket.id, media.node.id, 'Read source video from S3');
        const c3 = addEdge(media.node.id, outputBucket.node.id, 'Write video renditions / manifests');
        const cdn = serviceNode(nodes, 'cloudfront');
        const c4 = cdn ? addEdge(cdn.id, outputBucket.node.id, 'Deliver adaptive video package') : false;
        const c5 = addEdge(media.node.id, eventBus.node.id, 'Job state-change events');
        const c6 = addEdge(eventBus.node.id, statusHandler.node.id, 'COMPLETE / ERROR / progress events');
        const added = [
          media.added ? 'mediaconvert' : null,
          outputBucket.added ? 's3 (video renditions)' : null,
          eventBus.added ? 'eventbridge (MediaConvert job events)' : null,
          statusHandler.added ? 'lambda (MediaConvert status handler)' : null
        ].filter(Boolean);
        const configNote = 'MediaConvert settings are not configured or deployed by this repair. Choose output resolutions, codecs/containers, HLS or DASH packaging, an IAM service role, and processing minutes per month. EventBridge is shown for job COMPLETE/ERROR/status events.';
        assumptions.push(configNote);
        record(gap.id, added, [c1, c2, c3, c4, c5, c6].filter(Boolean).length,
          'Added AWS Elemental MediaConvert, a dedicated S3 renditions bucket, and an EventBridge → Lambda job-status path.',
          configNote);
      }

      if (gap.id === 'document-extraction') {
        const flow = ensureTextractWorkflow();
        const note = 'Textract settings are not configured by this repair. Choose AnalyzeExpense for invoices and receipts, confirm how multi-page PDFs are processed (asynchronous operations), and add retries for failed documents. Document volume was not specified.';
        assumptions.push(note);
        record(gap.id, flow.added, flow.connections, 'Added Amazon Textract with an S3 document source and backend invocation path.', note);
      }

      if (gap.id === 'event-streaming') {
        const flow = ensureKinesisFlow();
        record(gap.id, flow.added, flow.connections, 'Added a Kinesis producer and a separate consumer.', 'Estimate records per second, retention and partition keys before launch.');
      }

      if (gap.id === 'app-path') {
        const path = ensureAppPath();
        record(gap.id, path.added, path.connections, 'Added the API Gateway → application Lambda path.');
      }

      if (nodes.length === beforeNodeCount && edges.length === beforeEdgeCount) {
        // A gap may already be partially represented; continue only if this repair added a missing path.
        continue;
      }
    }

    // Complete an already-selected Transcribe service even when a stale requirement
    // snapshot caused the text-based coverage checker to miss the capability.
    if (serviceNode(nodes, 'transcribe')) {
      const beforeNodes = nodes.length;
      const beforeEdges = edges.length;
      const flow = ensureTranscribeWorkflow();
      record('speech-to-text-workflow', flow.added, flow.connections,
        'Completed the existing Amazon Transcribe workflow with media input, a backend job starter, and transcript output storage.',
        'Amazon Transcribe batch jobs accept supported S3 media files, including MP4. Confirm language, retention and timestamp settings.');
      if (nodes.length === beforeNodes && edges.length === beforeEdges) {
        // The workflow is already complete; no additional changes are required.
      }
    }

    // MediaConvert emits job-state events to EventBridge. Add a dedicated handler
    // so COMPLETE and ERROR events have an explicit destination in the graph.
    if (serviceNode(nodes, 'mediaconvert')) {
      const flow = ensureMediaConvertStatusFlow();
      record('mediaconvert-job-events', flow.added, flow.connections,
        'Added MediaConvert job-state events through EventBridge to a dedicated Lambda status handler.',
        'The event path represents job monitoring only. Output presets, codecs/containers, target resolutions, IAM role and failure policy still need configuration.');
    }
  } catch (error) {
    return {
      ok: false,
      changed: false,
      message: String(error?.message || 'The architecture could not be repaired within the MVP limits.'),
      plan: inputPlan,
      changes: [],
      beforeCoverage,
      afterCoverage: beforeCoverage,
      unresolvedItems: beforeCoverage.items.filter(item => item.status !== 'covered')
    };
  }

  const validation = validateArchitecture({ nodes, edges });
  const afterCoverage = analyzeFeatureCoverage(sourceIdea, { nodes, edges, requirements: normalizedRequirements }, normalizedRequirements);
  const unresolvedItems = afterCoverage.items.filter(item => item.status !== 'covered');
  const addedServices = uniqueStrings(changes.flatMap(change => change.addedServices));
  const repairedRecommendations = Array.isArray(inputPlan.serviceRecommendations)
    ? inputPlan.serviceRecommendations.map(item => ({ ...item, capabilityIds: [...(item.capabilityIds || [])] }))
    : [];
  const capabilities = normalizedRequirements.capabilities;
  const capabilityFor = kind => capabilities.find(item => {
    const descriptor = `${item.id} ${item.label} ${item.description}`.toLowerCase();
    return kind === 'transcript' ? /transcript|transcrib|speech|caption/.test(descriptor) : /resolution|rendition|adaptive|video quality/.test(descriptor);
  });
  for (const service of ['transcribe', 'mediaconvert']) {
    if (!nodes.some(node => node.service === service)) continue;
    const capability = capabilityFor(service === 'transcribe' ? 'transcript' : 'resolution');
    const existing = repairedRecommendations.find(item => item.serviceKey === service);
    const recommendation = {
      serviceKey: service,
      serviceName: service === 'transcribe' ? 'Amazon Transcribe' : 'AWS Elemental MediaConvert',
      capabilityIds: capability ? [capability.id] : [],
      necessity: 'required',
      rationale: service === 'transcribe'
        ? 'Performs the speech recognition that turns uploaded video audio into transcript text. Lambda starts and tracks the job; S3 holds the input and output.'
        : 'Transcodes source videos into multiple renditions so the player can adapt quality to device and network conditions. Lambda orchestrates jobs and S3 stores the output package.',
      tradeoff: service === 'transcribe'
        ? 'Cost depends on media minutes, language and transcription options.'
        : 'Cost depends on normalized minutes, codec, resolution, frame rate and output settings.',
      simplerAlternative: service === 'transcribe'
        ? 'If transcripts are not a must-have, postpone automatic transcription and allow manual captions.'
        : 'If multiple resolutions are not required, store and deliver the original video without transcoding.',
      source: 'rule-based-repair'
    };
    if (existing) Object.assign(existing, recommendation);
    else repairedRecommendations.push(recommendation);
  }
  // v1.1.6: dedicated-service recommendations derived from the capability ledger.
  const knownCapabilityIds = new Set(capabilities.map(item => item.id));
  const idsFor = predicate => ledgerRows.filter(predicate).map(item => item.capabilityId).filter(id => knownCapabilityIds.has(id));
  const dedicated = [
    { key: 'textract', name: 'Amazon Textract', ids: idsFor(row => row.archetype === 'document_extraction'),
      rationale: 'Performs OCR and structured extraction (including invoice and receipt fields). Lambda starts the analysis and handles results; S3 stores the source documents.',
      tradeoff: 'Cost depends on pages processed and the analysis feature used.',
      simplerAlternative: 'If documents are always digital text, parse them directly instead of using OCR.' },
    { key: 'dynamodb', name: 'Amazon DynamoDB', ids: idsFor(row => row.recipe === 'persistent-records' || row.archetype === 'persistent_records'),
      rationale: 'Stores extracted and generated records durably so they can be listed, summarised and searched.',
      tradeoff: 'Key design must match your access patterns; relational reporting may fit Amazon RDS better.',
      simplerAlternative: 'For a throwaway prototype, keep records in the browser until persistence is needed.' }
  ];
  for (const item of dedicated) {
    if (!nodes.some(node => node.service === item.key)) continue;
    const existing = repairedRecommendations.find(rec => rec.serviceKey === item.key);
    const recommendation = { serviceKey: item.key, serviceName: item.name, capabilityIds: [...new Set([...(existing?.capabilityIds || []), ...item.ids])].slice(0, 8), necessity: 'required', rationale: item.rationale, tradeoff: item.tradeoff, simplerAlternative: item.simplerAlternative, source: 'rule-based-repair' };
    if (existing) Object.assign(existing, recommendation); else repairedRecommendations.push(recommendation);
  }
  const dedicatedArchetypes = new Set(['document_extraction', 'speech_to_text', 'media_transcode']);
  const archetypeById = new Map(ledgerRows.map(row => [row.capabilityId, row.archetype]));
  for (const recommendation of repairedRecommendations) {
    if (recommendation.serviceKey === 'lambda') {
      recommendation.capabilityIds = recommendation.capabilityIds.filter(id => !dedicatedArchetypes.has(archetypeById.get(id)));
    }
  }
  for (const recommendation of repairedRecommendations) {
    if (recommendation.serviceKey === 'lambda') {
      recommendation.capabilityIds = recommendation.capabilityIds.filter(id => {
        const capability = capabilities.find(item => item.id === id);
        const descriptor = `${id} ${capability?.label || ''} ${capability?.description || ''}`.toLowerCase();
        return !/transcript|transcrib|speech|caption|multi-resolution|resolution|rendition|adaptive video/.test(descriptor);
      });
    }
  }

  const repairedPlan = {
    ...inputPlan,
    originalIdea: sourceIdea,
    nodes,
    edges,
    serviceRecommendations: repairedRecommendations,
    requirements: normalizedRequirements,
    selectedServices: uniqueStrings(nodes.map(node => node.service)),
    validation,
    featureCoverage: afterCoverage,
    assumptions: uniqueStrings(assumptions.concat('Automatic repair adds only high-confidence components inferred from explicitly requested capabilities. Review the assumptions before implementation.')).slice(0, 12),
    watchouts: uniqueStrings([
      ...watchouts,
      ...unresolvedItems.map(item => `Feature coverage: ${item.message} ${item.recommendation}`),
      ...(addedServices.length ? [`Automatic repair added ${addedServices.join(', ')}. Added services may introduce usage-based charges; verify live prices before deployment.`] : []),
      ...(afterCoverage.items.some(item => item.id === 'speech-to-text' || item.id === 'video-transcoding') ? ['Media-processing volume was not specified. Set video minutes processed per month before estimating Transcribe or MediaConvert costs.'] : [])
    ]).slice(0, 14),
    workload: inputPlan.workload ? {
      ...inputPlan.workload,
      bedrock: nodes.some(node => node.service === 'bedrock') ? {
        ...(inputPlan.workload.bedrock || {}),
        invocationsPerMonth: inputPlan.workload.bedrock?.invocationsPerMonth || ({ low: 100, medium: 2500, growth: 25000 }[inputPlan.workload.scenario] || 100),
        inputTokensPerInvocation: inputPlan.workload.bedrock?.inputTokensPerInvocation || 1500,
        outputTokensPerInvocation: inputPlan.workload.bedrock?.outputTokensPerInvocation || 350
      } : inputPlan.workload.bedrock,
      scheduledInvocationsPerMonth: nodes.some(node => node.service === 'scheduler')
        ? (inputPlan.workload.scheduledInvocationsPerMonth || ({ low: 100, medium: 2500, growth: 25000 }[inputPlan.workload.scenario] || 100))
        : inputPlan.workload.scheduledInvocationsPerMonth
    } : inputPlan.workload,
    repairedAt: new Date().toISOString()
  };

  return {
    ok: true,
    changed: changes.length > 0,
    message: changes.length
      ? `Applied ${changes.length} automatic repair${changes.length === 1 ? '' : 's'}. The architecture has been checked again.`
      : 'No high-confidence automatic repair could be applied. Review the remaining decisions.',
    plan: repairedPlan,
    changes,
    beforeCoverage,
    afterCoverage,
    unresolvedItems,
    beforeLedger: beforeCoverage.capabilityLedger || null,
    afterLedger: afterCoverage.capabilityLedger || null,
    unresolvedLedgerItems: (afterCoverage.capabilityLedger?.items || []).filter(item => item.status !== 'covered')
  };
}
