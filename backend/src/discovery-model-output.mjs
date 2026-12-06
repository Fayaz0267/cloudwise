/**
 * Structured Amazon Nova Lite output contract for the discovery coach.
 *
 * Nova Lite does not support Bedrock's constrained JSON structured-output mode.
 * Use a forced Converse tool call instead and consume toolUse.input directly.
 * This keeps discovery responses separate from the architecture JSON parser.
 */
export const DISCOVERY_TOOL_NAME = 'submit_discovery_turn';

const STATUS = ['confirmed', 'inferred', 'assumed', 'unknown'];
const TEXT_FIELDS = [
  'problem', 'dataDecision', 'securityDecision', 'scale', 'budget', 'constraints'
];
const ARRAY_FIELDS = [
  'targetUsers', 'roles', 'capabilities', 'workflows', 'dataEntities',
  'integrations', 'outOfScope', 'acceptanceCriteria'
];
const ALL_FIELDS = [...TEXT_FIELDS, ...ARRAY_FIELDS];

const stringArray = {
  type: 'array',
  items: { type: 'string' }
};

const fieldStatusProperties = Object.fromEntries(
  ALL_FIELDS.map(field => [field, { type: 'string', enum: STATUS }])
);
const evidenceProperties = Object.fromEntries(
  ALL_FIELDS.map(field => [field, { type: 'string' }])
);

export const DISCOVERY_TOOL_CONFIG = Object.freeze({
  tools: [{
    toolSpec: {
      name: DISCOVERY_TOOL_NAME,
      description: 'Return the discovery coach turn and updated product requirements. Do not create AWS architecture.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            intent: { type: 'string', enum: ['question', 'project', 'ambiguous'] },
            message: { type: 'string' },
            nextQuestion: { type: 'string' },
            replaceFields: {
              type: 'array',
              items: { type: 'string', enum: ALL_FIELDS },
              description: 'Fields to replace as a whole only when the user explicitly corrected or replaced the previous list/value.'
            },
            spec: {
              type: 'object',
              properties: {
                problem: { type: 'string' },
                targetUsers: stringArray,
                roles: stringArray,
                capabilities: stringArray,
                workflows: stringArray,
                dataEntities: stringArray,
                dataDecision: { type: 'string' },
                integrations: stringArray,
                securityDecision: { type: 'string' },
                scale: { type: 'string' },
                budget: { type: 'string' },
                constraints: { type: 'string' },
                outOfScope: stringArray,
                acceptanceCriteria: stringArray,
                fieldStatus: {
                  type: 'object',
                  description: 'Statuses only for fields included in this turn; omit unchanged fields.',
                  properties: fieldStatusProperties
                },
                evidence: {
                  type: 'object',
                  description: 'Short verbatim user quotes only for newly confirmed fields; omit unchanged fields.',
                  properties: evidenceProperties
                },
                assumptions: stringArray,
                unknowns: stringArray
              },
              description: 'A partial update is expected. Include only fields learned, corrected or accepted in this turn. The server merges this with prior notes, so do not repeat or fabricate unchanged fields.'
            }
          },
          required: ['spec']
        }
      }
    }
  }],
  toolChoice: { tool: { name: DISCOVERY_TOOL_NAME } }
});

export class DiscoveryOutputError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'DiscoveryOutputError';
    this.code = code;
  }
}

/**
 * Return a usable discovery update from a forced tool call.
 *
 * Nova Lite tool inputs are not treated as a full replacement document: the
 * coach is allowed to return only the fields changed in this turn. Missing
 * top-level convenience fields are filled from the existing conversation and
 * the server's merge layer preserves all prior requirement notes.
 */
export function extractDiscoveryToolInput(result, options = {}) {
  if (result?.stopReason === 'max_tokens') {
    throw new DiscoveryOutputError(
      'DISCOVERY_OUTPUT_TRUNCATED',
      'The coach response was cut off before it could finish. Your project notes are still here; send a shorter reply or try again.'
    );
  }

  const blocks = Array.isArray(result?.output?.message?.content)
    ? result.output.message.content
    : [];
  const toolUse = blocks.find(block => block?.toolUse?.name === DISCOVERY_TOOL_NAME)?.toolUse;
  if (result?.stopReason !== 'tool_use' || !toolUse) {
    throw new DiscoveryOutputError(
      'DISCOVERY_TOOL_MISSING',
      'The coach could not structure that reply. Your project notes have not been turned into an architecture. Please send the same answer again, or rephrase it briefly.'
    );
  }

  const input = toolUse.input && typeof toolUse.input === 'object' && !Array.isArray(toolUse.input)
    ? toolUse.input
    : {};
  const fallbackSpec = options.fallbackSpec && typeof options.fallbackSpec === 'object' && !Array.isArray(options.fallbackSpec)
    ? options.fallbackSpec
    : {};
  const candidateSpec = [input.spec, input.requirements, input.requirementUpdate]
    .find(value => value && typeof value === 'object' && !Array.isArray(value));
  const spec = candidateSpec || fallbackSpec;
  const textBlock = blocks.find(block => typeof block?.text === 'string')?.text || '';
  const hasFallbackNotes = Object.keys(fallbackSpec).some(key => {
    const value = fallbackSpec[key];
    return Array.isArray(value) ? value.length > 0 : typeof value === 'string' ? Boolean(value.trim()) : false;
  });

  // Do not discard the turn just because the model omitted a conversational
  // wrapper field. A partial spec is merged server-side; readiness still gates
  // architecture generation.
  const intent = ['question', 'project', 'ambiguous'].includes(input.intent)
    ? input.intent
    : (options.fallbackIntent || (hasFallbackNotes ? 'project' : 'ambiguous'));
  const message = [input.message, input.response, input.coachMessage, textBlock]
    .find(value => typeof value === 'string' && value.trim())
    || (candidateSpec
      ? 'I have updated the requirements captured from your latest reply.'
      : 'I kept your existing requirement notes. Let’s continue from the next missing detail.');
  const nextQuestion = [input.nextQuestion, input.next_question, input.question]
    .find(value => typeof value === 'string') || '';

  if (!candidateSpec && !hasFallbackNotes && !Object.keys(input).length) {
    throw new DiscoveryOutputError(
      'DISCOVERY_OUTPUT_INVALID',
      'The coach could not read that update. Your existing notes are unchanged; please try a shorter reply.'
    );
  }

  return {
    intent,
    message: message.trim().slice(0, 700),
    nextQuestion: nextQuestion.trim().slice(0, 420),
    spec,
    replaceFields: Array.isArray(input.replaceFields) ? input.replaceFields.filter(field => ALL_FIELDS.includes(field)) : [],
    partial: !candidateSpec || !ALL_FIELDS.every(field => Object.hasOwn(candidateSpec, field))
  };
}
