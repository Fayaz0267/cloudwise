import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOOL_NAME_V29, ARCHETYPES_V29, PRIORITIES_V29, PROMPTS_V29,
  EXPECTED_INVOICE_CAPABILITIES_V29, validateV29ToolPayload, normalizeV29Capabilities, normalizeV29CapabilityBatch, evidenceMatchMode,
  detectActionFamilies, auditInvoiceCapabilities, assessGeneralReference,
  GENERAL_REFERENCES_V29, summarizeV29Capabilities, slugifyCapabilityLabel,
  GENERAL_EXPECTED_CAPABILITIES_V29, auditGeneralCapabilities, summarizeGeneralCapabilityAudits
} from '../scripts/bedrock-tool-spike-v2-9-core.mjs';

const invoiceIdea = 'Build a document management platform where users upload scanned invoices and receipts. The application should extract text, detect invoice details, categorize expenses, allow users to search documents, and generate monthly expense summaries.';
const fullInvoice = [
  { label: 'Upload scanned invoices and receipts', priority: 'must-have', evidence: 'upload scanned invoices and receipts' },
  { label: 'Extract text from scanned documents', priority: 'must-have', evidence: 'extract text' },
  { label: 'Identify structured invoice details', priority: 'must-have', evidence: 'detect invoice details' },
  { label: 'Categorize expenses', priority: 'must-have', evidence: 'categorize expenses' },
  { label: 'Search documents', priority: 'must-have', evidence: 'search documents' },
  { label: 'Generate monthly expense summaries', priority: 'must-have', evidence: 'generate monthly expense summaries' }
];

test('v2.9 uses the existing forced-tool name and exposes no model taxonomy', () => {
  assert.equal(TOOL_NAME_V29, 'report_capabilities');
  assert.equal(ARCHETYPES_V29.includes('document_ocr'), true);
  assert.equal(ARCHETYPES_V29.includes('document_field_extraction'), true);
  assert.ok(PRIORITIES_V29.includes('must-have'));
});

test('consolidated checkpoint contains seven general prompts and four invoice prompts', () => {
  assert.equal(PROMPTS_V29.filter((item) => item.category === 'general').length, 7);
  assert.equal(PROMPTS_V29.filter((item) => item.category === 'invoice').length, 4);
  assert.equal(EXPECTED_INVOICE_CAPABILITIES_V29.length, 6);
});

test('payload accepts outcome fields only', () => {
  const valid = validateV29ToolPayload({ capabilities: [{ label: 'Extract text from documents', priority: 'must-have', evidence: 'extract text' }] });
  assert.equal(valid.valid, true);
  const invalid = validateV29ToolPayload({ capabilities: [{ id: '1', label: 'Extract text', archetype: 'document_ocr', priority: 'must-have', evidence: 'extract text' }] });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((message) => message.includes('unexpected field: id')));
  assert.ok(invalid.errors.some((message) => message.includes('unexpected field: archetype')));
});

test('payload refuses an excessive capability list without truncating it', () => {
  const capabilities = Array.from({ length: 26 }, (_, i) => ({ label: `Feature ${i}`, priority: 'should-have', evidence: '' }));
  const result = validateV29ToolPayload({ capabilities });
  assert.equal(result.valid, false);
  assert.equal(result.capabilities.length, 26);
});

test('focused quote for raw OCR maps to document_ocr', () => {
  const [item] = normalizeV29Capabilities([{ label: 'Extract raw text from documents', priority: 'must-have', evidence: 'extract text' }], invoiceIdea);
  assert.equal(item.archetype, 'document_ocr');
  assert.equal(item.source, 'explicit');
  assert.equal(item.evidenceSpecific, true);
});

test('focused invoice field quote maps separately to document_field_extraction', () => {
  const [item] = normalizeV29Capabilities([{ label: 'Identify invoice fields', priority: 'must-have', evidence: 'detect invoice details' }], invoiceIdea);
  assert.equal(item.archetype, 'document_field_extraction');
  assert.equal(item.source, 'explicit');
  assert.equal(item.evidenceSpecific, true);
});

test('OCR and field detection remain different local archetypes', () => {
  const items = normalizeV29Capabilities([
    { label: 'Extract text', priority: 'must-have', evidence: 'extract text' },
    { label: 'Identify invoice fields', priority: 'must-have', evidence: 'detect invoice details' }
  ], invoiceIdea);
  assert.deepEqual(items.map((item) => item.archetype), ['document_ocr', 'document_field_extraction']);
});

test('combined OCR and field quote is split only when exact non-overlapping action phrases exist', () => {
  const items = normalizeV29Capabilities([{ label: 'Extract text and identify invoice details', priority: 'must-have', evidence: 'extract text, detect invoice details' }], invoiceIdea);
  assert.deepEqual(items.map((item) => item.archetype), ['document_ocr', 'document_field_extraction']);
  assert.ok(items.every((item) => item.evidenceSpecific && item.source === 'explicit'));
  assert.ok(items.every((item) => item.labelSource === 'split-from-combined-evidence'));
  assert.ok(items.every((item) => item.automaticRepairEligible === false));
});

test('expense categorization and monthly reporting are distinct action families', () => {
  assert.deepEqual(detectActionFamilies('categorize expenses'), ['expense_categorization']);
  assert.deepEqual(detectActionFamilies('generate monthly expense summaries'), ['monthly_reporting']);
});

test('search does not get inferred from choosing a time slot', () => {
  assert.deepEqual(detectActionFamilies('customers choose available time slots'), ['appointment_workflow']);
  const [item] = normalizeV29Capabilities([{ label: 'Choose available time slots', priority: 'must-have', evidence: 'customers choose available time slots' }], 'Customers choose available time slots.');
  assert.equal(item.archetype, 'application_workflow');
});

test('recipe publishing is a workflow and ingredient lookup is search', () => {
  const idea = 'Build a recipe website where cooks publish recipes with ingredients and instructions, and visitors search recipes by ingredient.';
  const items = normalizeV29Capabilities([
    { label: 'Publish recipes', priority: 'must-have', evidence: 'cooks publish recipes' },
    { label: 'Search recipes by ingredient', priority: 'must-have', evidence: 'search recipes by ingredient' }
  ], idea);
  assert.deepEqual(items.map((item) => item.archetype), ['application_workflow', 'search']);
  assert.ok(items.every((item) => item.evidenceSpecific));
});

test('no enum checklist can be supplied by the model through the payload', () => {
  const input = { capabilities: ARCHETYPES_V29.filter((name) => name !== 'unclassified').map((name) => ({ label: name, priority: 'should-have', evidence: '' })) };
  const result = validateV29ToolPayload(input);
  assert.equal(result.valid, true);
  const normalized = normalizeV29Capabilities(result.capabilities, 'Build a recipe website where visitors search recipes by ingredient.');
  assert.ok(normalized.every((item) => item.source === 'inferred'));
  assert.ok(normalized.every((item) => !item.evidenceSpecific));
  assert.ok(normalized.filter((item) => item.archetype === 'unclassified').length > 0);
});

test('model-supplied taxonomy code label is replaced from a focused quote', () => {
  const [item] = normalizeV29Capabilities([{ label: 'document_ocr', priority: 'must-have', evidence: 'extract text' }], invoiceIdea);
  assert.equal(item.labelSource, 'evidence-derived');
  assert.equal(item.label, 'Extract text');
  assert.equal(item.labelIsArchetypeCode, true);
});

test('inferred must-have is downgraded to should-have and never repair eligible', () => {
  const [item] = normalizeV29Capabilities([{ label: 'Store uploaded documents', priority: 'must-have', evidence: '' }], invoiceIdea);
  assert.equal(item.source, 'inferred');
  assert.equal(item.priority, 'should-have');
  assert.equal(item.automaticRepairEligible, false);
});

test('an exact quote spanning three independently anchored actions is split into atomic outcomes', () => {
  const quote = 'The application should extract text, detect invoice details, categorize expenses,';
  const items = normalizeV29Capabilities([{ label: 'Process invoice documents', priority: 'must-have', evidence: quote }], invoiceIdea);
  assert.deepEqual(items.map((item) => item.archetype), ['document_ocr', 'document_field_extraction', 'application_workflow']);
  assert.ok(items.every((item) => item.evidenceTextMatch && item.evidenceSpecific && item.source === 'explicit'));
});

test('all six invoice requirements receive six distinct focused candidates', () => {
  const normalized = normalizeV29Capabilities(fullInvoice, invoiceIdea);
  const audit = auditInvoiceCapabilities(normalized);
  assert.equal(audit.length, 6);
  assert.ok(audit.every((item) => item.status === 'possible-distinct-match-needs-human-review'));
  assert.equal(new Set(audit.flatMap((item) => item.candidateIds)).size, 6);
  assert.ok(audit.every((item) => item.automaticRepairEligible === false));
});

test('OCR cannot satisfy invoice-field extraction and field extraction cannot satisfy OCR', () => {
  const ocrOnly = normalizeV29Capabilities([{ label: 'Extract text', priority: 'must-have', evidence: 'extract text' }], invoiceIdea);
  const auditOcr = auditInvoiceCapabilities(ocrOnly);
  assert.equal(auditOcr.find((item) => item.id === 'text-extraction').status, 'possible-distinct-match-needs-human-review');
  assert.equal(auditOcr.find((item) => item.id === 'invoice-detail-detection').status, 'missing-from-extraction');
  const fieldsOnly = normalizeV29Capabilities([{ label: 'Identify invoice details', priority: 'must-have', evidence: 'detect invoice details' }], invoiceIdea);
  const auditFields = auditInvoiceCapabilities(fieldsOnly);
  assert.equal(auditFields.find((item) => item.id === 'invoice-detail-detection').status, 'possible-distinct-match-needs-human-review');
  assert.equal(auditFields.find((item) => item.id === 'text-extraction').status, 'missing-from-extraction');
});

test('video learning maps captions to speech-to-text and resolutions to transcoding', () => {
  const idea = 'Build a video learning platform where instructors upload lesson videos, students receive automatically generated captions, and videos are available in low, medium, and high resolutions.';
  const items = normalizeV29Capabilities([
    { label: 'Upload lesson videos', priority: 'must-have', evidence: 'instructors upload lesson videos' },
    { label: 'Generate captions from speech', priority: 'must-have', evidence: 'automatically generated captions' },
    { label: 'Provide multiple resolutions', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' }
  ], idea);
  assert.deepEqual(items.map((item) => item.archetype), ['file_upload', 'speech_to_text', 'media_transcode']);
});

test('general reference uses locally inferred focused archetypes only', () => {
  const reference = GENERAL_REFERENCES_V29.find((item) => item.id === 'video-learning');
  const idea = 'Instructors upload lesson videos, students receive automatically generated captions, and videos are available in low, medium, and high resolutions.';
  const items = normalizeV29Capabilities([
    { label: 'Upload lesson videos', priority: 'must-have', evidence: 'upload lesson videos' },
    { label: 'Generate captions', priority: 'must-have', evidence: 'automatically generated captions' },
    { label: 'Provide multiple resolutions', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' }
  ], idea);
  const assessment = assessGeneralReference(items, reference);
  assert.equal(assessment.valid, true);
});

test('capability IDs remain stable kebab-case and duplicates are disambiguated', () => {
  assert.equal(slugifyCapabilityLabel('Categorize expenses'), 'categorize-expenses');
  const items = normalizeV29Capabilities([
    { label: 'Categorize expenses', priority: 'must-have', evidence: 'categorize expenses' },
    { label: 'Categorize expenses', priority: 'must-have', evidence: 'categorize expenses' }
  ], invoiceIdea);
  assert.equal(items[0].id, 'categorize-expenses');
  assert.equal(items[1].id, 'categorize-expenses-2');
});

test('automatic repair is disabled for every normalized capability', () => {
  const items = normalizeV29Capabilities(fullInvoice, invoiceIdea);
  assert.ok(items.every((item) => item.automaticRepairEligible === false));
  assert.equal(summarizeV29Capabilities(items).mustHave, 6);
});

test('unanchored taxonomy-code labels do not leak to the user-facing label', () => {
  const [item] = normalizeV29Capabilities([{ label: 'file_upload', priority: 'should-have', evidence: '' }], 'Build a recipe website.');
  assert.equal(item.label, 'Capability needs clarification');
  assert.equal(item.labelSource, 'model-code-unresolved');
  assert.equal(item.source, 'inferred');
});


test('document lookup is not misclassified as file upload', () => {
  const idea = 'The system provides document lookup for past invoices.';
  const [item] = normalizeV29Capabilities([
    { label: 'Provide document lookup', priority: 'must-have', evidence: 'provides document lookup' }
  ], idea);
  assert.deepEqual(item.evidenceActionFamilies, ['document_search']);
  assert.equal(item.archetype, 'search');
  assert.equal(item.source, 'explicit');
  assert.equal(item.evidenceSpecific, true);
});

test('save-board wording connects label and exact evidence', () => {
  const idea = 'Users can save each board for later.';
  const [item] = normalizeV29Capabilities([
    { label: 'Saving shared whiteboards', priority: 'must-have', evidence: 'save each board for later' }
  ], idea);
  assert.deepEqual(item.evidenceActionFamilies, ['persistent_storage']);
  assert.equal(item.archetype, 'persistent_records');
  assert.equal(item.evidenceSpecific, true);
});

test('whiteboard actions can be represented as separate focused outcomes', () => {
  const idea = 'Multiple users draw together and see each other\'s changes instantly, and save each board for later.';
  const items = normalizeV29Capabilities([
    { label: 'Users draw together on a shared board', priority: 'must-have', evidence: 'multiple users draw together' },
    { label: 'See collaborators changes instantly', priority: 'must-have', evidence: 'see each other\'s changes instantly' },
    { label: 'Save boards for later', priority: 'must-have', evidence: 'save each board for later' }
  ], idea);
  assert.deepEqual(items.map((item) => item.archetype), ['application_workflow', 'realtime', 'persistent_records']);
  assert.ok(items.every((item) => item.evidenceSpecific));
});

test('invoice wording can split accepting files from reading their contents', () => {
  const idea = 'I need an expense management app that accepts scanned bills and receipts, reads their contents, captures key invoice details (vendor, date, amount), groups expenses into categories, lets people find past documents, and shows monthly spending summaries.';
  const items = normalizeV29Capabilities([
    { label: 'Accept scanned bills and receipts', priority: 'must-have', evidence: 'accepts scanned bills and receipts' },
    { label: 'Read the contents of scanned bills', priority: 'must-have', evidence: 'reads their contents' }
  ], idea);
  assert.deepEqual(items.map((item) => item.archetype), ['file_upload', 'document_ocr']);
  assert.ok(items.every((item) => item.evidenceSpecific));
  const audit = auditInvoiceCapabilities(items);
  assert.equal(audit.find((item) => item.id === 'document-upload').status, 'possible-distinct-match-needs-human-review');
  assert.equal(audit.find((item) => item.id === 'text-extraction').status, 'possible-distinct-match-needs-human-review');
});

test('the v2.9 benchmark keeps the same 11 prompts for direct comparison with v2.5', () => {
  assert.equal(PROMPTS_V29.length, 11);
  assert.equal(PROMPTS_V29.filter((item) => item.category === 'general').length, 7);
  assert.equal(PROMPTS_V29.filter((item) => item.category === 'invoice').length, 4);
});


test('v2.9 merges resolution tiers into one video outcome', () => {
  const idea = 'Videos are available in low, medium, and high resolutions.';
  const items = normalizeV29Capabilities([
    { label: 'Videos are available in low resolution', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' },
    { label: 'Videos are available in medium resolution', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' },
    { label: 'Videos are available in high resolution', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' }
  ], idea);
  assert.equal(items.length, 1);
  assert.equal(items[0].archetype, 'media_transcode');
  assert.equal(items[0].evidenceSpecific, true);
  assert.match(items[0].label, /low, medium, and high resolutions/i);
  assert.equal(items[0].labelSource, 'merged-variant-evidence');
});

test('morphological quote matching handles lets versus let without calling it exact', () => {
  const idea = 'The assistant lets users rate each answer.';
  const [item] = normalizeV29Capabilities([
    { label: 'Rate each answer', priority: 'must-have', evidence: 'let users rate each answer' }
  ], idea);
  assert.equal(item.evidenceTextMatch, false);
  assert.equal(item.evidenceMatchMode, 'inflection-normalized');
  assert.equal(item.evidenceSpecific, true);
  assert.equal(item.archetype, 'application_workflow');
  assert.equal(item.priority, 'must-have');
});

test('coordinated matcher chooses the tightest span when an earlier booking token exists', () => {
  const idea = 'Build an appointment booking app where customers choose available time slots, book or reschedule appointments, and receive an email confirmation.';
  const [item] = normalizeV29Capabilities([
    { label: 'Book appointments', priority: 'must-have', evidence: 'book appointments' }
  ], idea);
  assert.equal(evidenceMatchMode(idea, 'book appointments'), 'coordinated-phrase');
  assert.equal(item.evidenceTextMatch, false);
  assert.equal(item.evidenceMatchMode, 'coordinated-phrase');
  assert.equal(item.evidenceSpecific, true);
  assert.equal(item.source, 'explicit');
  assert.equal(item.priority, 'must-have');
  assert.equal(item.archetype, 'application_workflow');
});

test('generative AI qualifier stays attached to the question-answering capability', () => {
  const idea = 'The assistant uses a generative AI model to answer customer questions using uploaded help articles and lets users rate each answer.';
  const [item] = normalizeV29Capabilities([
    { label: 'Answer customer questions using a generative AI model', priority: 'must-have', evidence: 'uses a generative AI model to answer customer questions' }
  ], idea);
  assert.equal(item.archetype, 'generative_ai');
  assert.equal(item.evidenceSpecific, true);
  assert.match(item.label, /generative AI/i);
});

test('passive uploaded source material does not independently classify as a file upload action', () => {
  assert.deepEqual(detectActionFamilies('uploaded help articles'), []);
});

test('focused evidence metrics distinguish exact, inflectional, and coordinated matches', () => {
  const items = normalizeV29Capabilities([
    { label: 'Rate each answer', priority: 'must-have', evidence: 'let users rate each answer' },
    { label: 'Book appointments', priority: 'must-have', evidence: 'book appointments' },
    { label: 'Search recipes by ingredient', priority: 'must-have', evidence: 'search recipes by ingredient' }
  ], 'The assistant lets users rate each answer. Customers can book or reschedule appointments. Visitors search recipes by ingredient.');
  const summary = summarizeV29Capabilities(items);
  assert.equal(summary.focusedExactQuotes, 1);
  assert.equal(summary.focusedNormalizedQuotes, 1);
  assert.equal(summary.focusedCoordinatedQuotes, 1);
});


test('knowledge-support reference retains AI answering and the rating workflow without upload inference', () => {
  const idea = 'Build a customer support assistant that uses a generative AI model to answer questions using uploaded help articles and lets users rate each answer.';
  const items = normalizeV29Capabilities([
    { label: 'Answer questions using a generative AI model', priority: 'must-have', evidence: 'uses a generative AI model to answer questions' },
    { label: 'Rate each answer', priority: 'must-have', evidence: 'let users rate each answer' }
  ], idea);
  const reference = GENERAL_REFERENCES_V29.find((item) => item.id === 'knowledge-support-assistant');
  assert.deepEqual(items.map((item) => item.archetype), ['generative_ai', 'application_workflow']);
  assert.ok(items.every((item) => item.evidenceSpecific));
  assert.equal(assessGeneralReference(items, reference).valid, true);
  assert.deepEqual(detectActionFamilies('uploaded help articles'), []);
});


test('a combined whiteboard quote is split into drawing and realtime atomic evidence', () => {
  const idea = 'Build a shared whiteboard where multiple users draw together and see each other\'s changes instantly, and save each board for later.';
  const items = normalizeV29Capabilities([
    { label: 'Real-time drawing collaboration', priority: 'must-have', evidence: 'Build a shared whiteboard where multiple users draw together and see each other\'s changes instantly' },
    { label: 'Save shared whiteboards', priority: 'must-have', evidence: 'save each board for later' }
  ], idea);
  assert.deepEqual(items.map((item) => item.archetype), ['application_workflow', 'realtime', 'persistent_records']);
  assert.ok(items.every((item) => item.evidenceSpecific && item.source === 'explicit'));
  const reference = GENERAL_REFERENCES_V29.find((item) => item.id === 'collaborative-whiteboard');
  assert.equal(assessGeneralReference(items, reference).valid, true);
});

test('passive uploaded help articles are excluded from the usable capability set and audited', () => {
  const idea = 'Build a customer support assistant that uses a generative AI model to answer questions using uploaded help articles and lets users rate each answer.';
  const batch = normalizeV29CapabilityBatch([
    { label: 'Upload help articles', priority: 'must-have', evidence: 'uploaded help articles' },
    { label: 'Answer questions using uploaded help articles with a generative AI model', priority: 'must-have', evidence: 'uses a generative AI model to answer questions using uploaded help articles' },
    { label: 'Rate each answer', priority: 'must-have', evidence: 'let users rate each answer' }
  ], idea);
  assert.equal(batch.excludedCandidates.length, 1);
  assert.equal(batch.excludedCandidates[0].reason, 'passive_source_material_not_a_requested_user_action');
  assert.deepEqual(batch.capabilities.map((item) => item.archetype), ['generative_ai', 'application_workflow']);
  assert.ok(batch.capabilities.every((item) => item.evidenceSpecific));
  const reference = GENERAL_REFERENCES_V29.find((item) => item.id === 'knowledge-support-assistant');
  assert.equal(assessGeneralReference(batch.capabilities, reference).valid, true);
});


test('general benchmark contains 21 action-level requirements rather than only archetypes', () => {
  assert.equal(GENERAL_EXPECTED_CAPABILITIES_V29.length, 21);
  assert.equal(new Set(GENERAL_EXPECTED_CAPABILITIES_V29.map((item) => item.promptId)).size, 7);
});

test('appointment audit exposes the omitted time-slot selection despite broad archetype coverage', () => {
  const capabilities = normalizeV29Capabilities([
    { label: 'Book appointments', priority: 'must-have', evidence: 'book or reschedule appointments' },
    { label: 'Reschedule appointments', priority: 'must-have', evidence: 'book or reschedule appointments' },
    { label: 'Receive email confirmation', priority: 'must-have', evidence: 'receive an email confirmation' }
  ], PROMPTS_V29.find((item) => item.id === 'appointment-booking').idea);
  const audit = auditGeneralCapabilities(capabilities, 'appointment-booking');
  assert.equal(audit.requirements.length, 4);
  assert.equal(audit.requirements.filter((item) => item.status === 'focused-candidate-needs-human-review').length, 3);
  assert.equal(audit.requirements.find((item) => item.id === 'choose-time-slots').status, 'missing-from-extraction');
  const broad = assessGeneralReference(capabilities, GENERAL_REFERENCES_V29.find((item) => item.id === 'appointment-booking'));
  assert.equal(broad.valid, true);
  assert.match(broad.interpretation, /does not prove every requested action/i);
});

test('whiteboard action audit keeps quote-matched but locally unfocused items visible', () => {
  const capabilities = [
    { id: 'drawing-workflow', label: 'Drawing workflow', archetype: 'application_workflow', priority: 'should-have', source: 'inferred', evidence: 'draw together', evidenceSpecific: false, archetypeNeedsReview: false },
    { id: 'realtime-synchronization', label: 'Realtime synchronization', archetype: 'realtime', priority: 'should-have', source: 'inferred', evidence: "see each other's changes instantly", evidenceSpecific: false, archetypeNeedsReview: false },
    { id: 'save-board-for-later', label: 'Save board for later', archetype: 'persistent_records', priority: 'must-have', source: 'explicit', evidence: 'save each board for later', evidenceSpecific: true, archetypeNeedsReview: false }
  ];
  const audit = auditGeneralCapabilities(capabilities, 'collaborative-whiteboard');
  assert.equal(audit.requirements.length, 3);
  assert.equal(audit.requirements.filter((item) => item.status === 'quote-and-label-match-but-local-validation-needs-review').length, 2);
  assert.equal(audit.requirements.filter((item) => item.status === 'focused-candidate-needs-human-review').length, 1);
  assert.equal(audit.unexpectedCandidates.length, 0);
});

test('knowledge-support audit treats passive uploaded articles as excluded, not a required upload', () => {
  const idea = PROMPTS_V29.find((item) => item.id === 'knowledge-support-assistant').idea;
  const normalized = normalizeV29CapabilityBatch([
    { label: 'Use generative AI model to answer questions', priority: 'must-have', evidence: 'uses a generative AI model to answer questions' },
    { label: 'Upload help articles', priority: 'must-have', evidence: 'uploaded help articles' },
    { label: 'Rate each answer', priority: 'must-have', evidence: 'lets users rate each answer' }
  ], idea);
  const audit = auditGeneralCapabilities(normalized.capabilities, 'knowledge-support-assistant');
  assert.equal(normalized.excludedCandidates.length, 1);
  assert.equal(audit.requirements.length, 2);
  assert.equal(audit.requirements.every((item) => item.status === 'focused-candidate-needs-human-review'), true);
  assert.equal(audit.unexpectedCandidates.length, 0);
});

test('general action audit summary reports missing, unfocused, duplicates and unexpected outputs separately', () => {
  const appointmentIdea = PROMPTS_V29.find((item) => item.id === 'appointment-booking').idea;
  const appointment = normalizeV29Capabilities([
    { label: 'Book appointments', priority: 'must-have', evidence: 'book or reschedule appointments' },
    { label: 'Reschedule appointments', priority: 'must-have', evidence: 'book or reschedule appointments' },
    { label: 'Receive email confirmation', priority: 'must-have', evidence: 'receive an email confirmation' }
  ], appointmentIdea);
  const whiteboard = auditGeneralCapabilities([
    { id: 'drawing-workflow', label: 'Drawing workflow', archetype: 'application_workflow', priority: 'should-have', source: 'inferred', evidence: 'draw together', evidenceSpecific: false, archetypeNeedsReview: false },
    { id: 'realtime-synchronization', label: 'Realtime synchronization', archetype: 'realtime', priority: 'should-have', source: 'inferred', evidence: "see each other's changes instantly", evidenceSpecific: false, archetypeNeedsReview: false },
    { id: 'save-board-for-later', label: 'Save board for later', archetype: 'persistent_records', priority: 'must-have', source: 'explicit', evidence: 'save each board for later', evidenceSpecific: true, archetypeNeedsReview: false }
  ], 'collaborative-whiteboard');
  const summary = summarizeGeneralCapabilityAudits([
    auditGeneralCapabilities(appointment, 'appointment-booking'),
    whiteboard
  ]);
  assert.equal(summary.totalExpectedChecks, 7);
  assert.equal(summary.focusedCandidateMatches, 4);
  assert.equal(summary.quoteMatchedButLocallyUnfocused, 2);
  assert.equal(summary.missingFromExtraction, 1);
  assert.equal(summary.unexpectedCapabilities, 0);
});
