import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOOL_NAME_V25, ARCHETYPES_V25, PRIORITIES_V25, PROMPTS_V25,
  EXPECTED_INVOICE_CAPABILITIES_V25, validateV25ToolPayload, normalizeV25Capabilities,
  detectActionFamilies, auditInvoiceCapabilities, assessGeneralReference,
  GENERAL_REFERENCES_V25, summarizeV25Capabilities, slugifyCapabilityLabel
} from '../scripts/bedrock-tool-spike-v2-5-core.mjs';

const invoiceIdea = 'Build a document management platform where users upload scanned invoices and receipts. The application should extract text, detect invoice details, categorize expenses, allow users to search documents, and generate monthly expense summaries.';
const fullInvoice = [
  { label: 'Upload scanned invoices and receipts', priority: 'must-have', evidence: 'upload scanned invoices and receipts' },
  { label: 'Extract text from scanned documents', priority: 'must-have', evidence: 'extract text' },
  { label: 'Identify structured invoice details', priority: 'must-have', evidence: 'detect invoice details' },
  { label: 'Categorize expenses', priority: 'must-have', evidence: 'categorize expenses' },
  { label: 'Search documents', priority: 'must-have', evidence: 'search documents' },
  { label: 'Generate monthly expense summaries', priority: 'must-have', evidence: 'generate monthly expense summaries' }
];

test('v2.5 uses the existing forced-tool name and exposes no model taxonomy', () => {
  assert.equal(TOOL_NAME_V25, 'report_capabilities');
  assert.equal(ARCHETYPES_V25.includes('document_ocr'), true);
  assert.equal(ARCHETYPES_V25.includes('document_field_extraction'), true);
  assert.ok(PRIORITIES_V25.includes('must-have'));
});

test('consolidated checkpoint contains seven general prompts and four invoice prompts', () => {
  assert.equal(PROMPTS_V25.filter((item) => item.category === 'general').length, 7);
  assert.equal(PROMPTS_V25.filter((item) => item.category === 'invoice').length, 4);
  assert.equal(EXPECTED_INVOICE_CAPABILITIES_V25.length, 6);
});

test('payload accepts outcome fields only', () => {
  const valid = validateV25ToolPayload({ capabilities: [{ label: 'Extract text from documents', priority: 'must-have', evidence: 'extract text' }] });
  assert.equal(valid.valid, true);
  const invalid = validateV25ToolPayload({ capabilities: [{ id: '1', label: 'Extract text', archetype: 'document_ocr', priority: 'must-have', evidence: 'extract text' }] });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((message) => message.includes('unexpected field: id')));
  assert.ok(invalid.errors.some((message) => message.includes('unexpected field: archetype')));
});

test('payload refuses an excessive capability list without truncating it', () => {
  const capabilities = Array.from({ length: 26 }, (_, i) => ({ label: `Feature ${i}`, priority: 'should-have', evidence: '' }));
  const result = validateV25ToolPayload({ capabilities });
  assert.equal(result.valid, false);
  assert.equal(result.capabilities.length, 26);
});

test('focused quote for raw OCR maps to document_ocr', () => {
  const [item] = normalizeV25Capabilities([{ label: 'Extract raw text from documents', priority: 'must-have', evidence: 'extract text' }], invoiceIdea);
  assert.equal(item.archetype, 'document_ocr');
  assert.equal(item.source, 'explicit');
  assert.equal(item.evidenceSpecific, true);
});

test('focused invoice field quote maps separately to document_field_extraction', () => {
  const [item] = normalizeV25Capabilities([{ label: 'Identify invoice fields', priority: 'must-have', evidence: 'detect invoice details' }], invoiceIdea);
  assert.equal(item.archetype, 'document_field_extraction');
  assert.equal(item.source, 'explicit');
  assert.equal(item.evidenceSpecific, true);
});

test('OCR and field detection remain different local archetypes', () => {
  const items = normalizeV25Capabilities([
    { label: 'Extract text', priority: 'must-have', evidence: 'extract text' },
    { label: 'Identify invoice fields', priority: 'must-have', evidence: 'detect invoice details' }
  ], invoiceIdea);
  assert.deepEqual(items.map((item) => item.archetype), ['document_ocr', 'document_field_extraction']);
});

test('combined OCR and field quote is not treated as focused for either outcome', () => {
  const [item] = normalizeV25Capabilities([{ label: 'Extract text and identify invoice details', priority: 'must-have', evidence: 'extract text, detect invoice details' }], invoiceIdea);
  assert.equal(item.evidenceSpecific, false);
  assert.equal(item.source, 'inferred');
  assert.equal(item.automaticRepairEligible, false);
  assert.ok(item.evidenceActionFamilies.includes('document_ocr'));
  assert.ok(item.evidenceActionFamilies.includes('document_fields'));
});

test('expense categorization and monthly reporting are distinct action families', () => {
  assert.deepEqual(detectActionFamilies('categorize expenses'), ['expense_categorization']);
  assert.deepEqual(detectActionFamilies('generate monthly expense summaries'), ['monthly_reporting']);
});

test('search does not get inferred from choosing a time slot', () => {
  assert.deepEqual(detectActionFamilies('customers choose available time slots'), ['appointment_workflow']);
  const [item] = normalizeV25Capabilities([{ label: 'Choose available time slots', priority: 'must-have', evidence: 'customers choose available time slots' }], 'Customers choose available time slots.');
  assert.equal(item.archetype, 'application_workflow');
});

test('recipe publishing is a workflow and ingredient lookup is search', () => {
  const idea = 'Build a recipe website where cooks publish recipes with ingredients and instructions, and visitors search recipes by ingredient.';
  const items = normalizeV25Capabilities([
    { label: 'Publish recipes', priority: 'must-have', evidence: 'cooks publish recipes' },
    { label: 'Search recipes by ingredient', priority: 'must-have', evidence: 'search recipes by ingredient' }
  ], idea);
  assert.deepEqual(items.map((item) => item.archetype), ['application_workflow', 'search']);
  assert.ok(items.every((item) => item.evidenceSpecific));
});

test('no enum checklist can be supplied by the model through the payload', () => {
  const input = { capabilities: ARCHETYPES_V25.filter((name) => name !== 'unclassified').map((name) => ({ label: name, priority: 'should-have', evidence: '' })) };
  const result = validateV25ToolPayload(input);
  assert.equal(result.valid, true);
  const normalized = normalizeV25Capabilities(result.capabilities, 'Build a recipe website where visitors search recipes by ingredient.');
  assert.ok(normalized.every((item) => item.source === 'inferred'));
  assert.ok(normalized.every((item) => !item.evidenceSpecific));
  assert.ok(normalized.filter((item) => item.archetype === 'unclassified').length > 0);
});

test('model-supplied taxonomy code label is replaced from a focused quote', () => {
  const [item] = normalizeV25Capabilities([{ label: 'document_ocr', priority: 'must-have', evidence: 'extract text' }], invoiceIdea);
  assert.equal(item.labelSource, 'evidence-derived');
  assert.equal(item.label, 'Extract text');
  assert.equal(item.labelIsArchetypeCode, true);
});

test('inferred must-have is downgraded to should-have and never repair eligible', () => {
  const [item] = normalizeV25Capabilities([{ label: 'Store uploaded documents', priority: 'must-have', evidence: '' }], invoiceIdea);
  assert.equal(item.source, 'inferred');
  assert.equal(item.priority, 'should-have');
  assert.equal(item.automaticRepairEligible, false);
});

test('exact quote that spans three actions is unfocused', () => {
  const quote = 'The application should extract text, detect invoice details, categorize expenses,';
  const [item] = normalizeV25Capabilities([{ label: 'Extract text from documents', priority: 'must-have', evidence: quote }], invoiceIdea);
  assert.equal(item.evidenceTextMatch, true);
  assert.equal(item.evidenceSpecific, false);
  assert.equal(item.source, 'inferred');
});

test('all six invoice requirements receive six distinct focused candidates', () => {
  const normalized = normalizeV25Capabilities(fullInvoice, invoiceIdea);
  const audit = auditInvoiceCapabilities(normalized);
  assert.equal(audit.length, 6);
  assert.ok(audit.every((item) => item.status === 'possible-distinct-match-needs-human-review'));
  assert.equal(new Set(audit.flatMap((item) => item.candidateIds)).size, 6);
  assert.ok(audit.every((item) => item.automaticRepairEligible === false));
});

test('OCR cannot satisfy invoice-field extraction and field extraction cannot satisfy OCR', () => {
  const ocrOnly = normalizeV25Capabilities([{ label: 'Extract text', priority: 'must-have', evidence: 'extract text' }], invoiceIdea);
  const auditOcr = auditInvoiceCapabilities(ocrOnly);
  assert.equal(auditOcr.find((item) => item.id === 'text-extraction').status, 'possible-distinct-match-needs-human-review');
  assert.equal(auditOcr.find((item) => item.id === 'invoice-detail-detection').status, 'missing-from-extraction');
  const fieldsOnly = normalizeV25Capabilities([{ label: 'Identify invoice details', priority: 'must-have', evidence: 'detect invoice details' }], invoiceIdea);
  const auditFields = auditInvoiceCapabilities(fieldsOnly);
  assert.equal(auditFields.find((item) => item.id === 'invoice-detail-detection').status, 'possible-distinct-match-needs-human-review');
  assert.equal(auditFields.find((item) => item.id === 'text-extraction').status, 'missing-from-extraction');
});

test('video learning maps captions to speech-to-text and resolutions to transcoding', () => {
  const idea = 'Build a video learning platform where instructors upload lesson videos, students receive automatically generated captions, and videos are available in low, medium, and high resolutions.';
  const items = normalizeV25Capabilities([
    { label: 'Upload lesson videos', priority: 'must-have', evidence: 'instructors upload lesson videos' },
    { label: 'Generate captions from speech', priority: 'must-have', evidence: 'automatically generated captions' },
    { label: 'Provide multiple resolutions', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' }
  ], idea);
  assert.deepEqual(items.map((item) => item.archetype), ['file_upload', 'speech_to_text', 'media_transcode']);
});

test('general reference uses locally inferred focused archetypes only', () => {
  const reference = GENERAL_REFERENCES_V25.find((item) => item.id === 'video-learning');
  const idea = 'Instructors upload lesson videos, students receive automatically generated captions, and videos are available in low, medium, and high resolutions.';
  const items = normalizeV25Capabilities([
    { label: 'Upload lesson videos', priority: 'must-have', evidence: 'upload lesson videos' },
    { label: 'Generate captions', priority: 'must-have', evidence: 'automatically generated captions' },
    { label: 'Provide multiple resolutions', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' }
  ], idea);
  const assessment = assessGeneralReference(items, reference);
  assert.equal(assessment.valid, true);
});

test('capability IDs remain stable kebab-case and duplicates are disambiguated', () => {
  assert.equal(slugifyCapabilityLabel('Categorize expenses'), 'categorize-expenses');
  const items = normalizeV25Capabilities([
    { label: 'Categorize expenses', priority: 'must-have', evidence: 'categorize expenses' },
    { label: 'Categorize expenses', priority: 'must-have', evidence: 'categorize expenses' }
  ], invoiceIdea);
  assert.equal(items[0].id, 'categorize-expenses');
  assert.equal(items[1].id, 'categorize-expenses-2');
});

test('automatic repair is disabled for every normalized capability', () => {
  const items = normalizeV25Capabilities(fullInvoice, invoiceIdea);
  assert.ok(items.every((item) => item.automaticRepairEligible === false));
  assert.equal(summarizeV25Capabilities(items).mustHave, 6);
});

test('unanchored taxonomy-code labels do not leak to the user-facing label', () => {
  const [item] = normalizeV25Capabilities([{ label: 'file_upload', priority: 'should-have', evidence: '' }], 'Build a recipe website.');
  assert.equal(item.label, 'Capability needs clarification');
  assert.equal(item.labelSource, 'model-code-unresolved');
  assert.equal(item.source, 'inferred');
});
