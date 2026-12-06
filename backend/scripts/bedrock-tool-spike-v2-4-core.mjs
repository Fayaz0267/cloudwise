/**
 * CloudWise Bedrock Tool Spike v2.4 core.
 * Experimental-only helpers: no AWS SDK, production imports or repair execution.
 */
export const TOOL_NAME_V24 = 'report_capabilities';

export const ARCHETYPES_V24 = Object.freeze([
  'file_upload',
  'document_ocr',
  'document_field_extraction',
  'speech_to_text',
  'media_transcode',
  'persistent_records',
  'search',
  'authentication',
  'notification',
  'generative_ai',
  'realtime',
  'payments',
  'event_streaming',
  'application_workflow'
]);

export const PRIORITIES_V24 = Object.freeze(['must-have', 'should-have', 'nice-to-have']);

export const GENERAL_PROMPTS_V24 = Object.freeze([
  { id: 'video-learning', category: 'general', idea: 'Build a video learning platform where instructors upload lesson videos, students receive automatically generated captions, and videos are available in low, medium, and high resolutions.' },
  { id: 'appointment-booking', category: 'general', idea: 'Build an appointment booking app where customers choose available time slots, book or reschedule appointments, and receive an email confirmation.' },
  { id: 'inventory-alerts', category: 'general', idea: 'Build an inventory app where store staff add products, update stock quantities, and receive an email when an item falls below its reorder threshold.' },
  { id: 'recipe-directory', category: 'general', idea: 'Build a recipe website where cooks publish recipes with ingredients and instructions, and visitors search recipes by ingredient.' },
  { id: 'team-task-manager', category: 'general', idea: 'Build a task manager where team members create tasks, assign them to colleagues, set due dates, and receive a reminder one day before a task is due.' },
  { id: 'knowledge-support-assistant', category: 'general', idea: 'Build a customer support assistant that uses a generative AI model to answer questions using uploaded help articles and lets users rate each answer.' },
  { id: 'collaborative-whiteboard', category: 'general', idea: 'Build a shared whiteboard where multiple users draw together and see each other\'s changes instantly, and save each board for later.' }
]);

export const INVOICE_PROMPTS_V24 = Object.freeze([
  {
    id: 'invoice-original',
    category: 'invoice',
    label: 'Original CloudWise invoice prompt',
    idea: 'Build a document management platform where users upload scanned invoices and receipts. The application should extract text, detect invoice details, categorize expenses, allow users to search documents, and generate monthly expense summaries.'
  },
  {
    id: 'invoice-rephrase-1',
    category: 'invoice',
    label: 'Expense document management',
    idea: 'Create a system for managing expense documents. Users should upload photos or scans of invoices and receipts. Extract their text, identify invoice fields such as supplier, invoice date and total amount, categorize each expense, let users search their documents, and prepare monthly expense summaries.'
  },
  {
    id: 'invoice-rephrase-2',
    category: 'invoice',
    label: 'Expense management app',
    idea: 'I need an expense management app that accepts scanned bills and receipts, reads their contents, captures key invoice details (vendor, date, amount), groups expenses into categories, lets people find past documents, and shows monthly spending summaries.'
  },
  {
    id: 'invoice-rephrase-3',
    category: 'invoice',
    label: 'Receipt and invoice tracker',
    idea: 'Build a receipt and invoice tracker: people submit scanned documents, the system OCRs the text and detects important invoice data, sorts expenses into categories, provides document lookup, and creates a monthly summary of spending.'
  }
]);

export const PROMPTS_V24 = Object.freeze([...GENERAL_PROMPTS_V24, ...INVOICE_PROMPTS_V24]);

export const GENERAL_REFERENCES_V24 = Object.freeze([
  { id: 'video-learning', expectedArchetypes: ['file_upload', 'speech_to_text', 'media_transcode'] },
  { id: 'appointment-booking', expectedArchetypes: ['application_workflow', 'notification'] },
  { id: 'inventory-alerts', expectedArchetypes: ['application_workflow', 'notification'] },
  { id: 'recipe-directory', expectedArchetypes: ['application_workflow', 'search'] },
  { id: 'team-task-manager', expectedArchetypes: ['application_workflow', 'notification'] },
  { id: 'knowledge-support-assistant', expectedArchetypes: ['generative_ai', 'application_workflow'] },
  { id: 'collaborative-whiteboard', expectedArchetypes: ['realtime', 'persistent_records'] }
]);

export const EXPECTED_INVOICE_CAPABILITIES_V24 = Object.freeze([
  {
    id: 'document-upload',
    label: 'Upload scanned invoices and receipts',
    archetype: 'file_upload',
    guidance: 'Active user-facing file submission for invoice/receipt documents.'
  },
  {
    id: 'text-extraction',
    label: 'Extract raw text from scanned documents',
    archetype: 'document_ocr',
    guidance: 'OCR or read document text; raw text extraction only.'
  },
  {
    id: 'invoice-detail-detection',
    label: 'Identify structured invoice fields',
    archetype: 'document_field_extraction',
    guidance: 'Distinctly identify vendor, supplier, invoice number, date, amount or total.'
  },
  {
    id: 'expense-categorization',
    label: 'Categorize expenses',
    archetype: 'application_workflow',
    guidance: 'Assign/group/sort expenses into categories.'
  },
  {
    id: 'document-search',
    label: 'Search or find documents',
    archetype: 'search',
    guidance: 'User-facing document search, find, filter or lookup.'
  },
  {
    id: 'monthly-expense-summaries',
    label: 'Generate monthly expense summaries',
    archetype: 'application_workflow',
    guidance: 'Ordinary monthly expense/spending aggregation or reporting.'
  }
]);

const STOP_WORDS = new Set(['the', 'and', 'for', 'from', 'into', 'with', 'that', 'this', 'their', 'each', 'users', 'user', 'app', 'application', 'system', 'allow', 'lets', 'let', 'should', 'must', 'can', 'will', 'to', 'of', 'a', 'an', 'on', 'by', 'be', 'is', 'are', 'its', 'where']);

export function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US');
}

export function isExactEvidenceQuote(idea, evidence) {
  const quote = normalizeText(evidence);
  return Boolean(quote) && normalizeText(idea).includes(quote);
}

export function slugifyCapabilityLabel(label) {
  const slug = String(label ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-');
  return slug || 'capability';
}

export function isArchetypeCodeLabel(label, archetype) {
  const normalized = String(label ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return normalized === archetype || normalized === archetype.replace(/_/g, ' ');
}

const ACTION_FAMILIES = Object.freeze([
  ['document_ocr', /\b(?:ocr|extract(?:s|ed|ing)?|read(?:s|ing)?)\b(?=[^.!?]{0,45}\b(?:text|content|contents)\b)/i],
  ['document_fields', /\b(?:detect|identif(?:y|ies|ied|ying)|captur(?:e|es|ed|ing)|extract(?:s|ed|ing)?)\b(?=[^.!?]{0,65}\b(?:invoice|field|fields|detail|details|vendor|supplier|amount|total|data|number)\b)/i],
  ['file_ingestion', /\b(?:upload(?:s|ed|ing)?|submit(?:s|ted|ting)?|accept(?:s|ed|ing)?|attach(?:es|ed|ing)?|select(?:s|ed|ing)?|choose|send)\b/i],
  ['expense_categorization', /\b(?:categor(?:y|ies|ize|izes|ized|izing)|group|groups|grouped|sort|sorts|sorted|classif(?:y|ies|ied))\b(?=[^.!?]{0,60}\b(?:expense|expenses|spending|costs?)\b)/i],
  ['document_search', /\b(?:search|searches|searched|find|finds|found|filter|filters|filtered|lookup|look\s+up|browse|retrieve)\b/i],
  ['monthly_reporting', /\b(?:generate|generates|generated|prepare|prepares|prepared|show|shows|display|displays|create|creates|created|produce|produces|produced|report|reports)\b(?=[^.!?]{0,65}\b(?:monthly|month|spending|expense|expenses|summary|summaries|report|reports)\b)/i],
  ['appointment_workflow', /\b(?:book|books|booked|booking|reschedule|reschedules|rescheduled|choose|chooses|selected|select|selects|pick|picks)\b(?=[^.!?]{0,60}\b(?:appointment|appointments|slot|slots|time)\b)/i],
  ['task_workflow', /\b(?:create|creates|created|assign|assigns|assigned|set|sets|schedule|schedules|scheduled)\b(?=[^.!?]{0,60}\b(?:task|tasks|due|date|dates|colleague|colleagues)\b)/i],
  ['inventory_workflow', /\b(?:add|adds|added|update|updates|updated|manage|manages|managed)\b(?=[^.!?]{0,60}\b(?:product|products|stock|quantity|quantities|inventory)\b)/i],
  ['notification', /\b(?:send|sends|sent|receive|receives|received|notify|notifies|notified|alert|alerts|remind|reminds|reminded|email|emails)\b(?=[^.!?]{0,70}\b(?:email|emails|alert|alerts|notification|notifications|reminder|reminders|confirmation)\b)/i],
  ['media_caption', /\b(?:generate|generates|generated|create|creates|created|produce|produces|produced)\b(?=[^.!?]{0,55}\b(?:caption|captions|transcript|transcripts|subtitles)\b)/i],
  ['media_transcode', /\b(?:transcode|transcodes|transcoded|convert|converts|converted|provide|provides|available)\b(?=[^.!?]{0,70}\b(?:resolution|resolutions|format|formats|quality|video|videos|media)\b)/i],
  ['realtime_collaboration', /\b(?:see|view|receive|share|sync|synchronize|synchronise)\b(?=[^.!?]{0,70}\b(?:changes|updates|instantly|immediately|together|real[- ]?time)\b)/i],
  ['persistent_storage', /\b(?:save|saves|saved|store|stores|stored|retain|retains|retained|persist|persists|persisted)\b(?=[^.!?]{0,65}\b(?:board|boards|record|records|data|documents?|files?|videos?|recipes?|tasks?)\b)/i],
  ['drawing', /\b(?:draw|draws|drawing|sketch|sketches)\b(?=[^.!?]{0,45}\b(?:board|whiteboard|together|canvas)\b)/i],
  ['rating', /\b(?:rate|rates|rated|rating|ratings|review|reviews)\b(?=[^.!?]{0,55}\b(?:answer|answers|response|responses|service|product)\b)/i],
]);

export function countActionFamilies(text) {
  const value = String(text ?? '');
  const matched = ACTION_FAMILIES.filter(([, pattern]) => pattern.test(value)).map(([name]) => name);
  if (matched.length) return matched;
  // A generic business operation is one family only when no more specific family matched.
  if (/\b(?:create|creates|created|publish|publishes|published|manage|manages|managed|calculate|calculates|calculated|capture|captures|captured|record|records|recorded|answer|answers|answered)\b/i.test(value)) return ['application_workflow'];
  return [];
}

function meaningfulTokens(value) {
  return normalizeText(value).replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
    .map((token) => token.replace(/s$/, ''))
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

function labelEvidenceOverlap(label, evidence, archetype) {
  const labelTokens = new Set(meaningfulTokens(label));
  const evidenceTokens = new Set(meaningfulTokens(evidence));
  if ([...evidenceTokens].some((token) => labelTokens.has(token))) return true;

  // Small synonym bridges for established document terminology, not a general phrase matcher.
  const synonymClusters = {
    document_ocr: [new Set(['text', 'content', 'contents', 'ocr', 'read', 'extract', 'document', 'documents', 'scanned'])],
    document_field_extraction: [new Set(['invoice', 'field', 'fields', 'detail', 'details', 'data', 'vendor', 'supplier', 'date', 'amount', 'total', 'number', 'detect', 'identify', 'capture', 'extract'])]
  };
  return (synonymClusters[archetype] || []).some((cluster) =>
    [...labelTokens].some((token) => cluster.has(token)) && [...evidenceTokens].some((token) => cluster.has(token))
  );
}

export function hasActiveUploadRequest(idea) {
  // Past-tense "uploaded" content is intentionally excluded; active user action is required.
  return /\b(?:upload|uploads|uploading|submit|submits|submitting|accept|accepts|accepting|attach|attaches|attaching|select|selects|selecting|choose|chooses|send|sends)\b/i.test(String(idea ?? ''));
}

export function hasExplicitSearchIntent(idea) {
  return /\b(?:search|searches|find|finds|filter|filters|look\s+up|lookup|browse|retrieve)\b/i.test(String(idea ?? ''));
}

export function hasExplicitAiRequest(idea) {
  return /\b(?:ai|artificial intelligence|generative ai|large language model|llm|machine learning|foundation model|language model)\b/i.test(String(idea ?? ''));
}

function archetypeEvidenceSupported(archetype, evidence, idea) {
  switch (archetype) {
    case 'file_upload':
      return hasActiveUploadRequest(idea) && /\b(?:file|files|document|documents|invoice|invoices|receipt|receipts|bill|bills|photo|photos|scan|scans|video|videos|article|articles|image|images)\b/i.test(evidence);
    case 'document_ocr':
      return /\b(?:ocr|ocrs|ocr'd|extract|extracts|extracted|extracting|read|reads|reading)\b/i.test(evidence) && /\b(?:text|content|contents)\b/i.test(evidence);
    case 'document_field_extraction':
      return /\b(?:detect|detects|detected|identify|identifies|identified|identifying|capture|captures|captured|capturing|extract|extracts|extracted|extracting)\b/i.test(evidence) && /\b(?:invoice|field|fields|details|data|vendor|supplier|date|amount|total|number)\b/i.test(evidence);
    case 'generative_ai':
      return hasExplicitAiRequest(idea);
    case 'search':
      return hasExplicitSearchIntent(idea);
    default:
      return true;
  }
}

function archetypeReviewFlags(item, idea) {
  const flags = [];
  if (item.archetype === 'generative_ai' && !hasExplicitAiRequest(idea)) flags.push('generative_ai_without_explicit_ai_request');
  if (item.archetype === 'file_upload' && !hasActiveUploadRequest(idea)) flags.push('file_upload_without_active_upload_request');
  if (item.archetype === 'search' && !hasExplicitSearchIntent(idea)) flags.push('search_without_explicit_search_intent');
  return flags;
}

export function isFocusedEvidence(label, archetype, evidence, idea) {
  const exact = isExactEvidenceQuote(idea, evidence);
  const wordCount = normalizeText(evidence).split(/\s+/).filter(Boolean).length;
  const actionFamilies = countActionFamilies(evidence);
  const oneAction = actionFamilies.length === 1;
  const anchor = labelEvidenceOverlap(label, evidence, archetype);
  const taxonomySupport = archetypeEvidenceSupported(archetype, evidence, idea);
  return {
    exact,
    wordCount,
    actionFamilies,
    oneAction,
    labelAnchor: anchor,
    taxonomySupport,
    focused: exact && wordCount <= 24 && oneAction && anchor && taxonomySupport
  };
}

const ARCHETYPE_FALLBACK_LABELS = Object.freeze({
  file_upload: 'Accept user file uploads',
  document_ocr: 'Extract text from scanned documents',
  document_field_extraction: 'Identify structured document fields',
  speech_to_text: 'Generate captions from speech',
  media_transcode: 'Produce alternate media formats or resolutions',
  persistent_records: 'Store records for future access',
  search: 'Find matching records',
  authentication: 'Sign users in',
  notification: 'Send notifications and reminders',
  generative_ai: 'Use a generative AI model',
  realtime: 'Share updates in real time',
  payments: 'Process payments',
  event_streaming: 'Process continuous event streams',
  application_workflow: 'Complete an application workflow'
});

function humanizeEvidence(evidence) {
  const clean = String(evidence ?? '').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/g, '');
  return clean ? clean.charAt(0).toLocaleUpperCase('en-US') + clean.slice(1) : '';
}

export function validateV24ToolPayload(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { valid: false, errors: ['toolUse.input must be an object'], capabilities: [] };
  for (const key of Object.keys(input)) if (key !== 'capabilities') errors.push(`Unexpected root field: ${key}`);
  if (!Array.isArray(input.capabilities)) return { valid: false, errors: [...errors, 'capabilities must be an array'], capabilities: [] };
  const allowed = new Set(['label', 'archetype', 'priority', 'evidence']);
  input.capabilities.forEach((item, index) => {
    const prefix = `capabilities[${index}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) { errors.push(`${prefix} must be an object`); return; }
    for (const key of Object.keys(item)) if (!allowed.has(key)) errors.push(`${prefix} has unexpected field: ${key}`);
    for (const field of ['label', 'archetype', 'priority', 'evidence']) if (item[field] === undefined || item[field] === null) errors.push(`${prefix}.${field} is required`);
    if (typeof item.label !== 'string' || !item.label.trim()) errors.push(`${prefix}.label must be a non-empty string`);
    if (typeof item.archetype !== 'string' || !ARCHETYPES_V24.includes(item.archetype)) errors.push(`${prefix}.archetype is not in the v2.4 enum`);
    if (typeof item.priority !== 'string' || !PRIORITIES_V24.includes(item.priority)) errors.push(`${prefix}.priority is not in the v2.4 enum`);
    if (typeof item.evidence !== 'string') errors.push(`${prefix}.evidence must be a string`);
  });
  return { valid: errors.length === 0, errors, capabilities: input.capabilities };
}

export function normalizeV24Capabilities(capabilities, idea) {
  const seen = new Map();
  return capabilities.map((item) => {
    const modelLabel = typeof item?.label === 'string' ? item.label.trim() : 'Unnamed capability';
    const evidence = typeof item?.evidence === 'string' ? item.evidence.trim() : '';
    const focus = isFocusedEvidence(modelLabel, item?.archetype, evidence, idea);
    const codeLabel = isArchetypeCodeLabel(modelLabel, item?.archetype);
    const fallback = humanizeEvidence(evidence);
    const label = codeLabel ? (fallback && focus.focused ? fallback : (ARCHETYPE_FALLBACK_LABELS[item?.archetype] || 'Review capability description')) : modelLabel;
    const labelSource = codeLabel ? (fallback && focus.focused ? 'evidence-fallback' : 'archetype-fallback') : 'model';
    const actionFamiliesInLabel = countActionFamilies(label);
    const combinedOutcomeLabel = actionFamiliesInLabel.length > 1;
    const flags = archetypeReviewFlags({ ...item, evidence }, idea);
    if (item?.archetype === 'document_ocr' && !focus.taxonomySupport) flags.push('ocr_evidence_not_specific_to_text');
    if (item?.archetype === 'document_field_extraction' && !focus.taxonomySupport) flags.push('field_evidence_not_specific_to_structured_fields');
    if (!focus.oneAction) flags.push('evidence_contains_multiple_or_unrecognized_actions');
    if (combinedOutcomeLabel) flags.push('label_combines_multiple_outcomes');
    const idBase = slugifyCapabilityLabel(label);
    const occurrence = (seen.get(idBase) || 0) + 1;
    seen.set(idBase, occurrence);
    const optionalCue = /\b(?:optional|optionally|nice[- ]to[- ]have|could|might|may|if desired|if needed|not essential|later phase)\b/i.test(idea);
    const priorityNeedsReview = focus.exact && item.priority !== 'must-have' && !optionalCue;
    const archetypeNeedsReview = flags.length > 0;
    const evidenceSpecific = focus.focused && !combinedOutcomeLabel;
    return {
      id: occurrence === 1 ? idBase : `${idBase}-${occurrence}`,
      label,
      modelLabel,
      labelSource,
      archetype: item.archetype,
      priority: item.priority,
      source: evidenceSpecific ? 'explicit' : 'inferred',
      evidence,
      evidenceTextMatch: focus.exact,
      evidenceSpecific,
      evidenceActionFamilies: focus.actionFamilies,
      evidenceStatus: !evidence ? 'no-quote-inferred' : !focus.exact ? 'quote-not-found' : !focus.oneAction ? 'quote-too-broad-or-multi-action' : !focus.labelAnchor ? 'quote-does-not-anchor-label' : !focus.taxonomySupport ? 'quote-does-not-support-archetype' : 'quote-found-needs-semantic-review',
      semanticEvidenceReviewRequired: true,
      priorityNeedsReview,
      archetypeReviewFlags: [...new Set(flags)],
      archetypeNeedsReview,
      labelIsArchetypeCode: codeLabel,
      repairCandidateForManualReview: false,
      automaticRepairEligible: false
    };
  });
}

function hasTerms(text, regex) { return regex.test(String(text ?? '')); }

export function auditInvoiceCapabilities(capabilities) {
  const requirements = EXPECTED_INVOICE_CAPABILITIES_V24;
  const matchesFor = (requirement, item) => {
    if (item.priority !== 'must-have' || !item.evidenceSpecific || item.archetypeNeedsReview) return false;
    const combined = `${item.label} ${item.evidence}`;
    switch (requirement.id) {
      case 'document-upload': return item.archetype === 'file_upload' && hasTerms(combined, /\b(?:upload|submit|accept|attach|select|provide)\b/i) && hasTerms(combined, /\b(?:invoice|invoices|receipt|receipts|bill|bills|document|documents|scan|scanned)\b/i);
      case 'text-extraction': return item.archetype === 'document_ocr' && hasTerms(combined, /\b(?:ocr|extract|read)\b/i) && hasTerms(combined, /\b(?:text|content|contents)\b/i);
      case 'invoice-detail-detection': return item.archetype === 'document_field_extraction' && hasTerms(combined, /\b(?:detect|identify|capture|extract)\b/i) && hasTerms(combined, /\b(?:invoice|field|fields|details|data|vendor|supplier|date|amount|total|number)\b/i);
      case 'expense-categorization': return item.archetype === 'application_workflow' && hasTerms(combined, /\b(?:categorize|categorise|group|sort|classify)\w*\b/i) && hasTerms(combined, /\b(?:expense|expenses|spending|costs?)\b/i);
      case 'document-search': return item.archetype === 'search' && hasTerms(combined, /\b(?:search|find|lookup|look\s+up|filter|retrieve)\w*\b/i) && hasTerms(combined, /\b(?:document|documents|invoice|invoices|receipt|receipts|bill|bills|file|files|record|records|past)\b/i);
      case 'monthly-expense-summaries': return item.archetype === 'application_workflow' && hasTerms(combined, /\b(?:generate|prepare|show|display|create|produce|report|summarize|summarise)\w*\b/i) && hasTerms(combined, /\b(?:monthly|month|summary|summaries|spending|expense|expenses)\b/i);
      default: return false;
    }
  };

  return requirements.map((requirement) => {
    const candidates = capabilities.filter((item) => matchesFor(requirement, item));
    const ambiguous = capabilities.filter((item) => {
      if (item.priority !== 'must-have') return false;
      const combined = `${item.label} ${item.evidence}`;
      const textOrField = /\b(?:ocr|extract|read|detect|identify|capture)\b/i.test(combined) && /\b(?:text|content|contents|invoice|field|fields|details|data|vendor|supplier|date|amount|total)\b/i.test(combined);
      const mergeOrBroadFlag = item.archetypeReviewFlags?.includes('label_combines_multiple_outcomes') || item.archetypeReviewFlags?.includes('evidence_contains_multiple_or_unrecognized_actions');
      return (!item.evidenceSpecific || mergeOrBroadFlag) && textOrField && (item.archetype === 'document_ocr' || item.archetype === 'document_field_extraction');
    });
    let status = candidates.length ? 'possible-distinct-match-needs-human-review' : ambiguous.length ? 'merged-or-broad-capability-needs-review' : 'missing-from-extraction';
    return {
      ...requirement,
      status,
      candidateIds: candidates.map((item) => item.id),
      ambiguousCandidateIds: ambiguous.map((item) => item.id),
      automaticRepairEligible: false
    };
  });
}

export function assessGeneralReference(capabilities, reference) {
  const expected = [...new Set(reference.expectedArchetypes)];
  const observed = new Set(capabilities.filter((item) => item.priority === 'must-have' && item.evidenceSpecific && !item.archetypeNeedsReview).map((item) => item.archetype));
  const matched = expected.filter((item) => observed.has(item));
  return { expectedArchetypes: expected, matchedArchetypes: matched, missingArchetypes: expected.filter((item) => !observed.has(item)), valid: matched.length === expected.length };
}

export function summarizeV24Capabilities(capabilities) {
  const summary = {
    count: capabilities.length, explicitSpecificEvidence: 0, inferredOrUnfocused: 0, exactQuoteButUnfocused: 0,
    mustHave: 0, shouldHave: 0, niceToHave: 0, invalidPriority: 0, codeLabels: 0, archetypeWarnings: 0,
    combinedLabels: 0, automaticRepairEligible: 0
  };
  for (const item of capabilities) {
    if (item.source === 'explicit' && item.evidenceSpecific) summary.explicitSpecificEvidence += 1;
    else summary.inferredOrUnfocused += 1;
    if (item.evidenceTextMatch && !item.evidenceSpecific) summary.exactQuoteButUnfocused += 1;
    if (item.priority === 'must-have') summary.mustHave += 1;
    else if (item.priority === 'should-have') summary.shouldHave += 1;
    else if (item.priority === 'nice-to-have') summary.niceToHave += 1;
    else summary.invalidPriority += 1;
    if (item.labelIsArchetypeCode) summary.codeLabels += 1;
    if (item.archetypeNeedsReview) summary.archetypeWarnings += 1;
    if (item.archetypeReviewFlags.includes('label_combines_multiple_outcomes')) summary.combinedLabels += 1;
    if (item.automaticRepairEligible) summary.automaticRepairEligible += 1;
  }
  return summary;
}
