/**
 * CloudWise Bedrock Tool Spike v2.9 core.
 * Model returns user outcomes only; taxonomy is inferred locally.
 * Experimental only: no production imports and no repair execution.
 */
export const TOOL_NAME_V29 = 'report_capabilities';
export const PRIORITIES_V29 = Object.freeze(['must-have', 'should-have', 'nice-to-have']);
export const ARCHETYPES_V29 = Object.freeze([
  'file_upload', 'document_ocr', 'document_field_extraction', 'speech_to_text', 'media_transcode',
  'persistent_records', 'search', 'authentication', 'notification', 'generative_ai', 'realtime',
  'payments', 'event_streaming', 'application_workflow', 'unclassified'
]);

export const GENERAL_PROMPTS_V29 = Object.freeze([
  { id: 'video-learning', category: 'general', idea: 'Build a video learning platform where instructors upload lesson videos, students receive automatically generated captions, and videos are available in low, medium, and high resolutions.' },
  { id: 'appointment-booking', category: 'general', idea: 'Build an appointment booking app where customers choose available time slots, book or reschedule appointments, and receive an email confirmation.' },
  { id: 'inventory-alerts', category: 'general', idea: 'Build an inventory app where store staff add products, update stock quantities, and receive an email when an item falls below its reorder threshold.' },
  { id: 'recipe-directory', category: 'general', idea: 'Build a recipe website where cooks publish recipes with ingredients and instructions, and visitors search recipes by ingredient.' },
  { id: 'team-task-manager', category: 'general', idea: 'Build a task manager where team members create tasks, assign them to colleagues, set due dates, and receive a reminder one day before a task is due.' },
  { id: 'knowledge-support-assistant', category: 'general', idea: 'Build a customer support assistant that uses a generative AI model to answer questions using uploaded help articles and lets users rate each answer.' },
  { id: 'collaborative-whiteboard', category: 'general', idea: 'Build a shared whiteboard where multiple users draw together and see each other\'s changes instantly, and save each board for later.' }
]);

export const INVOICE_PROMPTS_V29 = Object.freeze([
  {
    id: 'invoice-original', category: 'invoice', label: 'Original CloudWise invoice prompt',
    idea: 'Build a document management platform where users upload scanned invoices and receipts. The application should extract text, detect invoice details, categorize expenses, allow users to search documents, and generate monthly expense summaries.'
  },
  {
    id: 'invoice-rephrase-1', category: 'invoice', label: 'Expense document management',
    idea: 'Create a system for managing expense documents. Users should upload photos or scans of invoices and receipts. Extract their text, identify invoice fields such as supplier, invoice date and total amount, categorize each expense, let users search their documents, and prepare monthly expense summaries.'
  },
  {
    id: 'invoice-rephrase-2', category: 'invoice', label: 'Expense management app',
    idea: 'I need an expense management app that accepts scanned bills and receipts, reads their contents, captures key invoice details (vendor, date, amount), groups expenses into categories, lets people find past documents, and shows monthly spending summaries.'
  },
  {
    id: 'invoice-rephrase-3', category: 'invoice', label: 'Receipt and invoice tracker',
    idea: 'Build a receipt and invoice tracker: people submit scanned documents, the system OCRs the text and detects important invoice data, sorts expenses into categories, provides document lookup, and creates a monthly summary of spending.'
  }
]);
export const PROMPTS_V29 = Object.freeze([...GENERAL_PROMPTS_V29, ...INVOICE_PROMPTS_V29]);

export const GENERAL_REFERENCES_V29 = Object.freeze([
  { id: 'video-learning', expectedArchetypes: ['file_upload', 'speech_to_text', 'media_transcode'] },
  { id: 'appointment-booking', expectedArchetypes: ['application_workflow', 'notification'] },
  { id: 'inventory-alerts', expectedArchetypes: ['application_workflow', 'notification'] },
  { id: 'recipe-directory', expectedArchetypes: ['application_workflow', 'search'] },
  { id: 'team-task-manager', expectedArchetypes: ['application_workflow', 'notification'] },
  { id: 'knowledge-support-assistant', expectedArchetypes: ['generative_ai', 'application_workflow'] },
  { id: 'collaborative-whiteboard', expectedArchetypes: ['realtime', 'persistent_records'] }
]);

// Action-level golden requirements for the seven general prompts.
// These are evaluation references only; they are not injected into the model prompt.
// Labels/anchors are manually curated from each idea so the evaluator can detect
// omissions hidden by broad archetype-only checks.
export const GENERAL_EXPECTED_CAPABILITIES_V29 = Object.freeze([
  { promptId: 'video-learning', id: 'video-upload', label: 'Upload lesson videos', archetype: 'file_upload', evidenceAnchor: 'instructors upload lesson videos', labelAliases: ['Upload lesson videos'] },
  { promptId: 'video-learning', id: 'video-captions', label: 'Generate video captions', archetype: 'speech_to_text', evidenceAnchor: 'students receive automatically generated captions', labelAliases: ['Generate video captions'] },
  { promptId: 'video-learning', id: 'video-resolutions', label: 'Provide video resolutions', archetype: 'media_transcode', evidenceAnchor: 'videos are available in low, medium, and high resolutions', labelAliases: ['Provide video resolutions', 'Provide multiple resolutions'] },

  { promptId: 'appointment-booking', id: 'choose-time-slots', label: 'Choose available time slots', archetype: 'application_workflow', evidenceAnchor: 'customers choose available time slots', labelAliases: ['Choose available time slots', 'Select available appointment slots'] },
  { promptId: 'appointment-booking', id: 'book-appointments', label: 'Book appointments', archetype: 'application_workflow', evidenceAnchor: 'book or reschedule appointments', labelAliases: ['Book appointments', 'Book an appointment'] },
  { promptId: 'appointment-booking', id: 'reschedule-appointments', label: 'Reschedule appointments', archetype: 'application_workflow', evidenceAnchor: 'book or reschedule appointments', labelAliases: ['Reschedule appointments', 'Reschedule an appointment'] },
  { promptId: 'appointment-booking', id: 'email-confirmation', label: 'Receive email confirmation', archetype: 'notification', evidenceAnchor: 'receive an email confirmation', labelAliases: ['Receive email confirmation', 'Receive an email confirmation'] },

  { promptId: 'inventory-alerts', id: 'add-products', label: 'Add products', archetype: 'application_workflow', evidenceAnchor: 'store staff add products', labelAliases: ['Add products', 'Add products to inventory'] },
  { promptId: 'inventory-alerts', id: 'update-stock', label: 'Update stock quantities', archetype: 'application_workflow', evidenceAnchor: 'update stock quantities', labelAliases: ['Update stock quantities'] },
  { promptId: 'inventory-alerts', id: 'low-stock-email', label: 'Receive low-stock email', archetype: 'notification', evidenceAnchor: 'receive an email when an item falls below its reorder threshold', labelAliases: ['Receive email when item falls below reorder threshold', 'Receive email notifications for low stock', 'Receive email when an item falls below its reorder threshold'] },

  { promptId: 'recipe-directory', id: 'publish-recipes', label: 'Publish recipes', archetype: 'application_workflow', evidenceAnchor: 'cooks publish recipes with ingredients and instructions', labelAliases: ['Publish recipes', 'Publish recipes with ingredients and instructions'] },
  { promptId: 'recipe-directory', id: 'search-recipes', label: 'Search recipes by ingredient', archetype: 'search', evidenceAnchor: 'visitors search recipes by ingredient', labelAliases: ['Search recipes by ingredient'] },

  { promptId: 'team-task-manager', id: 'create-tasks', label: 'Create tasks', archetype: 'application_workflow', evidenceAnchor: 'team members create tasks', labelAliases: ['Create tasks'] },
  { promptId: 'team-task-manager', id: 'assign-tasks', label: 'Assign tasks to colleagues', archetype: 'application_workflow', evidenceAnchor: 'assign them to colleagues', labelAliases: ['Assign tasks to colleagues', 'Assign tasks'] },
  { promptId: 'team-task-manager', id: 'set-due-dates', label: 'Set due dates for tasks', archetype: 'application_workflow', evidenceAnchor: 'set due dates', labelAliases: ['Set due dates for tasks', 'Set task due dates'] },
  { promptId: 'team-task-manager', id: 'task-reminder', label: 'Receive reminder before due date', archetype: 'notification', evidenceAnchor: 'receive a reminder one day before a task is due', labelAliases: ['Receive reminder one day before task due date', 'Receive reminder one day before a task is due'] },

  { promptId: 'knowledge-support-assistant', id: 'generative-ai-answering', label: 'Use generative AI to answer questions', archetype: 'generative_ai', evidenceAnchor: 'uses a generative AI model to answer questions', labelAliases: ['Use generative AI model to answer questions', 'Answer questions using a generative AI model'] },
  { promptId: 'knowledge-support-assistant', id: 'rate-answers', label: 'Rate each answer', archetype: 'application_workflow', evidenceAnchor: 'lets users rate each answer', labelAliases: ['Rate each answer', 'Let users rate each answer'] },

  { promptId: 'collaborative-whiteboard', id: 'whiteboard-drawing', label: 'Collaborative drawing', archetype: 'application_workflow', evidenceAnchor: 'multiple users draw together', labelAliases: ['Drawing workflow', 'Draw together on a shared whiteboard', 'Collaborative drawing'] },
  { promptId: 'collaborative-whiteboard', id: 'whiteboard-realtime-sync', label: 'Realtime synchronization', archetype: 'realtime', evidenceAnchor: "see each other's changes instantly", labelAliases: ['Realtime synchronization', 'Real-time collaboration', "See each other's changes instantly"] },
  { promptId: 'collaborative-whiteboard', id: 'save-whiteboards', label: 'Save boards for later', archetype: 'persistent_records', evidenceAnchor: 'save each board for later', labelAliases: ['Save board for later', 'Save shared whiteboards', 'Save each board for later'] }
]);

export const EXPECTED_INVOICE_CAPABILITIES_V29 = Object.freeze([
  { id: 'document-upload', label: 'Upload scanned invoices and receipts', family: 'file_ingestion', archetype: 'file_upload' },
  { id: 'text-extraction', label: 'Extract raw text from scanned documents', family: 'document_ocr', archetype: 'document_ocr' },
  { id: 'invoice-detail-detection', label: 'Identify structured invoice fields', family: 'document_fields', archetype: 'document_field_extraction' },
  { id: 'expense-categorization', label: 'Categorize expenses', family: 'expense_categorization', archetype: 'application_workflow' },
  { id: 'document-search', label: 'Search or find documents', family: 'document_search', archetype: 'search' },
  { id: 'monthly-expense-summaries', label: 'Generate monthly expense summaries', family: 'monthly_reporting', archetype: 'application_workflow' }
]);

const STOP_WORDS = new Set(['the','and','for','from','into','with','that','this','their','each','users','user','app','application','system','allow','lets','let','should','must','can','will','to','of','a','an','on','by','be','is','are','its','where','people','people']);
export function normalizeText(value) { return String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US'); }
export function isExactEvidenceQuote(idea, evidence) { const quote = normalizeText(evidence); return Boolean(quote) && normalizeText(idea).includes(quote); }

function evidenceTokens(value) {
  return normalizeText(value).replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
}
function stemEvidenceToken(token) {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 5 && token.endsWith('ing')) return token.slice(0, -3);
  if (token.length > 4 && token.endsWith('ed')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !/(ss|us|is)$/.test(token)) return token.slice(0, -1);
  return token;
}
export function evidenceMatchMode(idea, evidence) {
  if (isExactEvidenceQuote(idea, evidence)) return 'exact';
  const source = evidenceTokens(idea).map(stemEvidenceToken);
  const quote = evidenceTokens(evidence).map(stemEvidenceToken);
  if (!quote.length || quote.length > 18) return 'none';
  for (let start = 0; start <= source.length - quote.length; start += 1) {
    if (quote.every((token, index) => source[start + index] === token)) return 'inflection-normalized';
  }
  // Coordinated verbs can share an object: "book or reschedule appointments".
  // Search every possible first-token position and choose the tightest ordered span.
  // This avoids matching an earlier occurrence such as "appointment booking app".
  const clauses = String(idea ?? '').split(/[.!?;]/).map(evidenceTokens);
  let minimumSkipped = Number.POSITIVE_INFINITY;
  for (const clause of clauses) {
    const tokens = clause.map(stemEvidenceToken);
    for (let start = 0; start < tokens.length; start += 1) {
      if (tokens[start] !== quote[0]) continue;
      let cursor = start;
      let skipped = 0;
      let matched = true;
      for (let quoteIndex = 1; quoteIndex < quote.length; quoteIndex += 1) {
        let found = -1;
        for (let index = cursor + 1; index < tokens.length; index += 1) {
          if (tokens[index] === quote[quoteIndex]) { found = index; break; }
        }
        if (found < 0) { matched = false; break; }
        skipped += found - cursor - 1;
        cursor = found;
      }
      if (matched) minimumSkipped = Math.min(minimumSkipped, skipped);
    }
  }
  if (minimumSkipped > 0 && minimumSkipped <= 2) return 'coordinated-phrase';
  return 'none';
}
export function slugifyCapabilityLabel(label) {
  const slug = String(label ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-');
  return slug || 'capability';
}

const FAMILY_PATTERNS = Object.freeze([
  ['document_fields', /\b(?:detect|detects|detected|identify|identifies|identified|capture|captures|captured|extract|extracts|extracted)\b[^.!?]{0,65}\b(?:invoice\s+(?:details|fields|data)|fields?|vendor|supplier|invoice\s+number|date|amount|total|structured\s+data)\b/i],
  ['document_ocr', /\b(?:ocr|ocrs|ocr'd|extract|extracts|extracted|read|reads|reading)\b[^.!?]{0,45}\b(?:raw\s+)?(?:text|contents?|content)\b/i],
  ['document_search', /(?:\b(?:search|searches|searched|find|finds|found|filter|filters|filtered|lookup|look\s+up|browse|retrieve|provide|provides|provided)\b[^.!?]{0,60}\b(?:documents?|invoices?|receipts?|bills?|files?|records?|recipes?|items?|past|lookup)\b|\b(?:document|file|invoice|receipt)\s+lookup\b)/i],
  ['file_ingestion', /\b(?:upload|uploads|uploading|submit|submits|submitting|accept|accepts|accepting|attach|attaches|attaching|select|selects|selecting)\b[^.!?]{0,60}\b(?:files?|documents?|invoices?|receipts?|bills?|photos?|scans?|videos?|articles?|images?)\b/i],
  ['expense_categorization', /\b(?:categorize|categorise|categorizes|categorises|group|groups|grouped|sort|sorts|sorted|classify|classifies|classified)\b[^.!?]{0,55}\b(?:expenses?|spending|costs?)\b/i],
  ['monthly_reporting', /\b(?:generate|generates|generated|prepare|prepares|prepared|show|shows|display|displays|create|creates|created|produce|produces|produced|report|reports|summarize|summarizes|summarise|summarises)\b[^.!?]{0,65}\b(?:monthly|month|spending|expense|expenses|summary|summaries|report|reports)\b/i],
  ['media_caption', /\b(?:generate|generates|generated|create|creates|created|produce|produces|produced|receive|receives|received)\b[^.!?]{0,55}\b(?:captions?|transcripts?|subtitles?)\b/i],
  ['media_transcode', /\b(?:transcode|transcodes|transcoded|convert|converts|converted|provide|provides|available|offer|offers)\b[^.!?]{0,70}\b(?:resolution|resolutions|formats?|quality|videos?|media)\b/i],
  ['notification', /\b(?:send|sends|sent|receive|receives|received|get|gets|notify|notifies|notified|alert|alerts|remind|reminds|reminded|email|emails)\b[^.!?]{0,70}\b(?:email|emails|alert|alerts|notifications?|reminders?|confirmation)\b/i],
  ['appointment_workflow', /\b(?:book|books|booked|booking|reschedule|reschedules|rescheduled|choose|chooses|select|selects|pick|picks)\b[^.!?]{0,65}\b(?:appointments?|slots?|time)\b/i],
  ['task_workflow', /\b(?:create|creates|created|assign|assigns|assigned|set|sets|schedule|schedules|scheduled)\b[^.!?]{0,65}\b(?:tasks?|due\s+dates?|colleagues?)\b/i],
  ['inventory_workflow', /\b(?:add|adds|added|update|updates|updated|manage|manages|managed)\b[^.!?]{0,65}\b(?:products?|stock|quantit(?:y|ies)|inventory)\b/i],
  ['realtime_collaboration', /\b(?:see|view|receive|share|sync|synchronize|synchronise)\b[^.!?]{0,65}\b(?:changes|updates|instantly|immediately|together|real[- ]?time)\b/i],
  ['persistent_storage', /\b(?:save|saves|saved|store|stores|stored|retain|retains|retained|persist|persists|persisted)\b[^.!?]{0,65}\b(?:boards?|records?|data|documents?|files?|videos?|recipes?|tasks?|ratings?)\b/i],
  ['drawing', /\b(?:draw|draws|drawing|sketch|sketches)\b[^.!?]{0,45}\b(?:board|whiteboard|together|canvas)\b/i],
  ['rating', /\b(?:rate|rates|rated|rating|ratings|review|reviews)\b[^.!?]{0,55}\b(?:answers?|responses?|service|product)\b/i],
  ['generative_ai', /\b(?:generative\s+ai|artificial\s+intelligence|large\s+language\s+model|\bllm\b|\bai\b|machine\s+learning|foundation\s+model)\b/i],
  ['authentication', /\b(?:sign\s+in|signs\s+in|log\s+in|logs\s+in|authenticate|authentication|login)\b/i],
  ['payments', /\b(?:pay|payment|payments|checkout|billing|subscription\s+fee)\b/i],
  ['event_streaming', /\b(?:event\s+stream|streaming\s+events|continuous\s+events|event\s+streaming)\b/i]
]);

export function detectActionFamilies(text) {
  const value = String(text ?? '');
  const matched = FAMILY_PATTERNS.filter(([, pattern]) => pattern.test(value)).map(([family]) => family);
  if (matched.length) return matched;
  if (/\b(?:publish|publishes|published|create|creates|created|manage|manages|managed|build|builds|built|answer|answers|answered)\b/i.test(value)) return ['application_workflow'];
  return [];
}

function meaningfulTokens(value) {
  return normalizeText(value).replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
    .map((token) => token.replace(/s$/, ''))
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}
function labelAnchorsEvidence(label, evidence) {
  const left = new Set(meaningfulTokens(label));
  const right = new Set(meaningfulTokens(evidence));
  if ([...left].some((token) => right.has(token))) return true;
  const bridges = [
    new Set(['read','reads','reading','ocr','extract','extraction','text','content','contents']),
    new Set(['invoice','field','fields','detail','details','data','vendor','supplier','date','amount','total','number','detect','identify','capture']),
    new Set(['upload','accept','submit','attach','provide','scan','scanned','photo','photos','bill','bills','receipt','receipts','document','documents']),
    new Set(['summary','summaries','summarize','summarise','report','reports','monthly','spending','expense','expenses','prepare','generate','show']),
    new Set(['search','find','lookup','filter','browse','retrieve','document','documents','record','records','recipe','recipes','past']),
    new Set(['save','saves','saving','saved','store','stores','stored','persist','persists','persisted','board','boards','whiteboard','whiteboards','later'])
  ];
  return bridges.some((group) => [...left].some((token) => group.has(token)) && [...right].some((token) => group.has(token)));
}

function familyToArchetype(family) {
  const map = {
    file_ingestion: 'file_upload', document_ocr: 'document_ocr', document_fields: 'document_field_extraction',
    expense_categorization: 'application_workflow', monthly_reporting: 'application_workflow', document_search: 'search',
    media_caption: 'speech_to_text', media_transcode: 'media_transcode', notification: 'notification',
    appointment_workflow: 'application_workflow', task_workflow: 'application_workflow', inventory_workflow: 'application_workflow',
    realtime_collaboration: 'realtime', persistent_storage: 'persistent_records', drawing: 'application_workflow',
    rating: 'application_workflow', application_workflow: 'application_workflow', generative_ai: 'generative_ai', authentication: 'authentication', payments: 'payments', event_streaming: 'event_streaming'
  };
  return map[family] || null;
}

function inferFromLabel(label, idea) {
  const value = normalizeText(label);
  if (/\b(?:persistent records?|store records?|retain records?|data storage)\b/.test(value)) return 'persistent_records';
  if (/\b(?:authentication|sign in|login)\b/.test(value)) return 'authentication';
  if (/\b(?:search|find|lookup|filter)\b/.test(value)) return 'search';
  if (/\b(?:upload|submit|attach)\b/.test(value) && /\b(?:file|document|invoice|receipt|bill|video|image)\b/.test(value)) return 'file_upload';
  if (/\b(?:ocr|extract text|read text)\b/.test(value)) return 'document_ocr';
  if (/\b(?:invoice fields?|invoice details?|vendor|supplier|invoice amount|invoice total)\b/.test(value)) return 'document_field_extraction';
  if (/\b(?:caption|captions|transcript|transcripts|speech to text)\b/.test(value) && /\b(?:video|audio|speech|caption|transcript)\b/.test(normalizeText(idea))) return 'speech_to_text';
  if (/\b(?:resolution|transcode|video formats?)\b/.test(value)) return 'media_transcode';
  if (/\b(?:notification|email|reminder|alert|confirmation)\b/.test(value)) return 'notification';
  if (/\b(?:real.?time|collaboration|shared updates)\b/.test(value)) return 'realtime';
  if (/\b(?:generative ai|large language model|\bai\b|machine learning)\b/.test(value)) return 'generative_ai';
  if (/\b(?:payment|checkout|billing)\b/.test(value)) return 'payments';
  if (/\b(?:event stream|streaming events)\b/.test(value)) return 'event_streaming';
  return 'unclassified';
}

function collapseEquivalentVariants(capabilities) {
  const variants = /\b(?:low|medium|high|standard|hd|full\s+hd|ultra\s+hd|4k|8k|480p|720p|1080p|1440p|2160p)\b/gi;
  const groups = new Map();
  const output = [];
  for (const item of capabilities) {
    const families = detectActionFamilies(item?.evidence || '');
    const label = String(item?.label || '').trim();
    const evidence = String(item?.evidence || '').trim();
    if (families.includes('media_transcode') && label && evidence && variants.test(label)) {
      variants.lastIndex = 0;
      const base = normalizeText(label.replace(variants, 'variant').replace(/\s+/g, ' ').trim());
      const key = `${normalizeText(evidence)}::${base}`;
      if (!groups.has(key)) {
        const group = { ...item, _variantLabels: [label], _variantPriorities: [item.priority] };
        groups.set(key, group);
        output.push(group);
      } else {
        const group = groups.get(key);
        group._variantLabels.push(label);
        group._variantPriorities.push(item.priority);
      }
    } else output.push({ ...item });
  }
  return output.map((item) => {
    if (!item._variantLabels) return item;
    const uniqueLabels = [...new Set(item._variantLabels)];
    if (uniqueLabels.length > 1) {
      const evidenceLabel = String(item.evidence).replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim();
      item.label = evidenceLabel ? evidenceLabel.charAt(0).toUpperCase() + evidenceLabel.slice(1) : uniqueLabels[0];
      item.modelLabel = uniqueLabels.join(' | ');
      item.variantMerged = true;
      const rank = { 'must-have': 0, 'should-have': 1, 'nice-to-have': 2 };
      item.priority = item._variantPriorities.reduce((best, current) => (rank[current] ?? 1) < (rank[best] ?? 1) ? current : best, 'nice-to-have');
    }
    delete item._variantLabels;
    delete item._variantPriorities;
    return item;
  });
}

function shortestSingleFamilyQuote(candidate, family, idea) {
  const value = String(candidate ?? '');
  if (detectActionFamilies(value).length === 1 && detectActionFamilies(value)[0] === family) {
    const first = value.search(/[A-Za-z0-9]/);
    const last = value.search(/\S\s*$/);
    const start = Math.max(0, first);
    const end = last >= 0 ? last + 1 : value.length;
    return { quote: value.slice(start, end), start, end, size: evidenceTokens(value).length };
  }
  const tokens = [...value.matchAll(/[A-Za-z0-9]+(?:['’][A-Za-z0-9]+)*/g)];
  const options = [];
  for (let size = 2; size <= Math.min(18, tokens.length); size += 1) {
    for (let start = 0; start + size <= tokens.length; start += 1) {
      const first = tokens[start];
      const last = tokens[start + size - 1];
      const quote = value.slice(first.index, last.index + last[0].length).trim();
      const detected = detectActionFamilies(quote);
      if (detected.length === 1 && detected[0] === family && evidenceMatchMode(idea, quote) !== 'none') {
        options.push({ quote, start: first.index, end: last.index + last[0].length, size });
      }
    }
  }
  options.sort((a, b) => a.size - b.size || a.start - b.start || b.end - a.end);
  return options[0] || null;
}

function extractDistinctFamilySegments(evidence, idea) {
  const value = String(evidence ?? '');
  const segments = [];
  for (const [family, pattern] of FAMILY_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags.replace(/g/g, ''));
    const match = regex.exec(value);
    if (!match) continue;
    const shortened = shortestSingleFamilyQuote(match[0], family, idea);
    if (!shortened) continue;
    const start = match.index + shortened.start;
    const end = match.index + shortened.end;
    segments.push({ family, quote: shortened.quote, start, end });
  }
  segments.sort((a, b) => a.start - b.start || a.end - b.end);
  const nonOverlapping = [];
  for (const segment of segments) {
    const overlaps = nonOverlapping.some((prior) => segment.start < prior.end && prior.start < segment.end);
    if (!overlaps && !nonOverlapping.some((prior) => prior.family === segment.family)) nonOverlapping.push(segment);
  }
  return nonOverlapping;
}

function splitMultiFamilyEvidenceCandidates(capabilities, idea) {
  const expanded = [];
  for (const item of capabilities) {
    const evidence = typeof item?.evidence === 'string' ? item.evidence.trim() : '';
    const families = detectActionFamilies(evidence);
    if (families.length <= 1) {
      expanded.push(item);
      continue;
    }
    const segments = extractDistinctFamilySegments(evidence, idea);
    if (segments.length !== families.length) {
      expanded.push(item);
      continue;
    }
    for (const segment of segments) {
      const phrase = segment.quote.replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim();
      const label = phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : String(item.label || 'Capability needs clarification');
      expanded.push({
        ...item,
        label,
        evidence: segment.quote,
        splitFromCombinedEvidence: true,
        parentModelLabel: String(item.label || '')
      });
    }
  }
  return expanded;
}

export function normalizeV29Capabilities(capabilities, idea) {
  const seen = new Map();
  const atomic = splitMultiFamilyEvidenceCandidates(capabilities, idea);
  const collapsed = collapseEquivalentVariants(atomic);
  return collapsed.map((item) => {
    const modelLabel = typeof item?.label === 'string' ? item.label.trim() : '';
    const evidence = typeof item?.evidence === 'string' ? item.evidence.trim() : '';
    const priorityRaw = typeof item?.priority === 'string' ? item.priority : '';
    const priorityValid = PRIORITIES_V29.includes(priorityRaw);
    const exact = isExactEvidenceQuote(idea, evidence);
    const matchMode = evidenceMatchMode(idea, evidence);
    const evidenceMatched = matchMode !== 'none';
    const families = detectActionFamilies(evidence);
    const singleFamily = families.length === 1;
    const familyArchetype = singleFamily ? familyToArchetype(families[0]) : null;
    const inferredArchetype = familyArchetype || inferFromLabel(modelLabel, idea);
    const archetype = inferredArchetype || 'unclassified';
    const codeLabel = ARCHETYPES_V29.includes(normalizeText(modelLabel).replace(/[ -]/g, '_'));
    const anchor = modelLabel ? labelAnchorsEvidence(modelLabel, evidence) : false;
    const focused = evidenceMatched && evidenceTokens(evidence).length <= 18 && singleFamily && (anchor || codeLabel) && Boolean(familyArchetype);
    const evidenceLabel = evidence.replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim();
    const label = modelLabel && !codeLabel ? modelLabel : (focused && evidenceLabel ? evidenceLabel.charAt(0).toUpperCase() + evidenceLabel.slice(1) : 'Capability needs clarification');
    const optionalCue = /\b(?:optional|optionally|nice[- ]to[- ]have|could|might|may|if desired|if needed|not essential|later phase)\b/i.test(idea);
    const source = focused ? 'explicit' : 'inferred';
    const priorityNeedsReview = focused && priorityRaw !== 'must-have' && !optionalCue;
    const priority = priorityValid ? (source === 'inferred' && priorityRaw === 'must-have' ? 'should-have' : priorityRaw) : 'should-have';
    const flags = [];
    if (!priorityValid) flags.push('invalid_priority_defaulted');
    if (!focused && evidenceMatched) flags.push(families.length > 1 ? 'evidence_contains_multiple_actions' : 'quote_does_not_anchor_one_outcome');
    if (archetype === 'file_upload' && !/\b(?:upload|uploads|uploading|submit|submits|submitting|accept|accepts|attaching|attach|attaches|select|selects|provide|provides)\b/i.test(idea)) flags.push('upload_intent_needs_review');
    if (archetype === 'generative_ai' && !/\b(?:ai|artificial intelligence|large language model|llm|machine learning|foundation model)\b/i.test(idea)) flags.push('ai_intent_needs_review');
    if (archetype === 'search' && !/\b(?:search|find|filter|lookup|look\s+up|browse|retrieve)\b/i.test(idea)) flags.push('search_intent_needs_review');
    const idBase = slugifyCapabilityLabel(label);
    const occurrence = (seen.get(idBase) || 0) + 1;
    seen.set(idBase, occurrence);
    return {
      id: occurrence === 1 ? idBase : `${idBase}-${occurrence}`,
      label,
      modelLabel: item.variantMerged ? item.modelLabel : modelLabel,
      labelSource: item.variantMerged ? 'merged-variant-evidence' : item.splitFromCombinedEvidence ? 'split-from-combined-evidence' : codeLabel ? (focused ? 'evidence-derived' : 'model-code-unresolved') : 'model',
      ...(item.splitFromCombinedEvidence ? { parentModelLabel: item.parentModelLabel } : {}),
      archetype,
      priority,
      source,
      evidence,
      evidenceTextMatch: exact,
      evidenceMatchMode: matchMode,
      evidenceSpecific: focused,
      evidenceActionFamilies: families,
      evidenceStatus: !evidence ? 'no-quote-inferred' : !evidenceMatched ? 'quote-not-found' : !singleFamily ? 'quote-contains-multiple-actions' : !focused ? 'quote-does-not-anchor-one-outcome' : matchMode === 'exact' ? 'quote-focused-needs-semantic-review' : `${matchMode}-focused-needs-semantic-review`,
      semanticEvidenceReviewRequired: true,
      priorityNeedsReview,
      archetypeNeedsReview: archetype === 'unclassified' || flags.some((flag) => flag.endsWith('needs_review')),
      reviewFlags: flags,
      labelIsArchetypeCode: codeLabel,
      automaticRepairEligible: false
    };
  });
}
function isPassiveUploadedSourceCandidate(item) {
  const label = normalizeText(item?.label);
  const evidence = normalizeText(item?.evidence);
  const labelSaysUpload = /\b(?:upload|uploads|uploading)\b/.test(label);
  const passiveSourcePhrase = /^(?:(?:already|previously)\s+)?uploaded\s+(?:(?:help|support|knowledge|reference|source)\s+)?(?:articles?|documents?|files?|materials?)\b/.test(evidence);
  return labelSaysUpload && passiveSourcePhrase && detectActionFamilies(evidence).length === 0;
}

export function normalizeV29CapabilityBatch(capabilities, idea) {
  const included = [];
  const excludedCandidates = [];
  for (const item of capabilities) {
    if (isPassiveUploadedSourceCandidate(item)) {
      excludedCandidates.push({
        label: String(item.label || ''),
        evidence: String(item.evidence || ''),
        reason: 'passive_source_material_not_a_requested_user_action'
      });
    } else included.push(item);
  }
  return {
    capabilities: normalizeV29Capabilities(included, idea),
    excludedCandidates
  };
}

export function validateV29ToolPayload(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { valid: false, errors: ['toolUse.input must be an object'], capabilities: [] };
  for (const key of Object.keys(input)) if (key !== 'capabilities') errors.push(`Unexpected root field: ${key}`);
  if (!Array.isArray(input.capabilities)) return { valid: false, errors: [...errors, 'capabilities must be an array'], capabilities: [] };
  if (input.capabilities.length > 25) errors.push(`Capability count ${input.capabilities.length} exceeds safety ceiling 25; nothing was truncated`);
  const allowed = new Set(['label', 'priority', 'evidence']);
  input.capabilities.forEach((item, index) => {
    const prefix = `capabilities[${index}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) { errors.push(`${prefix} must be an object`); return; }
    for (const key of Object.keys(item)) if (!allowed.has(key)) errors.push(`${prefix} has unexpected field: ${key}`);
    for (const field of ['label', 'priority', 'evidence']) if (item[field] === undefined || item[field] === null) errors.push(`${prefix}.${field} is required`);
    if (typeof item.label !== 'string' || !item.label.trim()) errors.push(`${prefix}.label must be a non-empty string`);
    if (typeof item.priority !== 'string' || !PRIORITIES_V29.includes(item.priority)) errors.push(`${prefix}.priority is invalid`);
    if (typeof item.evidence !== 'string') errors.push(`${prefix}.evidence must be a string`);
  });
  return { valid: errors.length === 0, errors, capabilities: input.capabilities };
}

export function auditInvoiceCapabilities(capabilities) {
  return EXPECTED_INVOICE_CAPABILITIES_V29.map((expected) => {
    const candidates = capabilities.filter((item) => item.priority === 'must-have' && item.evidenceSpecific && item.evidenceActionFamilies.includes(expected.family) && item.archetype === expected.archetype);
    const ambiguous = capabilities.filter((item) => item.priority === 'must-have' && !item.evidenceSpecific && item.evidenceActionFamilies.includes(expected.family));
    const status = candidates.length ? 'possible-distinct-match-needs-human-review' : ambiguous.length ? 'merged-or-broad-evidence-needs-review' : 'missing-from-extraction';
    return { ...expected, status, candidateIds: candidates.map((item) => item.id), ambiguousCandidateIds: ambiguous.map((item) => item.id), automaticRepairEligible: false };
  });
}

function normalizeAlias(value) { return normalizeText(value).replace(/[^a-z0-9]+/g, ' ').trim(); }

function quoteMatchesAnchor(anchor, evidence) {
  const normalizedAnchor = normalizeText(anchor);
  const normalizedEvidence = normalizeText(evidence);
  if (!normalizedAnchor || !normalizedEvidence) return false;
  if (normalizedAnchor.includes(normalizedEvidence)) return true;
  return evidenceMatchMode(anchor, evidence) !== 'none';
}

export function auditGeneralCapabilities(capabilities, promptId) {
  const expected = GENERAL_EXPECTED_CAPABILITIES_V29.filter((item) => item.promptId === promptId);
  const audits = expected.map((requirement) => {
    const aliasSet = new Set(requirement.labelAliases.map(normalizeAlias));
    const labelCandidates = capabilities.filter((item) => aliasSet.has(normalizeAlias(item.label)));
    const quoteCandidates = labelCandidates.filter((item) => quoteMatchesAnchor(requirement.evidenceAnchor, item.evidence));
    const correctTypeCandidates = quoteCandidates.filter((item) => item.archetype === requirement.archetype);
    const focusedCandidates = correctTypeCandidates.filter((item) => item.evidenceSpecific && item.source === 'explicit' && item.priority === 'must-have' && !item.archetypeNeedsReview);
    const wrongTypeCandidates = quoteCandidates.filter((item) => item.archetype !== requirement.archetype);
    let status;
    if (focusedCandidates.length) status = 'focused-candidate-needs-human-review';
    else if (correctTypeCandidates.length) status = 'quote-and-label-match-but-local-validation-needs-review';
    else if (wrongTypeCandidates.length) status = 'wrong-archetype-needs-review';
    else if (labelCandidates.length) status = 'label-match-evidence-mismatch';
    else status = 'missing-from-extraction';
    return {
      ...requirement,
      status,
      labelCandidateIds: labelCandidates.map((item) => item.id),
      candidateIds: quoteCandidates.map((item) => item.id),
      focusedCandidateIds: focusedCandidates.map((item) => item.id),
      wrongArchetypeCandidateIds: wrongTypeCandidates.map((item) => item.id),
      duplicateCandidateCount: Math.max(0, correctTypeCandidates.length - 1),
      automaticRepairEligible: false
    };
  });
  const referencedIds = new Set(audits.flatMap((item) => item.labelCandidateIds));
  const unexpectedCandidates = capabilities.filter((item) => !referencedIds.has(item.id)).map((item) => ({ id: item.id, label: item.label, archetype: item.archetype }));
  return { requirements: audits, unexpectedCandidates };
}

export function summarizeGeneralCapabilityAudits(audits) {
  const requirementsByPrompt = audits.map((item) => Array.isArray(item) ? item : (item?.requirements || []));
  const all = requirementsByPrompt.flat();
  const unexpectedCandidates = audits.flatMap((item) => item?.unexpectedCandidates || []);
  return {
    prompts: audits.length,
    totalExpectedChecks: all.length,
    focusedCandidateMatches: all.filter((item) => item.status === 'focused-candidate-needs-human-review').length,
    quoteMatchedButLocallyUnfocused: all.filter((item) => item.status === 'quote-and-label-match-but-local-validation-needs-review').length,
    wrongArchetype: all.filter((item) => item.status === 'wrong-archetype-needs-review').length,
    labelEvidenceMismatches: all.filter((item) => item.status === 'label-match-evidence-mismatch').length,
    missingFromExtraction: all.filter((item) => item.status === 'missing-from-extraction').length,
    duplicateCandidateCount: all.reduce((sum, item) => sum + item.duplicateCandidateCount, 0),
    candidatesFound: all.filter((item) => item.candidateIds.length > 0).length,
    unexpectedCapabilities: unexpectedCandidates.length,
    unexpectedCapabilityDetails: unexpectedCandidates,
    note: 'Atomic requirement candidates are checked by curated action labels, source evidence anchors, archetype, and focus status. Candidate matches still require human semantic review.'
  };
}

// Retained for comparison only. Broad archetype presence is not a feature-completeness score.
export function assessGeneralReference(capabilities, reference) {
  const expected = [...new Set(reference.expectedArchetypes)];
  const observed = new Set(capabilities.filter((item) => item.priority === 'must-have' && item.evidenceSpecific && !item.archetypeNeedsReview).map((item) => item.archetype));
  const matched = expected.filter((item) => observed.has(item));
  return { expectedArchetypes: expected, matchedArchetypes: matched, missingArchetypes: expected.filter((item) => !observed.has(item)), valid: matched.length === expected.length, interpretation: 'Broad taxonomy smoke test only; does not prove every requested action was extracted.' };
}

export function summarizeV29Capabilities(capabilities) {
  const summary = { count: capabilities.length, explicitFocused: 0, focusedExactQuotes: 0, focusedNormalizedQuotes: 0, focusedCoordinatedQuotes: 0, inferredOrUnfocused: 0, exactQuoteButUnfocused: 0, mustHave: 0, shouldHave: 0, niceToHave: 0, invalidArchetype: 0, invalidPriority: 0, codeLabels: 0, reviewFlags: 0 };
  for (const item of capabilities) {
    if (item.source === 'explicit' && item.evidenceSpecific) {
      summary.explicitFocused += 1;
      if (item.evidenceMatchMode === 'exact') summary.focusedExactQuotes += 1;
      else if (item.evidenceMatchMode === 'inflection-normalized') summary.focusedNormalizedQuotes += 1;
      else if (item.evidenceMatchMode === 'coordinated-phrase') summary.focusedCoordinatedQuotes += 1;
    } else summary.inferredOrUnfocused += 1;
    if (item.evidenceTextMatch && !item.evidenceSpecific) summary.exactQuoteButUnfocused += 1;
    if (item.priority === 'must-have') summary.mustHave += 1; else if (item.priority === 'should-have') summary.shouldHave += 1; else if (item.priority === 'nice-to-have') summary.niceToHave += 1; else summary.invalidPriority += 1;
    if (item.archetype === 'unclassified') summary.invalidArchetype += 1;
    if (item.labelIsArchetypeCode) summary.codeLabels += 1;
    if (item.reviewFlags.length) summary.reviewFlags += 1;
  }
  return summary;
}
