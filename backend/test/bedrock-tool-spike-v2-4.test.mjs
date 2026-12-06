import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARCHETYPES_V24,
  PROMPTS_V24,
  INVOICE_PROMPTS_V24,
  EXPECTED_INVOICE_CAPABILITIES_V24,
  validateV24ToolPayload,
  normalizeV24Capabilities,
  countActionFamilies,
  isFocusedEvidence,
  hasActiveUploadRequest,
  hasExplicitSearchIntent,
  auditInvoiceCapabilities,
  assessGeneralReference,
  GENERAL_REFERENCES_V24
} from '../scripts/bedrock-tool-spike-v2-4-core.mjs';

const idea = 'Users upload scanned invoices, extract text, detect invoice details, categorize expenses, search documents, and generate monthly expense summaries.';

function normalize(items, sourceIdea = idea) {
  return normalizeV24Capabilities(items, sourceIdea);
}

const fullInvoiceCapabilities = () => normalize([
  { label: 'Upload scanned invoices and receipts', archetype: 'file_upload', priority: 'must-have', evidence: 'upload scanned invoices' },
  { label: 'Extract text from scanned documents', archetype: 'document_ocr', priority: 'must-have', evidence: 'extract text' },
  { label: 'Detect invoice details', archetype: 'document_field_extraction', priority: 'must-have', evidence: 'detect invoice details' },
  { label: 'Categorize expenses', archetype: 'application_workflow', priority: 'must-have', evidence: 'categorize expenses' },
  { label: 'Search documents', archetype: 'search', priority: 'must-have', evidence: 'search documents' },
  { label: 'Generate monthly expense summaries', archetype: 'application_workflow', priority: 'must-have', evidence: 'generate monthly expense summaries' }
]);

test('consolidated checkpoint contains seven general prompts and four invoice prompts', () => {
  assert.equal(PROMPTS_V24.length, 11);
  assert.equal(INVOICE_PROMPTS_V24.length, 4);
  assert.equal(PROMPTS_V24.filter((item) => item.category === 'general').length, 7);
});

test('invoice reference keeps six distinct outcomes and splits OCR from field detection', () => {
  assert.equal(EXPECTED_INVOICE_CAPABILITIES_V24.length, 6);
  assert.equal(EXPECTED_INVOICE_CAPABILITIES_V24.find((item) => item.id === 'text-extraction').archetype, 'document_ocr');
  assert.equal(EXPECTED_INVOICE_CAPABILITIES_V24.find((item) => item.id === 'invoice-detail-detection').archetype, 'document_field_extraction');
  assert.notEqual('document_ocr', 'document_field_extraction');
});

test('taxonomy exposes separate OCR and structured field extraction categories', () => {
  assert.ok(ARCHETYPES_V24.includes('document_ocr'));
  assert.ok(ARCHETYPES_V24.includes('document_field_extraction'));
  assert.ok(!ARCHETYPES_V24.includes('document_extraction'));
});

test('payload validator accepts exact v2.4 fields and archetypes', () => {
  const result = validateV24ToolPayload({ capabilities: [
    { label: 'Extract text', archetype: 'document_ocr', priority: 'must-have', evidence: 'extract text' },
    { label: 'Detect invoice details', archetype: 'document_field_extraction', priority: 'must-have', evidence: 'detect invoice details' }
  ] });
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('payload validator rejects legacy document_extraction and model-supplied ids', () => {
  const result = validateV24ToolPayload({ capabilities: [
    { id: '1', label: 'Extract text', archetype: 'document_extraction', priority: 'must-have', evidence: 'extract text' }
  ] });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((message) => message.includes('unexpected field: id')));
  assert.ok(result.errors.some((message) => message.includes('v2.4 enum')));
});

test('active upload includes upload, accept and submit actions', () => {
  assert.equal(hasActiveUploadRequest('Users upload scanned invoices.'), true);
  assert.equal(hasActiveUploadRequest('The app accepts scanned bills and receipts.'), true);
  assert.equal(hasActiveUploadRequest('People submit scanned documents.'), true);
});

test('past-tense uploaded source content does not imply an upload interface', () => {
  assert.equal(hasActiveUploadRequest('The assistant answers questions using uploaded help articles.'), false);
});

test('document lookup and find phrasing count as search intent', () => {
  assert.equal(hasExplicitSearchIntent('Provide document lookup.'), true);
  assert.equal(hasExplicitSearchIntent('Let people find past documents.'), true);
});

test('single-outcome OCR evidence is focused', () => {
  const result = isFocusedEvidence('Extract text from scanned documents', 'document_ocr', 'extract text', idea);
  assert.equal(result.focused, true);
  assert.deepEqual(result.actionFamilies, ['document_ocr']);
});

test('invoice field evidence is independently focused', () => {
  const result = isFocusedEvidence('Detect invoice details', 'document_field_extraction', 'detect invoice details', idea);
  assert.equal(result.focused, true);
  assert.deepEqual(result.actionFamilies, ['document_fields']);
});

test('OCR content wording can support a readable-text capability', () => {
  const result = isFocusedEvidence('Extract text from scanned documents', 'document_ocr', 'reads their contents', 'The app reads their contents.');
  assert.equal(result.focused, true);
});

test('structured field synonyms can support invoice data identification', () => {
  const result = isFocusedEvidence('Identify structured invoice fields', 'document_field_extraction', 'captures vendor, date and amount', 'The app captures vendor, date and amount.');
  assert.equal(result.focused, true);
});

test('evidence spanning OCR and field detection is not treated as focused', () => {
  const result = isFocusedEvidence('Extract text and detect invoice data', 'document_ocr', 'OCR the text and detect invoice details', idea);
  assert.equal(result.focused, false);
  assert.ok(result.actionFamilies.includes('document_ocr'));
  assert.ok(result.actionFamilies.includes('document_fields'));
});

test('normalizer derives explicit source only for focused exact evidence', () => {
  const [good, broad] = normalize([
    { label: 'Extract text', archetype: 'document_ocr', priority: 'must-have', evidence: 'extract text' },
    { label: 'Extract and detect invoice data', archetype: 'document_ocr', priority: 'must-have', evidence: 'extract text, detect invoice details' }
  ]);
  assert.equal(good.source, 'explicit');
  assert.equal(good.evidenceSpecific, true);
  assert.equal(broad.evidenceTextMatch, true);
  assert.equal(broad.source, 'inferred');
  assert.equal(broad.evidenceSpecific, false);
  assert.equal(broad.automaticRepairEligible, false);
});

test('OCR evidence cannot satisfy structured invoice field detection', () => {
  const capabilities = normalize([
    { label: 'Extract text from scanned documents', archetype: 'document_ocr', priority: 'must-have', evidence: 'extract text' }
  ]);
  const audit = auditInvoiceCapabilities(capabilities);
  assert.equal(audit.find((item) => item.id === 'text-extraction').status, 'possible-distinct-match-needs-human-review');
  assert.equal(audit.find((item) => item.id === 'invoice-detail-detection').status, 'missing-from-extraction');
});

test('field detection capability cannot satisfy raw OCR requirement', () => {
  const capabilities = normalize([
    { label: 'Detect invoice details', archetype: 'document_field_extraction', priority: 'must-have', evidence: 'detect invoice details' }
  ]);
  const audit = auditInvoiceCapabilities(capabilities);
  assert.equal(audit.find((item) => item.id === 'invoice-detail-detection').status, 'possible-distinct-match-needs-human-review');
  assert.equal(audit.find((item) => item.id === 'text-extraction').status, 'missing-from-extraction');
});

test('all six invoice capabilities receive distinct possible matches when separately extracted', () => {
  const audit = auditInvoiceCapabilities(fullInvoiceCapabilities());
  assert.equal(audit.length, 6);
  assert.ok(audit.every((item) => item.status === 'possible-distinct-match-needs-human-review'));
  assert.equal(new Set(audit.flatMap((item) => item.candidateIds)).size, 6);
  assert.ok(audit.every((item) => item.automaticRepairEligible === false));
});

test('one combined OCR and field-detection item is flagged as ambiguous rather than satisfying both', () => {
  const capabilities = normalize([
    { label: 'Extract text and detect invoice data', archetype: 'document_ocr', priority: 'must-have', evidence: 'OCR the text and detect invoice details' }
  ]);
  const audit = auditInvoiceCapabilities(capabilities);
  assert.equal(audit.find((item) => item.id === 'text-extraction').status, 'merged-or-broad-capability-needs-review');
  assert.equal(audit.find((item) => item.id === 'invoice-detail-detection').status, 'merged-or-broad-capability-needs-review');
});

test('ordinary monthly summaries remain application workflow, not generative AI', () => {
  const [item] = normalize([
    { label: 'Generate monthly expense summaries', archetype: 'generative_ai', priority: 'must-have', evidence: 'generate monthly expense summaries' }
  ]);
  assert.ok(item.archetypeReviewFlags.includes('generative_ai_without_explicit_ai_request'));
  assert.equal(item.repairCandidateForManualReview, false);
  assert.equal(item.automaticRepairEligible, false);
});

test('active accepts scanned bills is not incorrectly flagged as a missing upload request', () => {
  const [item] = normalize([
    { label: 'Accept scanned bills and receipts', archetype: 'file_upload', priority: 'must-have', evidence: 'accepts scanned bills and receipts' }
  ], 'The expense app accepts scanned bills and receipts.');
  assert.ok(!item.archetypeReviewFlags.includes('file_upload_without_active_upload_request'));
});

test('lookup intent is not incorrectly flagged as missing search intent', () => {
  const [item] = normalize([
    { label: 'Provide document lookup', archetype: 'search', priority: 'must-have', evidence: 'provides document lookup' }
  ], 'The app provides document lookup for users.');
  assert.ok(!item.archetypeReviewFlags.includes('search_without_explicit_search_intent'));
  assert.equal(item.evidenceSpecific, true);
});

test('persistent-record archetype code gets a useful display label', () => {
  const [item] = normalize([
    { label: 'persistent_records', archetype: 'persistent_records', priority: 'should-have', evidence: '' }
  ], 'Build an appointment app.');
  assert.equal(item.label, 'Store records for future access');
  assert.equal(item.labelSource, 'archetype-fallback');
});

test('general reference matching requires focused must-have evidence', () => {
  const reference = GENERAL_REFERENCES_V24.find((item) => item.id === 'video-learning');
  const capabilities = normalize([
    { label: 'Upload lesson videos', archetype: 'file_upload', priority: 'must-have', evidence: 'upload lesson videos' },
    { label: 'Generate captions from speech', archetype: 'speech_to_text', priority: 'must-have', evidence: 'automatically generated captions' },
    { label: 'Transcode videos to multiple resolutions', archetype: 'media_transcode', priority: 'must-have', evidence: 'videos are available in low, medium, and high resolutions' }
  ], 'Instructors upload lesson videos, students receive automatically generated captions, and videos are available in low, medium, and high resolutions.');
  const assessment = assessGeneralReference(capabilities, reference);
  assert.equal(assessment.valid, true);
  assert.deepEqual(assessment.missingArchetypes, []);
});

test('generated ids are stable kebab-case slugs and duplicate labels get unique ids', () => {
  const normalized = normalize([
    { label: 'Categorize expenses', archetype: 'application_workflow', priority: 'must-have', evidence: 'categorize expenses' },
    { label: 'Categorize expenses', archetype: 'application_workflow', priority: 'must-have', evidence: 'categorize expenses' }
  ]);
  assert.equal(normalized[0].id, 'categorize-expenses');
  assert.equal(normalized[1].id, 'categorize-expenses-2');
});
