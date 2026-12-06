import {
  acceptCurrentInterpretation,
  assessDiscoveryReadiness,
  buildDiscoveryAcknowledgement,
  chooseNextDiscoveryQuestion,
  createEmptyRequirementSpec,
  extractExplicitRequirementsFromMessages,
  mergeRequirementSpecs,
  normalizeRequirementSpec
} from './requirement-discovery.mjs';

const RETRYABLE_BEDROCK_ERRORS = new Set([
  'InternalServerException',
  'ServiceUnavailableException',
  'ThrottlingException',
  'ModelNotReadyException'
]);

export function sanitizeDiscoveryHistory(history = [], options = {}) {
  const maxMessages = Number.isInteger(options.maxMessages) ? options.maxMessages : 30;
  const maxChars = Number.isInteger(options.maxChars) ? options.maxChars : 1200;
  const normalized = [];

  for (const item of Array.isArray(history) ? history : []) {
    if (!item || !['user', 'assistant'].includes(item.role)) continue;
    if (typeof item.content !== 'string') continue;
    const content = item.content.trim().slice(0, maxChars);
    if (!content) continue;
    const previous = normalized.at(-1);
    if (previous?.role === item.role && previous.content === content) continue;
    normalized.push({ role: item.role, content });
  }

  if (normalized.length <= maxMessages) return normalized;
  const firstUserIndex = normalized.findIndex(item => item.role === 'user');
  const firstUser = firstUserIndex >= 0 ? normalized[firstUserIndex] : null;
  const tail = normalized.slice(-(maxMessages - (firstUser ? 1 : 0)));
  if (firstUser && !tail.some(item => item === firstUser)) return [firstUser, ...tail];
  return tail;
}

export function collectDiscoveryUserMessages(history = [], message = '') {
  const items = sanitizeDiscoveryHistory(history);
  const users = items.filter(item => item.role === 'user').map(item => item.content);
  const latest = typeof message === 'string' ? message.trim().slice(0, 1200) : '';
  if (latest && users.at(-1) !== latest) users.push(latest);
  return users;
}

function isStandaloneKnowledgeQuestion(message) {
  const value = String(message || '').trim();
  if (!value) return false;
  return /^(?:what is|what are|who is|who are|how does|why does|define|explain|tell me about)\b/i.test(value)
    && !/\b(?:build|create|develop|make|design|implement|add)\b.{0,60}\b(?:app|application|website|platform|portal|system|feature)\b/i.test(value);
}

export function classifyLocalDiscoveryIntent({ message = '', history = [], spec = {} } = {}) {
  if (isStandaloneKnowledgeQuestion(message)) return 'question';

  const userMessages = collectDiscoveryUserMessages(history, message);
  const transcript = userMessages.join('\n').toLowerCase();
  const populatedSpec = ['problem', 'targetUsers', 'capabilities', 'workflows'].some(field => {
    const value = spec?.[field];
    return Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value.trim().length > 0;
  });
  const explicitProjectLanguage = /\b(?:i want to|i wanna|i need to|let'?s build|build me|build|create|develop|make|design|launch|implement)\b.{0,100}\b(?:app|application|website|platform|portal|dashboard|tool|system|software|product)\b/i.test(message)
    || /\b(?:app|application|website|platform|portal|dashboard|software product|digital workflow)\b/i.test(message);
  const existingProjectContext = populatedSpec
    || userMessages.slice(0, -1).some(item => /\b(?:build|create|develop|make|design|launch)\b.{0,100}\b(?:app|application|website|platform|portal|system|software)\b|\b(?:app|application|website|platform|portal|dashboard)\b/i.test(item));

  if (explicitProjectLanguage || existingProjectContext) return 'project';
  if (/^(?:what|how|why|when|where|who)\b/i.test(String(message).trim())) return 'question';
  if (/\b(?:app|application|website|platform|portal|dashboard|tool|system|software)\b/i.test(transcript)) return 'project';
  return 'ambiguous';
}

export function isRetryableBedrockError(error) {
  const name = String(error?.name || error?.code || '');
  return RETRYABLE_BEDROCK_ERRORS.has(name) || error?.$retryable?.throttling === true;
}

export async function sendWithBoundedRetry(operation, options = {}) {
  const maxAttempts = Math.max(1, Math.min(3, options.maxAttempts ?? 2));
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 250);
  const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));
  const random = options.random || Math.random;
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isRetryableBedrockError(error)) throw error;
      const jitter = 0.75 + (Math.max(0, Math.min(1, random())) * 0.5);
      await sleep(Math.round(baseDelayMs * (2 ** (attempt - 1)) * jitter));
    }
  }
  throw lastError;
}

export function buildLocalDiscoveryFallback({ message = '', history = [], spec = {}, error = null } = {}) {
  const safeHistory = sanitizeDiscoveryHistory(history);
  const userMessages = collectDiscoveryUserMessages(safeHistory, message);
  const priorUsers = userMessages.slice(0, -1);
  const previous = normalizeRequirementSpec(spec || createEmptyRequirementSpec(), userMessages);
  const explicitRaw = extractExplicitRequirementsFromMessages(userMessages);
  const explicit = normalizeRequirementSpec(explicitRaw, userMessages);
  const merged = mergeRequirementSpecs(previous, { ...explicit, replaceFields: explicitRaw.replaceFields }, userMessages);
  const intent = classifyLocalDiscoveryIntent({ message, history: safeHistory, spec: merged });
  const resolved = intent === 'project'
    ? acceptCurrentInterpretation(merged, message, userMessages)
    : merged;
  const readiness = assessDiscoveryReadiness(resolved);
  const acknowledgement = intent === 'project'
    ? buildDiscoveryAcknowledgement(resolved, readiness)
    : intent === 'question'
      ? 'I can help with that question, but the AI coach is temporarily unavailable. Your project requirement notes have been kept unchanged.'
      : 'I could not confidently identify whether this is a project request or a general question. The AI coach is temporarily unavailable, and no architecture has been generated.';
  const notice = 'Bedrock is temporarily unavailable, so I used local evidence checks for this turn. Your notes are preserved; review the summary before generating anything.';
  const nextQuestion = intent === 'project'
    ? chooseNextDiscoveryQuestion(readiness, '', safeHistory)
    : '';

  return {
    intent,
    message: `${acknowledgement} ${notice}`.slice(0, 900),
    nextQuestion,
    spec: resolved,
    readiness,
    degraded: true,
    modelStatus: 'local-fallback',
    fallbackReason: String(error?.code || error?.name || 'MODEL_UNAVAILABLE').slice(0, 80)
  };
}
