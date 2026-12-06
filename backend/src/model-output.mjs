/**
 * Parse architecture JSON returned by Amazon Nova.
 *
 * CloudWise currently asks for JSON in the prompt and applies conservative local
 * recovery for one common model formatting defect: a missing comma between
 * adjacent array elements or object properties. It never guesses missing data.
 *
 * NOTE (v1.1.6): AWS documents forced tool use (Converse `toolChoice: {tool}`) on
 * Amazon Nova as a way to obtain schema-shaped JSON (restricted JSON Schema subset,
 * temperature 0 recommended). That has NOT been adopted or measured here yet; it
 * is the next reliability spike. Keep this parser as the fallback either way.
 */
export class ModelOutputError extends Error {
  constructor(code, message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ModelOutputError';
    this.code = code;
  }
}

const MAX_SEPARATOR_REPAIRS = 12;

export function parseModelJson(raw, { stopReason } = {}) {
  if (stopReason === 'max_tokens') {
    throw new ModelOutputError(
      'MODEL_OUTPUT_TRUNCATED',
      'Amazon Nova Lite reached its output-token limit before completing the architecture. Try a shorter app description or a simpler first version.'
    );
  }

  if (typeof raw !== 'string' || !raw.trim()) {
    throw new ModelOutputError('MODEL_OUTPUT_EMPTY', 'Amazon Bedrock returned an empty architecture response.');
  }

  let candidate = extractFirstJsonObject(raw);
  if (!candidate) {
    throw new ModelOutputError(
      'MODEL_OUTPUT_INVALID_JSON',
      'Amazon Nova Lite did not return a complete JSON object. Your idea was not saved as an architecture; try again with a shorter description.'
    );
  }

  for (let repairs = 0; repairs <= MAX_SEPARATOR_REPAIRS; repairs += 1) {
    try {
      const parsed = JSON.parse(candidate);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new ModelOutputError('MODEL_OUTPUT_INVALID_SHAPE', 'Amazon Nova Lite returned JSON, but it was not an architecture object.');
      }
      return parsed;
    } catch (error) {
      if (error instanceof ModelOutputError) throw error;
      const repaired = insertMissingSeparator(candidate, error);
      if (!repaired || repaired === candidate || repairs === MAX_SEPARATOR_REPAIRS) {
        const detail = safeParseDetail(error);
        throw new ModelOutputError(
          'MODEL_OUTPUT_INVALID_JSON',
          `Amazon Nova Lite returned malformed JSON${detail ? ` (${detail})` : ''}. No architecture was saved. Try Generate again; if it repeats, use a shorter or simpler app description.`,
          error
        );
      }
      candidate = repaired;
    }
  }

  throw new ModelOutputError(
    'MODEL_OUTPUT_INVALID_JSON',
    'Amazon Nova Lite returned malformed JSON that CloudWise could not safely repair. No architecture was saved.'
  );
}

function extractFirstJsonObject(raw) {
  const start = raw.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < raw.length; index += 1) {
    const char = raw[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) return raw.slice(start, index + 1);
      if (depth < 0) return null;
    }
  }

  return null;
}

function insertMissingSeparator(json, error) {
  const message = String(error?.message || '');
  const isArraySeparator = message.includes("Expected ',' or ']' after array element");
  const isObjectSeparator = message.includes("Expected ',' or '}' after property value");
  if (!isArraySeparator && !isObjectSeparator) return null;

  const position = parseErrorPosition(message, json);
  if (!Number.isInteger(position) || position <= 0 || position >= json.length) return null;
  if (json[position] === ',' || json[position] === ']' || json[position] === '}') return null;

  let previous = position - 1;
  while (previous >= 0 && /\s/.test(json[previous])) previous -= 1;
  if (previous < 0) return null;

  const previousChar = json[previous];
  const previousWord = json.slice(Math.max(0, previous - 4), previous + 1);
  const previousCanEndValue = previousChar === '"' || previousChar === '}' || previousChar === ']' ||
    /[0-9]/.test(previousChar) || /(?:true|false|null)$/.test(previousWord);
  if (!previousCanEndValue) return null;

  const nextChar = json[position];
  const nextCanStartValueOrKey = isArraySeparator
    ? nextChar === '"' || nextChar === '{' || nextChar === '[' || nextChar === '-' || /[0-9tfn]/.test(nextChar)
    : nextChar === '"' || /[A-Za-z_$]/.test(nextChar);
  if (!nextCanStartValueOrKey) return null;

  return `${json.slice(0, position)},${json.slice(position)}`;
}

function parseErrorPosition(message, json) {
  const positionMatch = message.match(/position\s+(\d+)/i);
  if (positionMatch) return Number(positionMatch[1]);

  const lineColumnMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (!lineColumnMatch) return null;
  const targetLine = Number(lineColumnMatch[1]);
  const targetColumn = Number(lineColumnMatch[2]);
  const lines = json.split('\n');
  if (targetLine < 1 || targetLine > lines.length || targetColumn < 1) return null;
  let offset = 0;
  for (let line = 0; line < targetLine - 1; line += 1) offset += lines[line].length + 1;
  return offset + targetColumn - 1;
}

function safeParseDetail(error) {
  const message = String(error?.message || '');
  const position = message.match(/position\s+(\d+)/i);
  const lineColumn = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (position && lineColumn) return `JSON parse error near character ${position[1]}, line ${lineColumn[1]}`;
  if (lineColumn) return `JSON parse error near line ${lineColumn[1]}`;
  return '';
}
