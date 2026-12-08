const MAX_TEXT = 700;
const MAX_ITEMS = 12;
const STATUS_VALUES = new Set(['confirmed', 'inferred', 'assumed', 'unknown']);

export const DISCOVERY_REQUIRED_FIELDS = Object.freeze([
  'problem',
  'targetUsers',
  'capabilities',
  'workflows',
  'dataDecision',
  'securityDecision'
]);

const TEXT_FIELDS = [
  'problem', 'dataDecision', 'securityDecision', 'scale', 'budget', 'constraints'
];
const ARRAY_FIELDS = [
  'targetUsers', 'roles', 'capabilities', 'workflows', 'dataEntities',
  'integrations', 'outOfScope', 'acceptanceCriteria'
];
const ALL_FIELDS = [...TEXT_FIELDS, ...ARRAY_FIELDS];

const SAFE_DEFAULTS = Object.freeze({
  dataDecision: 'Use data-minimizing defaults: store only the account and app content needed for the stated features, and do not collect unrelated personal or sensitive information.',
  securityDecision: 'Use CloudWise secure defaults: managed authentication, no plaintext password storage, encryption in transit and at rest where supported, and least-privilege access so users cannot access other users’ private data.'
});

function cleanText(value, max = MAX_TEXT) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
}

function cleanList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(item => cleanText(item, 240)).filter(Boolean))].slice(0, MAX_ITEMS);
}

// Compare source quotes without letting punctuation, apostrophes or line breaks
// cause an otherwise verbatim quote to fail validation.
function comparable(value) {
  return cleanText(value, 1600)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// v1.3.1: a quote must match whole words (so "ai" cannot be "found" inside "email") and be at
// least 3 characters long (so a one-letter "quote" cannot confirm a requirement).
function hasSourceEvidence(quote, messages) {
  const normalizedQuote = comparable(quote);
  if (normalizedQuote.length < 3) return false;
  const padded = ` ${normalizedQuote} `;
  return messages.some(message => ` ${comparable(message)} `.includes(padded));
}

// Negation must directly govern the action ("do not start building", "wait, don't use defaults").
// An unrelated negative earlier in the sentence ("I do not know the budget, just start building")
// is not a refusal. "don't wait" is an instruction to proceed, so it is neutralised first.
const NEGATED_PROCEED = /\b(?:do not|don t|dont|never|stop|wait|hold off|not yet|no need to)\b(?:\s+\w+){0,2}?\s+(?:start|starting|build|building|proceed|proceeding|go ahead|use|using|defaults?)\b/;
const POSITIVE_PROCEED = /\b(nothing more|nothing else|no more (?:questions|details|requirements)|that s all|thats all|just start(?: building)?|start building|build it|go ahead|proceed|use (?:the )?defaults?|you decide|your choice|whatever you recommend|no additional requirements)\b/;

export function hasExplicitProceedIntent(message) {
  const text = comparable(message).replace(/\b(?:do not|don t|dont|no need to) wait\b/g, 'proceed');
  if (NEGATED_PROCEED.test(text)) return false;
  return POSITIVE_PROCEED.test(text);
}

export function createEmptyRequirementSpec() {
  const fieldStatus = Object.fromEntries(ALL_FIELDS.map(field => [field, 'unknown']));
  const evidence = Object.fromEntries(ALL_FIELDS.map(field => [field, '']));
  return {
    problem: '', targetUsers: [], roles: [], capabilities: [], workflows: [],
    dataEntities: [], dataDecision: '', integrations: [], securityDecision: '',
    scale: '', budget: '', constraints: '', outOfScope: [], acceptanceCriteria: [],
    fieldStatus, evidence, assumptions: [], unknowns: [],
    acceptedAssumptions: [], acceptedAssumptionEvidence: '', replaceFields: []
  };
}

export function normalizeRequirementSpec(raw = {}, userMessages = []) {
  const spec = createEmptyRequirementSpec();
  const users = userMessages.map(comparable).filter(Boolean);
  for (const field of TEXT_FIELDS) spec[field] = cleanText(raw?.[field]);
  for (const field of ARRAY_FIELDS) spec[field] = cleanList(raw?.[field]);

  for (const field of ALL_FIELDS) {
    const proposed = STATUS_VALUES.has(raw?.fieldStatus?.[field]) ? raw.fieldStatus[field] : 'unknown';
    const evidence = cleanText(raw?.evidence?.[field], 260);
    const hasEvidence = hasSourceEvidence(evidence, users);
    // A model may mark a field confirmed only when it supplies a verifiable
    // quote from a user's message. Punctuation/formatting differences are OK.
    spec.fieldStatus[field] = proposed === 'confirmed' && hasEvidence
      ? 'confirmed'
      : proposed === 'confirmed' ? 'inferred' : proposed;
    spec.evidence[field] = hasEvidence ? evidence : '';
  }

  spec.assumptions = cleanList(raw?.assumptions);
  spec.unknowns = cleanList(raw?.unknowns);

  const acceptanceEvidence = cleanText(raw?.acceptedAssumptionEvidence, 260);
  const acceptanceWasExplicit = hasSourceEvidence(acceptanceEvidence, users);
  spec.acceptedAssumptionEvidence = acceptanceWasExplicit ? acceptanceEvidence : '';
  spec.acceptedAssumptions = acceptanceWasExplicit
    ? cleanList(raw?.acceptedAssumptions).filter(field => ALL_FIELDS.includes(field))
    : [];

  return spec;
}

/**
 * Merge the model's latest proposal with the previous structured notes.
 * A model omission or downgrade must not erase a previously confirmed field.
 * A new, source-grounded confirmation may replace an older value (a correction).
 */
export function mergeRequirementSpecs(previousRaw = {}, candidateRaw = {}, userMessages = []) {
  const previous = normalizeRequirementSpec(previousRaw, userMessages);
  const candidate = normalizeRequirementSpec(candidateRaw, userMessages);
  const merged = createEmptyRequirementSpec();
  const replaceFields = new Set(Array.isArray(candidateRaw?.replaceFields)
    ? candidateRaw.replaceFields.filter(field => ALL_FIELDS.includes(field))
    : []);

  for (const field of ALL_FIELDS) {
    const previousValue = previous[field];
    const candidateValue = candidate[field];
    const previousHasValue = Array.isArray(previousValue) ? previousValue.length > 0 : Boolean(previousValue);
    const candidateHasValue = Array.isArray(candidateValue) ? candidateValue.length > 0 : Boolean(candidateValue);
    const candidateConfirmed = candidate.fieldStatus[field] === 'confirmed' && candidateHasValue;
    const previousConfirmed = previous.fieldStatus[field] === 'confirmed' && previousHasValue;
    const previousAccepted = previous.fieldStatus[field] === 'assumed'
      && previous.acceptedAssumptions.includes(field)
      && previousHasValue;

    if (candidateConfirmed) {
      if (Array.isArray(previousValue) && Array.isArray(candidateValue) && previousHasValue && !replaceFields.has(field)) {
        merged[field] = cleanList([...previousValue, ...candidateValue]);
      } else {
        merged[field] = candidateValue;
      }
      merged.fieldStatus[field] = 'confirmed';
      merged.evidence[field] = candidate.evidence[field];
    } else if (previousConfirmed) {
      merged[field] = previousValue;
      merged.fieldStatus[field] = 'confirmed';
      merged.evidence[field] = previous.evidence[field];
    } else if (previousAccepted) {
      merged[field] = previousValue;
      merged.fieldStatus[field] = 'assumed';
      merged.evidence[field] = '';
    } else if (candidateHasValue) {
      // Partial array updates are additive by default, regardless of
      // whether the model classified the new information as inferred
      // or confirmed. Only an explicit replacement may discard old items.
      if (
        Array.isArray(previousValue) &&
        Array.isArray(candidateValue) &&
        previousHasValue &&
        !replaceFields.has(field)
      ) {
        merged[field] = cleanList([...previousValue, ...candidateValue]);
      } else {
        merged[field] = candidateValue;
      }

      // A weaker model response must not downgrade an earlier status.
      const statusRank = {
        unknown: 0,
        inferred: 1,
        assumed: 2,
        confirmed: 3
      };

      merged.fieldStatus[field] =
        statusRank[previous.fieldStatus[field]] > statusRank[candidate.fieldStatus[field]]
          ? previous.fieldStatus[field]
          : candidate.fieldStatus[field];

      merged.evidence[field] =
        candidate.evidence[field] || previous.evidence[field];
    } else if (previousHasValue) {
      merged[field] = previousValue;
      merged.fieldStatus[field] = previous.fieldStatus[field];
      merged.evidence[field] = previous.evidence[field];
    }
  }

  merged.assumptions = cleanList([...previous.assumptions, ...candidate.assumptions]);
  merged.unknowns = candidate.unknowns.length ? candidate.unknowns : previous.unknowns;
  merged.acceptedAssumptions = cleanList([...previous.acceptedAssumptions, ...candidate.acceptedAssumptions])
    .filter(field => merged.fieldStatus[field] !== 'confirmed');
  merged.acceptedAssumptionEvidence = candidate.acceptedAssumptionEvidence || previous.acceptedAssumptionEvidence;
  return merged;
}

/**
 * A clear proceed/defaults reply accepts the coach's current interpretation,
 * but does not pretend the user specified every implementation detail. Any
 * unresolved field with a proposed value becomes an accepted assumption. Data
 * and security get conservative defaults only when the coach has no proposal.
 */
export function acceptCurrentInterpretation(specRaw = {}, message, userMessages = []) {
  const spec = normalizeRequirementSpec(specRaw, userMessages);
  if (!hasExplicitProceedIntent(message)) return spec;

  const accepted = new Set(spec.acceptedAssumptions);
  const assumptions = [...spec.assumptions];
  for (const field of DISCOVERY_REQUIRED_FIELDS) {
    const value = spec[field];
    const hasValue = Array.isArray(value) ? value.length > 0 : Boolean(cleanText(value));
    if (spec.fieldStatus[field] !== 'confirmed' && hasValue) {
      spec.fieldStatus[field] = 'assumed';
      spec.evidence[field] = '';
      accepted.add(field);
      assumptions.push(`The user asked CloudWise to proceed with the current ${field} interpretation; review it in the requirement summary.`);
    }
  }

  for (const [field, fallback] of Object.entries(SAFE_DEFAULTS)) {
    const hasValue = Boolean(cleanText(spec[field]));
    if (spec.fieldStatus[field] !== 'confirmed' && !hasValue) {
      spec[field] = fallback;
      spec.fieldStatus[field] = 'assumed';
      accepted.add(field);
      assumptions.push(`CloudWise applied its conservative ${field === 'securityDecision' ? 'security' : 'data-minimization'} default after the user asked it to proceed.`);
    }
  }

  spec.acceptedAssumptions = [...accepted].filter(field => spec.fieldStatus[field] !== 'confirmed');
  spec.acceptedAssumptionEvidence = cleanText(message, 260);
  spec.assumptions = cleanList(assumptions);
  return spec;
}

const AUDIENCE_TERMS = Object.freeze([
  [ /\bstudents?\b/gi, 'Students' ],
  [ /\bteachers?\b/gi, 'Teachers' ],
  [ /\bparents?\b/gi, 'Parents' ],
  [ /\badministrators?\b|\badmins?\b/gi, 'Administrators' ],
  [ /\bstaff\b/gi, 'Staff' ],
  [ /\bfaculty\b/gi, 'Faculty' ],
  [ /\bcitizens?\b/gi, 'Citizens' ],
  [ /\bpatients?\b/gi, 'Patients' ],
  [ /\bdoctors?\b/gi, 'Doctors' ],
  [ /\bcustomers?\b/gi, 'Customers' ],
  [ /\bemployees?\b/gi, 'Employees' ],
  [ /\bresidents?\b/gi, 'Residents' ],
  [ /\blearners?\b/gi, 'Learners' ],
  [ /\binstructors?\b/gi, 'Instructors' ],
  [ /\bguardians?\b/gi, 'Guardians' ],
  [ /\bvendors?\b/gi, 'Vendors' ],
  [ /\bsellers?\b/gi, 'Sellers' ],
  [ /\bbuyers?\b/gi, 'Buyers' ],
  [ /\bdrivers?\b/gi, 'Drivers' ],
  [ /\bpatients?\b/gi, 'Patients' ],
  [ /\bmembers?\b/gi, 'Members' ],
  [ /\bsubscribers?\b/gi, 'Subscribers' ]
]);

function firstMatch(message, pattern) {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return [...message.matchAll(new RegExp(pattern.source, flags))][0] || null;
}

function evidenceSpan(message, patterns, padding = 38) {
  const matches = patterns.map(pattern => firstMatch(message, pattern)).filter(Boolean);
  if (!matches.length) return '';
  const start = Math.min(...matches.map(match => match.index));
  const end = Math.max(...matches.map(match => match.index + match[0].length));
  let from = Math.max(0, start - padding);
  let to = Math.min(message.length, end + padding);
  if (to - from > 260) {
    from = Math.max(0, Math.min(start, to - 260));
    to = Math.min(message.length, from + 260);
  }
  return message.slice(from, to).trim();
}

function sentenceContaining(message, pattern) {
  const sentence = message.split(/(?<=[.!?])\s+|\n+/).find(part => pattern.test(part));
  return cleanText(sentence || '', 260);
}

const DISCOVERY_ACTION_VERBS =
  'create|add|view|see|list|browse|access|track|monitor|edit|update|modify|delete|remove|mark|complete|finish|search|filter|sort|assign|submit|book|schedule|approve|upload|download|share|comment|message|export|import|request|review|publish|follow';

function extractExplicitActionPhrases(message = '') {
  const phrases = [];

  for (const rawLine of String(message).split(/\r?\n/)) {
    let line = rawLine.trim().replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '');
    if (!line) continue;

    // Remove common user and instruction prefixes.
    line = line.replace(
      /^(?:(?:the\s+)?(?:users?|people|members?|customers?|they|individuals?)\s+)?(?:(?:should|must|can|need\s+to|needs\s+to|will|would|may)\s+)*(?:be\s+able\s+to\s+)?/i,
      ''
    ).trim();

    // Also support actions embedded in a sentence:
    // "I want an app where users can create and edit tasks."
    if (!new RegExp(`^(?:${DISCOVERY_ACTION_VERBS})\\b`, 'i').test(line)) {
      const contextualAction = rawLine.match(
        /\b(?:users?|people|members?|customers?|they|the user)\s+(?:can|should|must|need to|will be able to)\s+(.+)$/i
      );

      if (!contextualAction) continue;
      line = contextualAction[1].trim();
    }

    const actionPattern = new RegExp(
      `\\b(?:${DISCOVERY_ACTION_VERBS})\\b`,
      'gi'
    );

    const actionMatches = [...line.matchAll(actionPattern)].filter(match => {
      const verb = match[0].toLowerCase();

      // "Mark tasks as complete" is one capability, not two.
      if (
        verb === 'complete' &&
        /\bmark\b[^.!?]{0,70}\bas\s*$/i.test(line.slice(0, match.index))
      ) {
        return false;
      }

      // Do not extract explicitly prohibited actions.
      const prefix = line.slice(Math.max(0, match.index - 40), match.index);
      return !/\b(?:do not|don't|don t|dont|never|without|not)\s*$/i.test(prefix);
    });

    if (!actionMatches.length || actionMatches[0].index !== 0) continue;

    for (let i = 0; i < actionMatches.length; i += 1) {
      const start = actionMatches[i].index;
      const end = actionMatches[i + 1]?.index ?? line.length;

      const phrase = line.slice(start, end)
        .replace(/[,;]\s*(?:and|or)?\s*$/i, '')
        .replace(/\s+(?:and|or)$/i, '')
        .replace(/[.!?]+$/g, '')
        .trim();

      if (phrase) {
        phrases.push(phrase.charAt(0).toUpperCase() + phrase.slice(1));
      }
    }
  }

  return cleanList(phrases);
}

function extractNumberedWorkflow(message = '') {
  const steps = String(message)
    .split(/\r?\n/)
    .map(line => line.match(/^\s*(?:\d+[.)]|[-*•])\s+(.+?)\s*$/)?.[1])
    .filter(Boolean);

  if (steps.length < 3) return '';

  const combined = steps.join(' ');

  // Require sequencing evidence so a numbered feature list is not
  // automatically mistaken for a workflow.
  if (!/\b(?:opens?|appears?|then|after|once|when|finished|finally|no longer|next)\b/i.test(combined)) {
    return '';
  }

  return cleanText(steps.join(' → '), MAX_TEXT);
}

function applyDomainNeutralRequirementExtraction(spec, messages = []) {
  const storageVerbPattern =
    /\b(?:store|save|persist|record|capture|retain|collect|maintain)\b/i;

  const dataScopePattern =
    /\b(?:each|every|per|data|information|records?|fields?|attributes?|title|name|description|status|owner|identifier|email|phone|address|amount|date|time|file|document)\b/i;

  const manualEntryPattern =
    /\b(?:users?|people|members?|customers?|employees?|patients?|students?|admins?|staff)\b[^.!?]{0,120}\b(?:enter|create|add|submit|upload|manage|maintain|update)\b[^.!?]{0,100}\b(?:directly|in (?:the|this) app|within (?:the|this) app)\b/i;

  const noExternalSourcePattern =
    /\bno\b[^.!?]{0,140}\b(?:external\s+)?(?:data\s+sources?|integrations?|third[- ]party\s+(?:services?|systems?)|external\s+systems?)\b|\b(?:without|does not need|doesn't need|do not need|don't need|not required)\b[^.!?]{0,100}\b(?:external\s+)?(?:data\s+sources?|integrations?|third[- ]party\s+(?:services?|systems?))\b/i;

  const noStoredDataPattern =
    /\b(?:no|zero)\s+(?:user\s+)?(?:data|information|records?)\b[^.!?]{0,100}\b(?:store|save|persist|retain|collect)\b|\b(?:do not|don't|does not|doesn't)\s+(?:need to\s+)?(?:store|save|persist|retain|collect)\b/i;

  const workflowLabelPattern =
    /\b(?:workflow|user journey|process flow)\b\s*(?:(?:is|looks like|goes as follows)\s*)?(?::|—|-)|\b(?:workflow|user journey|process flow)\b\s+(?:is|looks like|goes as follows)\s+\S/i;

  const dataDecisionSentences = [];
  let dataEvidence = '';
  const extractedEntities = [];

  for (const message of messages) {
    if (typeof message !== 'string' || !message.trim()) continue;

    // Explicit audience: do not confuse a model suggestion with user evidence.
    const individualUser = firstMatch(
      message,
      /\b(?:individual|personal|solo)\s+users?\b/i
    );

    if (individualUser) {
      spec.targetUsers = cleanList([
        ...spec.targetUsers,
        'Individual users'
      ]);
      spec.roles = cleanList([
        ...spec.roles,
        'Individual users'
      ]);
      spec.fieldStatus.targetUsers = 'confirmed';
      spec.evidence.targetUsers = individualUser[0];
    }

    // Capture a naturally written, explicitly labelled workflow.
    const workflowSentence = sentenceContaining(
      message,
      workflowLabelPattern
    );

    if (workflowSentence) {
      spec.workflows = cleanList([
        ...spec.workflows,
        workflowSentence
      ]);
      spec.fieldStatus.workflows = 'confirmed';
      spec.evidence.workflows = workflowSentence;
    }

    const sentences = message
      .split(/(?<=[.!?])\s+|\r?\n+/)
      .map(sentence => sentence.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      const explicitlyStoresData =
        storageVerbPattern.test(sentence) &&
        dataScopePattern.test(sentence);

      const explicitlyEntersData =
        manualEntryPattern.test(sentence);

      const explicitlyHasNoExternalSource =
        noExternalSourcePattern.test(sentence);

      const explicitlyStoresNoData =
        noStoredDataPattern.test(sentence);

      if (
        explicitlyStoresData ||
        explicitlyEntersData ||
        explicitlyHasNoExternalSource ||
        explicitlyStoresNoData
      ) {
        dataDecisionSentences.push(sentence);
      }

      // Keep the evidence tied to an actual data definition or explicit
      // statement that no data is stored. Manual entry alone does not
      // establish which information the app must store.
      if (
        !dataEvidence &&
        (explicitlyStoresData || explicitlyStoresNoData)
      ) {
        dataEvidence = sentence;
      }

      // Generic entity-field extraction, for example:
      // "each task's title, optional description and completion status".
      const entityMatch = sentence.match(
        /\b(?:each|every|per)\s+([a-z][a-z0-9_-]{0,35})['’]s\s+(.+?)(?:[.!?]|$)/i
      );

      if (entityMatch) {
        const entityName =
          entityMatch[1].charAt(0).toUpperCase() +
          entityMatch[1].slice(1);

        const fields = cleanText(entityMatch[2], 220);

        if (fields) {
          extractedEntities.push(`${entityName}: ${fields}`);

          if (!dataEvidence) dataEvidence = sentence;
        }
      }

      // Preserve explicit exclusions without inventing integrations.
      if (explicitlyHasNoExternalSource) {
        spec.outOfScope = cleanList([
          ...spec.outOfScope,
          sentence
        ]);
        spec.fieldStatus.outOfScope = 'confirmed';
        spec.evidence.outOfScope = sentence;
      }

      const excludedRoles = sentenceContaining(
        sentence,
        /\b(?:no|without)\b[^.!?]{0,100}\b(?:admin(?:istrator)?s?|team|staff|moderator|manager|supervisor)\b[^.!?]{0,50}\broles?\b/i
      );

      if (excludedRoles) {
        spec.outOfScope = cleanList([
          ...spec.outOfScope,
          excludedRoles
        ]);
        spec.fieldStatus.outOfScope = 'confirmed';
        spec.evidence.outOfScope = excludedRoles;
      }
    }
  }

  spec.dataEntities = cleanList([
    ...spec.dataEntities,
    ...extractedEntities
  ]);

  const decision = cleanText(
    [...new Set(dataDecisionSentences)].join(' '),
    MAX_TEXT
  );

  if (decision) {
    spec.dataDecision = decision;
  }

  if (dataEvidence) {
    spec.fieldStatus.dataDecision = 'confirmed';
    spec.evidence.dataDecision = cleanText(dataEvidence, 260);
  }
}

export function extractExplicitRequirementsFromMessages(userMessages = []) {
  const spec = createEmptyRequirementSpec();
  const messages = (Array.isArray(userMessages) ? userMessages : [])
    .filter(value => typeof value === 'string' && value.trim());

  const audiences = [];
  let audienceEvidence = '';
  let audienceWasCorrected = false;
  for (const message of messages) {
    const found = [];
    for (const [pattern, label] of AUDIENCE_TERMS) {
      const match = firstMatch(message, pattern);
      if (match && !/\b(?:not|no|without|exclude|instead of)\s+$/i.test(message.slice(Math.max(0, match.index - 18), match.index))) {
        found.push({ label, quote: match[0] });
      }
    }
    const isAudienceCorrection = /\b(?:actually|correction|instead|replace|rather than|not .*? but)\b/i.test(message);
    if (isAudienceCorrection && found.length) {
      audiences.splice(0, audiences.length, ...found.map(item => item.label));
      audienceEvidence = found[0].quote;
      audienceWasCorrected = true;
    } else {
      audiences.push(...found.map(item => item.label));
      audienceEvidence ||= found[0]?.quote || '';
    }
  }
  spec.targetUsers = cleanList(audiences);
  if (audienceWasCorrected) spec.replaceFields = ['targetUsers'];
  if (spec.targetUsers.length) {
    spec.fieldStatus.targetUsers = 'confirmed';
    spec.evidence.targetUsers = audienceEvidence;
    spec.roles = cleanList(spec.targetUsers);
  }

  const scalePattern = /\b\d[\d,]*(?:\.\d+)?(?:\s?k\b|\s?thousand\b)?\s*(?:students?|teachers?|parents?|users?|employees?|citizens?|patients?|customers?)\b/i;
  for (const message of messages) {
    const match = firstMatch(message, scalePattern);
    if (match) {
      const normalizedCount = match[0].replace(/\s+/g, ' ').trim();
      spec.scale = `Expected initial audience: ${normalizedCount}.`;
      spec.fieldStatus.scale = 'confirmed';
      spec.evidence.scale = match[0];
    }
  }

  const loginPattern = /\b(?:log\s*in|sign\s*in|login|authenticate|authenticated account|personal account)\b/i;
  const viewPattern = /\b(?:view|look at|see|check|access|track|monitor)\b/i;
  const progressPattern = /\b(?:academic )?progress\b/i;
  const attendancePattern = /\battendance\b/i;
  const feesPattern = /\bfees?\b/i;
  const capabilities = [];
  const dataEntities = [];
  const evidenceGroups = [];
  let featureEvidence = '';
  let authEvidence = '';
  let viewEvidence = '';

  for (const message of messages) {
    const hasViewIntent = viewPattern.test(message);
    const login = firstMatch(message, loginPattern);
    if (login) {
      capabilities.push('Sign in using an individual account');
      authEvidence ||= login[0];
    }

    const featureChecks = [
      [progressPattern, 'View academic progress', 'Academic progress'],
      [attendancePattern, 'View attendance records', 'Attendance records'],
      [feesPattern, 'View fee details and status', 'Fee details']
    ];
    const matchedFeaturePatterns = [];
    for (const [pattern, capability, entity] of featureChecks) {
      const match = firstMatch(message, pattern);
      if (match && hasViewIntent) {
        capabilities.push(capability);
        dataEntities.push(entity);
        matchedFeaturePatterns.push(pattern);
      }
    }

    if (hasViewIntent && matchedFeaturePatterns.length) {
      featureEvidence ||= evidenceSpan(message, [viewPattern, ...matchedFeaturePatterns], 32);
    }
    if (login && hasViewIntent && matchedFeaturePatterns.length) {
      const evidence = evidenceSpan(message, [loginPattern, viewPattern, ...matchedFeaturePatterns], 32);
      viewEvidence ||= evidence;
      evidenceGroups.push(evidence);
    }
  }

  spec.capabilities = cleanList(capabilities);
  spec.dataEntities = cleanList(dataEntities);
  if (spec.capabilities.length) {
    const capabilityEvidence = evidenceGroups[0] || featureEvidence || authEvidence;
    spec.fieldStatus.capabilities = 'confirmed';
    spec.evidence.capabilities = capabilityEvidence || authEvidence;
  }

  if (dataEntities.length && featureEvidence) {
    spec.dataDecision = `The app needs access to student account and record data: ${spec.dataEntities.join(', ').toLowerCase()}. The source and update process are not yet specified.`;
    spec.fieldStatus.dataDecision = 'inferred';
    spec.evidence.dataDecision = featureEvidence;
  }

  if (authEvidence && viewEvidence) {
    spec.workflows = ['A student signs in and views the requested personal records.'];
    spec.fieldStatus.workflows = 'confirmed';
    spec.evidence.workflows = viewEvidence;
    if (/\btheir\b|\bown\b|\bpersonal\b/i.test(viewEvidence)) {
      spec.securityDecision = 'Users sign in with individual accounts and students can view their own records. Additional staff/admin permissions are not specified.';
      spec.fieldStatus.securityDecision = 'confirmed';
      spec.evidence.securityDecision = viewEvidence;
    }
  }

  const staffUpdatePattern = /\b(?:teachers?|admins?|administrators?|staff|faculty)\b[^.!?\n]{0,100}\b(?:enter|update|manage|maintain|record|upload)\b|\b(?:enter|update|manage|maintain|record|upload)\b[^.!?\n]{0,100}\b(?:teachers?|admins?|administrators?|staff|faculty)\b/i;
  const existingSourcePattern = /\b(?:existing|current|legacy)\b[^.!?\n]{0,100}\b(?:system|database|portal)\b|\b(?:import|sync|integrate|fetch)\b[^.!?\n]{0,100}\b(?:records|data|system|database)\b/i;
  for (const message of messages) {
    const staffUpdate = sentenceContaining(message, staffUpdatePattern);
    const existingSource = sentenceContaining(message, existingSourcePattern);
    if (staffUpdate) {
      spec.dataDecision = 'Store student progress, attendance and fee records entered or updated by teachers/admin staff in this app.';
      spec.fieldStatus.dataDecision = 'confirmed';
      spec.evidence.dataDecision = staffUpdate;
      spec.roles = cleanList([...spec.roles, ...( /\bteachers?\b/i.test(staffUpdate) ? ['Teachers'] : []), ...( /\b(?:admins?|administrators?)\b/i.test(staffUpdate) ? ['Administrators'] : []), ...( /\bstaff\b/i.test(staffUpdate) ? ['Staff'] : [])]);
      if (authEvidence && viewEvidence) {
        spec.workflows = ['Teachers/admin staff enter or update student records; students sign in and view their own records.'];
        spec.fieldStatus.workflows = 'confirmed';
        spec.evidence.workflows = staffUpdate;
      }
    }
    if (existingSource) {
      spec.dataDecision = 'Read or synchronize student progress, attendance and fee records from the existing system identified by the user.';
      spec.fieldStatus.dataDecision = 'confirmed';
      spec.evidence.dataDecision = existingSource;
      spec.integrations = cleanList([...spec.integrations, 'Existing student information system']);
    }
  }

  const problemPattern = /\b(?:shift|move|transition)\b[^.!?\n]{0,110}\b(?:offline|paper|manual|traditional)\b[^.!?\n]{0,110}\b(?:digitali[sz]\w*|online|digital)\b[^.!?\n]{0,110}/i;
  const statedOutcomePattern = /\b(?:this|it|the app|the product)\s+(?:helps?|will help|aims? to|is intended to)\s+[^.!?\n]{5,220}/i;
  const purposePattern = /\b(?:for|with)\s+(?:educational|learning|academic|business|healthcare|medical|retail|financial|community|government|logistics|hospitality)\s+purposes?\b/i;
  const explicitGoalPattern = /\b(?:purpose|goal|objective|aim)\s+(?:of\s+(?:this|the)\s+(?:app|product|platform)\s+)?(?:is|:|will be)\s+[^.!?\n]{5,220}/i;
  for (const message of messages) {
    const transition = sentenceContaining(message, problemPattern);
    const outcome = sentenceContaining(message, statedOutcomePattern);
    const goal = sentenceContaining(message, explicitGoalPattern);
    const purpose = firstMatch(message, purposePattern);
    if (transition) {
      spec.problem = /\bstudents?\b/i.test(transition)
        ? 'Help students move from traditional offline processes to digital student profiles.'
        : 'Move the stated offline process into a digital workflow.';
      spec.fieldStatus.problem = 'confirmed';
      spec.evidence.problem = transition;
    } else if (outcome || goal) {
      spec.problem = cleanText(outcome || goal, 260);
      spec.fieldStatus.problem = 'confirmed';
      spec.evidence.problem = outcome || goal;
    } else if (purpose && !spec.problem && (spec.targetUsers.length || spec.capabilities.length)) {
      const audience = spec.targetUsers.length ? spec.targetUsers.join(', ').toLowerCase() : 'users';
      const features = spec.capabilities.length ? spec.capabilities.slice(0, 3).join(', ').toLowerCase() : 'the stated educational information';
      spec.problem = `Provide a ${purpose[0].replace(/^for /i, '').replace(/ purposes?$/i, '')} digital experience for ${audience} to use ${features}.`;
      spec.fieldStatus.problem = 'inferred';
      spec.evidence.problem = purpose[0];
    }
  }

  // General-purpose capability extraction across all product domains.
  const explicitActions = [];
  let actionEvidence = '';

  for (const message of messages) {
    const actions = extractExplicitActionPhrases(message);

    if (actions.length && !actionEvidence) {
      actionEvidence = actions[0];
    }

    explicitActions.push(...actions);
  }

  if (explicitActions.length) {
    spec.capabilities = cleanList([
      ...spec.capabilities,
      ...explicitActions
    ]);

    spec.fieldStatus.capabilities = 'confirmed';
    spec.evidence.capabilities =
      actionEvidence || spec.evidence.capabilities;
  }

  // Recognize sequential workflows expressed as numbered or bullet lists.
  for (const message of messages) {
    const workflow = extractNumberedWorkflow(message);
    if (!workflow) continue;

    spec.workflows = cleanList([...spec.workflows, workflow]);
    spec.fieldStatus.workflows = 'confirmed';
    spec.evidence.workflows = cleanText(message, 260);
  }

  // Capture explicit per-user privacy boundaries independently
  // of the authentication mechanism.
  const privacyPattern =
    /\b(?:each|every|individual)\s+(?:user|member|customer|employee)\b[^.!?\n]{0,140}\b(?:only\s+(?:access|see|view|manage)|their own|private|isolated|cannot access)\b[^.!?\n]*/i;

  const sharedPrivacyPattern =
    /\b(?:users?|members?|customers?|employees?)\b[^.!?\n]{0,100}\bonly\s+(?:access|see|view|manage)\b[^.!?\n]{0,80}\btheir own\b/i;

  for (const message of messages) {
    const privacy =
      sentenceContaining(message, privacyPattern) ||
      sentenceContaining(message, sharedPrivacyPattern);

    if (!privacy) continue;

    spec.securityDecision = privacy;
    spec.fieldStatus.securityDecision = 'confirmed';
    spec.evidence.securityDecision = privacy;
  }

  applyDomainNeutralRequirementExtraction(spec, messages);

  return spec;
}

/** Build an acknowledgement only; the server chooses the sole next question. */
export function buildDiscoveryAcknowledgement(spec = {}, readiness = {}) {
  const captured = [];
  if (spec.problem) captured.push(`goal: ${cleanText(spec.problem, 180)}`);
  if (Array.isArray(spec.targetUsers) && spec.targetUsers.length) captured.push(`users: ${spec.targetUsers.join(', ')}`);
  if (spec.scale) captured.push(`scale: ${cleanText(spec.scale, 120)}`);
  if (Array.isArray(spec.capabilities) && spec.capabilities.length) captured.push(`features: ${spec.capabilities.join(', ')}`);
  if (Array.isArray(spec.workflows) && spec.workflows.length) captured.push(`workflow: ${spec.workflows[0]}`);
  if (spec.dataDecision) captured.push(spec.fieldStatus?.dataDecision === 'confirmed' ? 'the record source and update approach' : 'that the app needs these records, with their source/update process still to clarify');
  if (spec.securityDecision) captured.push('the sign-in and access approach');

  if (!captured.length) return 'I understand you are describing a software project. I’ll capture each detail as you provide it.';
  const summary = captured.slice(0, 5).join('; ');
  return readiness.ready
    ? `I’ve captured ${summary}. These details are retained in your requirement brief, which is ready for your review. I won’t ask you to repeat them.`
    : `I’ve captured ${summary}. I’ll keep these details and ask only about something that is still missing.`;
}

const DISCOVERY_QUESTION_VARIANTS = Object.freeze({
  problem: [
    'What problem should this product solve, or what outcome should it help people achieve?',
    'What should become easier or better for the people using this product?',
    'What should a successful first version help users accomplish?'
  ],
  targetUsers: [
    'Who will use this product most often?',
    'Which types of people need to use or sign in to this product?',
    'Who needs access to the app in the first version?'
  ],
  capabilities: [
    'What are the main things users must be able to do in the app?',
    'What are the first few tasks a user should complete in the app?',
    'Which actions are essential for the first version?'
  ],
  workflows: [
    'What is the typical sequence from opening the app to completing its main task?',
    'What happens during a normal user session?',
    'Who does what in the main day-to-day process?'
  ],

  dataDecision: [
    'What information should the app store for each user or item, and who will create or update it?',
    'Which details need to be saved for the app to work?',
    'Will information be entered by users, imported, or supplied by another system?'
  ],

  securityDecision: [
    'Should each user see only their own information, or is shared access required?',
    'Which information must remain private, and who can view or change it?',
    'Do different users need different access permissions?'
  ]
});

function discoveryQuestionField(value = '') {
  const text = cleanText(value, 420).toLowerCase();
  if (!text.includes('?')) return null;
  if (/problem|outcome|solve|purpose|easier|better|accomplish/.test(text)) return 'problem';
  if (/who will use|target user|audience|types of people|who needs access/.test(text)) return 'targetUsers';
  if (/capabilit|feature|must be able|main things|first few tasks|actions are essential/.test(text)) return 'capabilities';
  if (/workflow|steps|typical user|day.to.day|moment they open/.test(text)) return 'workflows';
  if (/data|store|save|persist|record|import|source|update|staff enter|existing system/.test(text)) return 'dataDecision';
  if (/security|sign.?in|privacy|access|credentials|private|role/.test(text)) return 'securityDecision';
  return null;
}

export function chooseNextDiscoveryQuestion(readiness = {}, proposedQuestion = '', history = []) {
  if (readiness.ready) return '';
  const firstMissing = readiness.missingFields?.[0];
  if (!firstMissing) return '';
  const priorQuestions = (Array.isArray(history) ? history : [])
    .filter(item => item?.role === 'assistant' && typeof item.content === 'string')
    .flatMap(item => item.content.split(/\n+/).map(part => part.trim()).filter(part => part.includes('?')));
  const priorForField = priorQuestions.filter(question => discoveryQuestionField(question) === firstMissing);
  const proposed = cleanText(proposedQuestion, 420);
  const proposedField = discoveryQuestionField(proposed);

  if (!priorForField.length && proposed && proposedField === firstMissing) return proposed;
  const variants = DISCOVERY_QUESTION_VARIANTS[firstMissing] || [];
  const variantIndex = Math.min(priorForField.length, Math.max(0, variants.length - 1));
  const selected = variants[variantIndex] || 'What is the most important remaining detail about how this product should work?';
  if (priorForField.includes(selected)) {
    return variants.find(question => !priorForField.includes(question)) || 'Would you like CloudWise to use a conservative default for this detail, or would you prefer to specify it?';
  }
  return selected;
}

export function assessDiscoveryReadiness(spec = {}) {
  const accepted = new Set(Array.isArray(spec?.acceptedAssumptions) && spec?.acceptedAssumptionEvidence
    ? spec.acceptedAssumptions
    : []);
  const missing = DISCOVERY_REQUIRED_FIELDS.filter(field => {
    const value = Array.isArray(spec?.[field]) ? spec[field].length > 0 : Boolean(cleanText(spec?.[field]));
    const confirmed = spec?.fieldStatus?.[field] === 'confirmed';
    const acceptedAssumption = spec?.fieldStatus?.[field] === 'assumed' && accepted.has(field);
    return !value || (!confirmed && !acceptedAssumption);
  });
  const labels = {
    problem: 'the problem or outcome the product should address',
    targetUsers: 'the people who will use the product',
    capabilities: 'the core things users must be able to do',
    workflows: 'the main user workflow',
    dataDecision: 'what information the app needs to store (or confirmation that it stores none)',
    securityDecision: 'sign-in, roles and privacy expectations'
  };
  const confirmedFields = DISCOVERY_REQUIRED_FIELDS.filter(field => spec?.fieldStatus?.[field] === 'confirmed').length;
  const resolvedFields = DISCOVERY_REQUIRED_FIELDS.length - missing.length;
  return {
    ready: missing.length === 0,
    missingFields: missing,
    blockingGaps: missing.map(field => labels[field]),
    requiredFields: DISCOVERY_REQUIRED_FIELDS.length,
    confirmedFields,
    resolvedFields,
    acceptedAssumptionFields: DISCOVERY_REQUIRED_FIELDS.filter(field => accepted.has(field) && spec?.fieldStatus?.[field] === 'assumed')
  };
}

export function buildArchitectureRequirementBrief(spec = {}) {
  const readiness = assessDiscoveryReadiness(spec);
  if (!readiness.ready) throw new Error('The requirement specification is not ready for architecture generation.');
  const confirmed = {};
  const acceptedAssumptions = {};
  const optional = {};
  const accepted = new Set(spec.acceptedAssumptions || []);
  for (const field of ALL_FIELDS) {
    const value = spec[field];
    if (value === '' || (Array.isArray(value) && value.length === 0)) continue;
    if (spec.fieldStatus?.[field] === 'confirmed') confirmed[field] = value;
    else if (accepted.has(field)) acceptedAssumptions[field] = value;
    else optional[field] = { value, status: spec.fieldStatus?.[field] || 'unknown' };
  }
  return JSON.stringify({
    confirmedRequirements: confirmed,
    userAcceptedAssumptions: acceptedAssumptions,
    unconfirmedContext: optional,
    assumptionsToReview: cleanList(spec.assumptions)
  }, null, 2);
}