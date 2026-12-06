/**
 * Capability ledger (v1.1.6).
 *
 * Every capability extracted from the user's idea is assessed against the
 * architecture graph. Nothing is skipped: the denominator is always the number
 * of extracted capabilities (plus capabilities CloudWise derives, which are
 * labelled as such). Statuses are:
 *
 *   covered      graph shows the provider service and the required connections
 *   partial      provider (or data path) exists but a required connection is missing
 *   missing      no provider in the graph
 *   manual       needs a human product/architecture decision
 *   unsupported  outside the current service catalogue
 *
 * Archetype classification is still heuristic text matching, but it is applied
 * to EVERY extracted capability (label, description, evidence, implication),
 * unmatched capabilities fall back to "application logic" instead of vanishing,
 * and the status comes from graph predicates, never from the model's claim.
 */

const COMPUTE = ['lambda', 'ecs'];
const DATASTORES = ['dynamodb', 'rds'];

export const ARCHETYPES = [
  { id: 'speech_to_text', pattern: /transcri|speech[- ]to[- ]text|captions?\b|subtitle/i },
  { id: 'media_transcode', pattern: /transcod|resolutions?\b|renditions?\b|adaptive|video (?:quality|encoding)|multiple formats?/i },
  { id: 'document_extraction', pattern: /\bocr\b|text extraction|extract(?:ing)? (?:text|data|fields?|details?|tables?|amounts?|totals?)|invoice (?:detail|data|field)|receipt|scanned|key[- ]value|form extraction|document (?:understanding|intelligence)|read(?:s|ing)? (?:invoices?|receipts?|forms?)/i },
  { id: 'payments', pattern: /\bpayments?\b|checkout|billing|subscription payment/i },
  { id: 'generative_ai', pattern: /generative|chatbot|language model|\bllm\b|ai[- ](?:powered|assistant|generated|chat)|natural[- ]language (?:answer|question)/i },
  { id: 'event_streaming', pattern: /event stream|data stream|clickstream|telemetry|streaming (?:events|data)/i },
  { id: 'realtime', pattern: /real[- ]?time|live (?:chat|updates?)|presence|subscriptions?\b/i },
  { id: 'workflow', pattern: /approval|workflow|multi[- ]step|orchestrat/i },
  { id: 'authentication', pattern: /sign[- ]?(?:in|up)|log[- ]?in|authenticat|user accounts?|passwords?|identity/i },
  { id: 'notification', pattern: /remind|notif|alerts?\b|e-?mail (?:delivery|notification|sending)|\bsms\b|send(?:ing)? e-?mails?/i },
  { id: 'file_upload', pattern: /upload|attach(?:ment|ing)?\b|file (?:storage|sharing)|media upload/i },
  { id: 'search', pattern: /\bsearch|find (?:documents?|records?|items?)|full[- ]text|filter(?:ing)? by/i },
  { id: 'persistent_records', pattern: /\bstor(?:e|ing|age)\b|persist|save (?:data|records?)|record keeping|history of|catalog/i }
];

// Capabilities whose logic runs in application code but whose inputs live in a datastore.
const DATA_DEPENDENT = /categori[sz]|summar(?:y|ies|ize)|reports?\b|analytics|dashboard|history|expense|invoice detail|monthly|statistics|trends?/i;

export function classifyCapability(capability = {}) {
  const descriptor = `${capability.id || ''} ${capability.label || ''} ${capability.description || ''} ${capability.evidence || ''} ${capability.serviceImplication || ''}`;
  for (const archetype of ARCHETYPES) {
    if (archetype.pattern.test(descriptor)) return archetype.id;
  }
  return 'application_logic';
}

function graphHelpers(plan = {}) {
  const nodes = Array.isArray(plan.nodes) ? plan.nodes : [];
  const edges = Array.isArray(plan.edges) ? plan.edges : [];
  const byId = new Map(nodes.map(node => [node?.id, node]));
  const service = id => byId.get(id)?.service;
  const ofService = key => nodes.filter(node => node?.service === key);
  const edgeBetween = (a, b) => edges.some(e => (e?.source === a && e?.target === b));
  const connected = (a, b) => edgeBetween(a, b) || edgeBetween(b, a);
  const into = (targetNode, services) => edges.some(e => e?.target === targetNode.id && services.includes(service(e.source)));
  const outOf = (sourceNode, services) => edges.some(e => e?.source === sourceNode.id && services.includes(service(e.target)));
  const touchesCompute = node => edges.some(e => (e?.source === node.id && COMPUTE.includes(service(e.target))) || (e?.target === node.id && COMPUTE.includes(service(e.source))));
  const dbLinked = () => ofService('dynamodb').concat(ofService('rds')).some(db => edges.some(e => e?.target === db.id && COMPUTE.includes(service(e.source))));
  const hasDb = () => DATASTORES.some(key => ofService(key).length > 0);
  const apiToCompute = () => edges.some(e => service(e?.source) === 'apigateway' && COMPUTE.includes(service(e?.target)));
  return { nodes, edges, service, ofService, connected, into, outOf, touchesCompute, dbLinked, hasDb, apiToCompute };
}

const entry = (status, message, recipe = null, extra = {}) => ({ status, message, recipe, ...extra });

function assess(archetype, capability, g) {
  switch (archetype) {
    case 'file_upload': {
      const bucket = g.ofService('s3').find(n => /upload|user file|photo|image|document|attachment|media|video|source|input/i.test(`${n.id} ${n.detail || ''}`) && !/static|front.?end|website/i.test(`${n.id} ${n.detail || ''}`));
      if (bucket && g.touchesCompute(bucket)) return entry('covered', 'A dedicated S3 upload bucket is connected to backend compute.');
      if (bucket) return entry('partial', 'An S3 upload bucket exists but is not connected to backend compute.', 'file-uploads');
      return entry('missing', 'No dedicated S3 bucket for uploaded files is shown.', 'file-uploads');
    }
    case 'document_extraction': {
      const t = g.ofService('textract')[0];
      if (!t) return entry('missing', 'Scanned-document extraction needs Amazon Textract; backend Lambda alone cannot perform OCR or invoice-field extraction.', 'textract-workflow');
      const fromS3 = g.into(t, ['s3']);
      const fromCompute = g.into(t, COMPUTE);
      if (fromS3 && fromCompute) return entry('covered', 'Backend compute calls Textract and an S3 document source feeds it. Extraction settings are not configured by the diagram.');
      return entry('partial', 'Textract is present but its S3 source or backend invocation path is incomplete.', 'textract-workflow');
    }
    case 'speech_to_text': {
      const t = g.ofService('transcribe')[0];
      if (!t) return entry('missing', 'Speech recognition needs Amazon Transcribe; Lambda only orchestrates the job.', 'transcribe-workflow');
      if (g.into(t, ['s3']) && g.into(t, COMPUTE) && g.outOf(t, ['s3'])) return entry('covered', 'Backend starts Transcribe with S3 input and transcript output.');
      return entry('partial', 'Transcribe is present but its input, job-starter or output path is incomplete.', 'transcribe-workflow');
    }
    case 'media_transcode': {
      const m = g.ofService('mediaconvert')[0];
      if (!m) return entry('missing', 'Multi-resolution video needs AWS Elemental MediaConvert.', 'mediaconvert-workflow');
      if (g.into(m, ['s3']) && g.into(m, COMPUTE) && g.outOf(m, ['s3'])) return entry('covered', 'Backend starts MediaConvert with S3 input and output. Presets and resolutions still need configuration.');
      return entry('partial', 'MediaConvert is present but its S3 input/output or job-starter path is incomplete.', 'mediaconvert-workflow');
    }
    case 'authentication': {
      const c = g.ofService('cognito')[0];
      if (c && g.edges.some(e => e?.source === c.id || e?.target === c.id)) return entry('covered', 'Amazon Cognito is connected to the application path.');
      return entry(c ? 'partial' : 'missing', c ? 'Cognito is present but not connected.' : 'No identity service is shown.', 'authentication');
    }
    case 'notification': {
      const wantsTimer = /remind|due|schedule/i.test(`${capability.label} ${capability.description}`);
      const delivery = ['ses', 'sns'].map(k => g.ofService(k)[0]).find(Boolean);
      if (wantsTimer) {
        const scheduler = g.ofService('scheduler')[0];
        return scheduler && delivery
          ? entry('covered', 'EventBridge Scheduler and a delivery service are shown.')
          : entry('partial', 'Timed reminders need EventBridge Scheduler, a worker and a delivery service (SES or SNS).', 'scheduled-reminders');
      }
      return delivery && g.into(delivery, COMPUTE)
        ? entry('covered', 'Backend compute is connected to a delivery service.')
        : entry('missing', 'No connected delivery service (SES for email, SNS for SMS) is shown.', 'email-delivery');
    }
    case 'search': {
      const o = g.ofService('opensearch')[0];
      if (o && g.into(o, COMPUTE)) return entry('covered', 'OpenSearch is connected as a search index.');
      if (g.dbLinked()) return entry('manual', 'Basic search can use database queries and indexes. Add OpenSearch only if you need full-text, relevance-ranked or faceted search (it has a notable baseline cost).');
      return entry('missing', 'Search needs a data store to query first.', 'persistent-records');
    }
    case 'persistent_records': {
      if (g.dbLinked()) return entry('covered', 'Backend compute has a path to a managed database.');
      return entry(g.hasDb() ? 'partial' : 'missing', g.hasDb() ? 'A database exists but backend compute is not connected to it.' : 'No persistent data store is shown.', 'persistent-records');
    }
    case 'generative_ai': {
      const b = g.ofService('bedrock')[0];
      return b && g.into(b, COMPUTE) ? entry('covered', 'Backend compute calls Amazon Bedrock.') : entry(b ? 'partial' : 'missing', 'Bedrock must be called from backend compute, not the browser.', 'generative-ai');
    }
    case 'realtime': {
      const a = g.ofService('appsync')[0];
      return a && g.outOf(a, ['lambda', 'dynamodb']) ? entry('covered', 'AppSync is connected to a data source.') : entry('manual', 'Real-time updates need a transport decision (AppSync subscriptions or API Gateway WebSockets).');
    }
    case 'event_streaming': {
      const k = g.ofService('kinesis')[0];
      if (k && g.into(k, COMPUTE) && g.outOf(k, COMPUTE)) return entry('covered', 'A producer writes to Kinesis and a consumer reads from it.');
      return entry(k ? 'partial' : 'missing', 'A retained event stream needs a producer and a consumer.', 'kinesis-stream');
    }
    case 'workflow': {
      const s = g.ofService('stepfunctions')[0];
      return s && g.into(s, COMPUTE) && g.outOf(s, ['lambda', 'ecs', 'sqs']) ? entry('covered', 'A backend starts a Step Functions state machine with task targets.') : entry('manual', 'Multi-step workflows need decisions about stages, waits and approvals before choosing an orchestrator.');
    }
    case 'payments':
      return entry('unsupported', 'Payment processing is outside the CloudWise catalogue. Choose and review a payment provider separately.');
    default: {
      const dataDependent = DATA_DEPENDENT.test(`${capability.label} ${capability.description}`);
      if (!g.apiToCompute()) return entry('missing', 'No API-to-backend path exists to run this logic.', 'app-path');
      if (dataDependent && !g.dbLinked()) return entry('partial', 'Runs in your application code, but its input data needs a persistent data store that is not connected.', 'persistent-records', { verification: 'application-code' });
      return entry('covered', 'Implemented by your own backend code behind the API. CloudWise cannot verify the logic itself.', null, { verification: 'application-code' });
    }
  }
}

/**
 * Derive persistence when stored data is clearly implied but not itself a capability.
 * Derived items are labelled source "derived" and never presented as user requirements.
 */
function derivedPersistence(requirements, capabilities, archetypes) {
  if (archetypes.some((archetype, index) => archetype === 'persistent_records' && capabilities[index]?.priority === 'must-have')) return null;
  const mustHave = capabilities.filter(capability => capability?.priority === 'must-have');
  if (!mustHave.length) return null;
  const mustHaveArchetypes = mustHave.map(classifyCapability);
  const entities = Array.isArray(requirements?.dataEntities) ? requirements.dataEntities.length : 0;
  const needsStore = mustHaveArchetypes.includes('document_extraction')
    || mustHaveArchetypes.includes('search')
    || mustHave.some(c => DATA_DEPENDENT.test(`${c.label} ${c.description}`))
    || entities >= 2;
  if (!needsStore) return null;
  return {
    id: 'derived-persistent-records',
    label: 'Persistent records (derived by CloudWise)',
    description: 'Extracted or generated data (e.g. documents metadata, results, summaries) must be stored somewhere durable.',
    priority: 'must-have',
    source: 'derived',
    evidence: ''
  };
}

export function buildCapabilityLedger(requirements, plan = {}) {
  const capabilities = Array.isArray(requirements?.capabilities) ? requirements.capabilities : [];
  if (!capabilities.length) return null;
  const g = graphHelpers(plan);
  const archetypes = capabilities.map(classifyCapability);
  const derived = derivedPersistence(requirements, capabilities, archetypes);
  const rows = capabilities.map((capability, index) => ({ capability, archetype: archetypes[index] }));
  if (derived) rows.push({ capability: derived, archetype: 'persistent_records' });

  const items = rows.map(({ capability, archetype }) => {
    const result = assess(archetype, capability, g);
    return {
      capabilityId: capability.id,
      label: capability.label,
      archetype,
      priority: capability.priority,
      source: capability.source,
      status: result.status,
      message: result.message,
      recipe: result.recipe,
      // The recipe is still shown as guidance, but automatic repair is limited
      // to must-have capabilities. Lower priorities remain visible for review.
      repairable: Boolean(result.recipe) && capability.priority === 'must-have',
      repairBlockedReason: result.recipe && capability.priority !== 'must-have'
        ? 'Automatic repair is limited to must-have capabilities. Review this lower-priority item before adding services.'
        : '',
      verification: result.verification || 'graph'
    };
  });
  const counts = { covered: 0, partial: 0, missing: 0, manual: 0, unsupported: 0 };
  for (const item of items) counts[item.status] += 1;
  return {
    total: items.length,
    extractedCount: capabilities.length,
    derivedCount: derived ? 1 : 0,
    droppedCapabilityCount: Number(requirements?.droppedCapabilityCount) || 0,
    counts,
    items
  };
}
