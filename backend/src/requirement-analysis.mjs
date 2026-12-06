import { SERVICE_CATALOGUE } from './service-catalogue.mjs';

/**
 * Normalizes the structured requirement analysis returned by Bedrock.
 * Model output is treated as untrusted input: only bounded strings and known
 * fields are retained. Evidence is shown as a direct quote only when it exists
 * verbatim in the submitted idea.
 */
const PRIORITIES = new Set(['must-have', 'should-have', 'nice-to-have']);
const SOURCES = new Set(['explicit', 'inferred']);
const MAX_ITEMS = 10;

const cleanText = (value, max = 240) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';

function capabilitySlug(value) {
  return cleanText(value, 100)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

function normalizeCapabilityId(value, label) {
  const supplied = capabilitySlug(value);
  // Numeric placeholders such as "1" are not stable identifiers.
  return supplied && /[a-z]/.test(supplied) ? supplied : capabilitySlug(label);
}

function findExplicitMediaEvidence(idea, descriptor) {
  const text = String(idea || '');
  const context = String(descriptor || '').toLowerCase();
  const transcriptPatterns = [
    /\bautomatically generated transcripts?\b/i,
    /\bauto[- ]generated transcripts?\b/i,
    /\b(?:automatic(?:ally)?\s+)?transcript(?:ion)? generation\b/i,
    /\b(?:automatic(?:ally)?\s+)?transcription\b/i,
    /\b(?:generate|create|produce|receive|provide)\s+(?:automatic(?:ally)? generated\s+)?(?:video\s+)?transcripts?\b/i,
    /\btranscripts?\s+(?:for|from|of)\s+(?:uploaded\s+)?(?:audio|videos?)\b/i,
    /\bvideo captions?\b/i
  ];
  const resolutionPatterns = [
    /\b(?:watch|stream|play|serve|deliver)\s+videos?\s+(?:in|at)\s+(?:different|multiple|various)\s+resolutions?\b/i,
    /\bvideos?\s+(?:in|at)\s+(?:different|multiple|various)\s+resolutions?\b/i,
    /\b(?:different|multiple|various)\s+(?:video\s+)?resolutions?\s+(?:depending\s+on|based\s+on|for)\s+(?:the\s+)?devices?\b/i,
    /\badaptive[- ]bitrate(?:\s+video)?\b/i
  ];

  const patterns = /transcript|transcrib|caption|speech/.test(context)
    ? transcriptPatterns
    : /video|resolution|rendition|adaptive/.test(context)
      ? resolutionPatterns
      : [];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[0]) return match[0];
  }
  return '';
}

function ensureExplicitMediaCapabilities(capabilities, idea) {
  const definitions = [
    {
      kind: 'transcript',
      id: 'video-transcripts',
      label: 'Generate video transcripts',
      description: 'Automatically convert speech in uploaded educational videos into searchable transcript text.',
      serviceImplication: 'Requires Amazon Transcribe, backend job orchestration, S3 media input and transcript output.',
      question: 'Which languages should video transcription support, and should transcripts include word-level timestamps?'
    },
    {
      kind: 'resolution',
      id: 'multi-resolution-video',
      label: 'Serve videos in multiple resolutions',
      description: 'Provide video renditions that let the player adapt playback quality to the viewer device and connection.',
      serviceImplication: 'Requires video transcoding into multiple renditions, S3 output storage and a delivery path such as CloudFront.',
      question: 'Which target resolutions and adaptive streaming formats (HLS or DASH) should be generated?'
    }
  ];

  const output = [...capabilities];
  const openQuestions = [];
  for (const definition of definitions) {
    const evidence = findExplicitMediaEvidence(idea, definition.kind === 'transcript' ? 'transcripts' : 'video resolutions');
    if (!evidence) continue;
    const existingIndex = output.findIndex(item => {
      const descriptor = `${item.id} ${item.label} ${item.description} ${item.serviceImplication}`.toLowerCase();
      return definition.kind === 'transcript'
        ? /transcript|transcrib|caption|speech/.test(descriptor)
        : /resolution|rendition|adaptive|video quality/.test(descriptor);
    });

    if (existingIndex >= 0) {
      const existing = output[existingIndex];
      output[existingIndex] = {
        ...existing,
        priority: 'must-have',
        source: 'explicit',
        evidence,
        serviceImplication: definition.serviceImplication
      };
    } else if (output.length < MAX_ITEMS) {
      output.push({
        id: definition.id,
        label: definition.label,
        description: definition.description,
        priority: 'must-have',
        source: 'explicit',
        evidence,
        serviceImplication: definition.serviceImplication
      });
    }
    openQuestions.push(definition.question);
  }
  return { capabilities: output.slice(0, MAX_ITEMS), openQuestions };
}

function cleanList(value, maxItems = 8, maxLength = 140) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const output = [];
  for (const item of value) {
    const text = cleanText(item, maxLength);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    output.push(text);
    if (output.length >= maxItems) break;
  }
  return output;
}

export function normalizeRequirementAnalysis(raw = {}, idea = '', options = {}) {
  const submittedIdea = String(idea || '');
  const lowerIdea = submittedIdea.toLowerCase();
  const capabilities = [];
  const seen = new Set();
  let droppedCapabilities = 0;

  for (const item of Array.isArray(raw.capabilities) ? raw.capabilities : []) {
    if (!item || typeof item !== 'object') continue;
    const label = cleanText(item.label, 100);
    const id = normalizeCapabilityId(item.id, label);
    const description = cleanText(item.description, 220);
    if (!id || !label || !description || seen.has(id)) continue;
    const priority = PRIORITIES.has(item.priority) ? item.priority : 'should-have';
    let evidence = cleanText(item.evidence, 140);
    const evidenceMatchesIdea = Boolean(evidence && lowerIdea.includes(evidence.toLowerCase()));
    // A saved architecture may be repaired after its original prompt has been
    // shortened or migrated. Preserve only evidence already normalized as
    // explicit by an earlier generation pass; fresh Bedrock output must still
    // match the submitted prompt verbatim.
    const preserveSavedEvidence = options.preserveValidatedEvidence === true && item.source === 'explicit' && Boolean(evidence);
    if (evidence && !evidenceMatchesIdea && !preserveSavedEvidence) evidence = '';
    // v1.1.6: the evidence check, not the model's own claim, decides provenance.
    // A capability the model labels "explicit" without verifiable evidence is an inference.
    const source = evidence && (evidenceMatchesIdea || preserveSavedEvidence) ? 'explicit' : 'inferred';
    if (capabilities.length >= MAX_ITEMS) { droppedCapabilities += 1; seen.add(id); continue; }
    capabilities.push({
      id,
      label,
      description,
      priority,
      source,
      evidence,
      serviceImplication: cleanText(item.serviceImplication, 180)
    });
    seen.add(id);
  }

  const media = ensureExplicitMediaCapabilities(capabilities, submittedIdea);
  return {
    purpose: cleanText(raw.purpose, 320) || 'A software product described by the user.',
    actors: cleanList(raw.actors, 6, 90),
    capabilities: media.capabilities,
    droppedCapabilityCount: droppedCapabilities,
    dataEntities: cleanList(raw.dataEntities, 8, 80),
    integrations: cleanList(raw.integrations, 8, 100),
    constraints: cleanList(raw.constraints, 8, 160),
    openQuestions: cleanList([...(Array.isArray(raw.openQuestions) ? raw.openQuestions : []), ...media.openQuestions], 8, 180)
  };
}


const NECESSITY = new Set(['required', 'recommended', 'optional']);

/**
 * Retains only model-recommended services that are actually present in the
 * sanitized architecture. This makes the mapping inspectable without allowing
 * the model to smuggle unsupported services into the graph.
 */
export function normalizeServiceRecommendations(raw = [], requirements = {}, nodes = []) {
  const capabilityIds = new Set((requirements.capabilities || []).map(item => item.id));
  const nodesByService = new Map();
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!SERVICE_CATALOGUE[node?.service]) continue;
    if (!nodesByService.has(node.service)) nodesByService.set(node.service, []);
    nodesByService.get(node.service).push(node);
  }

  const supplied = new Map();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const serviceKey = cleanText(item.serviceKey || item.service, 48).toLowerCase();
    if (!SERVICE_CATALOGUE[serviceKey] || !nodesByService.has(serviceKey) || supplied.has(serviceKey)) continue;
    const ids = Array.isArray(item.capabilityIds)
      ? [...new Set(item.capabilityIds.map(value => cleanText(value, 48)).filter(id => capabilityIds.has(id)))].slice(0, 8)
      : [];
    supplied.set(serviceKey, {
      serviceKey,
      serviceName: SERVICE_CATALOGUE[serviceKey].name,
      capabilityIds: ids,
      necessity: NECESSITY.has(item.necessity) ? item.necessity : 'recommended',
      rationale: cleanText(item.rationale, 280),
      tradeoff: cleanText(item.tradeoff, 220),
      simplerAlternative: cleanText(item.simplerAlternative, 220),
      source: 'bedrock'
    });
  }

  const output = [];
  for (const [serviceKey, serviceNodes] of nodesByService) {
    const recommendation = supplied.get(serviceKey);
    if (recommendation) {
      output.push(recommendation);
      continue;
    }
    const node = serviceNodes[0];
    output.push({
      serviceKey,
      serviceName: SERVICE_CATALOGUE[serviceKey].name,
      capabilityIds: [],
      necessity: 'recommended',
      rationale: cleanText(node.why || node.detail, 280) || `Selected to support the architecture for this application.`,
      tradeoff: cleanText(node.notes, 220),
      simplerAlternative: cleanText(node.simplerAlternative, 220) || SERVICE_CATALOGUE[serviceKey].avoidWhen,
      source: 'node-fallback'
    });
  }
  return output.slice(0, 15);
}
