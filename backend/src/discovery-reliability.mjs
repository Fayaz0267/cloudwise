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
  'ModelNotReadyException',
  'ModelTimeoutException'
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
  // v1.3.1: user messages are the only evidence source for confirmed requirements, so shed the
  // oldest assistant messages first. Only if user messages alone exceed the limit are the oldest
  // user messages (after the very first one, which carries the original idea) dropped.
  // The original idea and the last two turns (latest user message + latest coach reply) are protected.
  const firstUserIndex = normalized.findIndex(item => item.role === 'user');
  const protectedIndexes = new Set([firstUserIndex, normalized.length - 1, normalized.length - 2]);
  const dropIndexes = new Set();
  let excess = normalized.length - maxMessages;
  for (const role of ['assistant', 'user']) {
    for (let index = 0; index < normalized.length && excess > 0; index += 1) {
      if (normalized[index].role === role && !protectedIndexes.has(index) && !dropIndexes.has(index)) {
        dropIndexes.add(index);
        excess -= 1;
      }
    }
  }
  return normalized.filter((_, index) => !dropIndexes.has(index));
}

/**
 * Build a message list that Bedrock Converse will accept: it must start with a user message and
 * alternate roles. Consecutive same-role messages are merged, a leading assistant message is
 * dropped, and only the most recent turns are kept (the full user transcript travels in the
 * context block, so older assistant turns are not needed by the model).
 */
export function toConverseMessages(history = [], options = {}) {
  const maxMessages = Number.isInteger(options.maxMessages) ? options.maxMessages : 12;
  const recent = sanitizeDiscoveryHistory(history, { maxMessages: 1000, maxChars: options.maxChars || 1200 }).slice(-maxMessages);
  const merged = [];
  for (const item of recent) {
    const previous = merged.at(-1);
    if (previous && previous.role === item.role) previous.content = `${previous.content}\n\n${item.content}`;
    else merged.push({ role: item.role, content: item.content });
  }
  while (merged.length && merged[0].role !== 'user') merged.shift();
  return merged;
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

const PROJECT_REFERENT = /\b(?:this|my|our|the|that)\s+(?:app|application|website|platform|portal|system|project|product|software|dashboard)\b|\b(?:we(?:'re| are)|i(?:'m| am))\s+building\b/i;

export function classifyLocalDiscoveryIntent({ message = '', history = [], spec = {} } = {}) {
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

  // v1.3.1: "How does login work for the app we are building?" is a project turn, not a
  // standalone knowledge question, whenever a project session is already active.
  if (isStandaloneKnowledgeQuestion(message) && !(existingProjectContext && PROJECT_REFERENT.test(message))) return 'question';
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

/**
 * Classify why the model path failed so the user is told the truth:
 *  transient   - retry later (capacity, throttling, timeout)
 *  setup       - backend dependencies (npm install) are missing
 *  credentials - missing or expired AWS credentials: retrying will not help
 *  access      - permissions / model access / wrong model or Region: retrying will not help
 *  request     - Bedrock rejected the request shape (a CloudWise bug to report)
 *  output      - the model replied but not in a usable structure
 *  unknown     - anything else
 */
export function classifyFallbackError(error) {
  const code = String(error?.code || error?.name || '');
  const text = String(error?.message || '');
  if (code.startsWith('DISCOVERY_')) return 'output';
  if (code === 'ERR_MODULE_NOT_FOUND' || /Cannot find package '@aws-sdk/.test(text)) return 'setup';
  if (isRetryableBedrockError(error) || /^(?:TimeoutError|AbortError|RequestTimeout)/.test(code)) return 'transient';
  if (/^(?:CredentialsProviderError|ExpiredToken|UnrecognizedClient|InvalidSignature|InvalidClientTokenId)/.test(code)
    || (!code && /Could not load credentials|credentials/i.test(text))) return 'credentials';
  if (/^(?:AccessDenied|ResourceNotFound|NotAuthorized)/.test(code)) return 'access';
  if (code === 'ValidationException') return 'request';
  return 'unknown';
}

export function describeFallback(error) {
  const kind = classifyFallbackError(error);
  const code = String(error?.code || error?.name || 'MODEL_UNAVAILABLE').slice(0, 80);
  const notices = {
    transient: 'Bedrock is temporarily unavailable, so I used local evidence checks for this turn. Your notes are preserved; review the summary before generating anything.',
    setup: 'The AWS SDK is not installed for the backend, so the AI coach cannot run. Open a terminal in the project folder, run "cd backend" then "npm install", and restart the server. I used local evidence checks for this turn and your notes are preserved.',
    credentials: `AWS credentials were not found or have expired (${code}). Retrying will not help: sign in again or check AWS_PROFILE, then restart the server. I used local evidence checks for this turn and your notes are preserved.`,
    access: `Bedrock rejected the call (${code}). Retrying will not help: check that your AWS profile can call bedrock:InvokeModel and that model access for the configured model is enabled in this Region. I used local evidence checks for this turn and your notes are preserved.`,
    request: `Bedrock rejected the request format (${code}). This is a CloudWise problem, not an outage. I used local evidence checks for this turn and your notes are preserved.`,
    output: 'The AI coach replied in an unusable format, so I used local evidence checks for this turn. Your notes are preserved; rephrasing briefly may help.',
    unknown: `The AI coach could not be reached (${code}), so I used local evidence checks for this turn. Your notes are preserved.`
  };
  return { kind, code, notice: notices[kind] };
}

export function buildLocalDiscoveryFallback({ message = '', history = [], spec = {}, error = null } = {}) {
  const safeHistory = sanitizeDiscoveryHistory(history);
  const userMessages = collectDiscoveryUserMessages(safeHistory, message);
  const previous = normalizeRequirementSpec(spec || createEmptyRequirementSpec(), userMessages);
  const explicitRaw = extractExplicitRequirementsFromMessages(userMessages);
  const explicit = normalizeRequirementSpec(explicitRaw, userMessages);
  const merged = mergeRequirementSpecs(previous, { ...explicit, replaceFields: explicitRaw.replaceFields }, userMessages);
  const intent = classifyLocalDiscoveryIntent({ message, history: safeHistory, spec: merged });
  const resolved = intent === 'project'
    ? acceptCurrentInterpretation(merged, message, userMessages)
    : merged;
  const readiness = assessDiscoveryReadiness(resolved);
  const fallback = describeFallback(error);
  const acknowledgement = intent === 'project'
    ? buildDiscoveryAcknowledgement(resolved, readiness)
    : intent === 'question'
      ? 'I can help with that question, but the AI coach is unavailable right now. Your project requirement notes have been kept unchanged.'
      : 'I could not confidently identify whether this is a project request or a general question. The AI coach is unavailable, and no architecture has been generated.';
  const nextQuestion = intent === 'project'
    ? chooseNextDiscoveryQuestion(readiness, '', safeHistory)
    : '';

  return {
    intent,
    message: `${acknowledgement} ${fallback.notice}`.slice(0, 900),
    nextQuestion,
    spec: resolved,
    readiness,
    degraded: true,
    modelStatus: 'local-fallback',
    fallbackReason: fallback.code,
    fallbackKind: fallback.kind,
    fallbackNotice: fallback.notice
  };
}
