import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFeatureCoverage } from '../src/feature-coverage.mjs';

// Rephrasings that used to slip past keyword checks (v1.1.5: 0 checks run, 0 capabilities assessed).
// From v1.1.6 the capability ledger assesses EVERY extracted capability, so the denominator is true
// even when no legacy keyword rule matches. The graph is deliberately empty here: nothing may pass.
const rephrasingFixtures = [
  {
    name: 'receipt-photo extraction phrasing',
    idea: 'Users photograph receipts and the app reads the totals.',
    requirements: [{ id: 'receipt-reading', label: 'Read receipt totals', description: 'Read totals from photographed receipts.', priority: 'must-have', source: 'inferred', evidence: '' }]
  },
  {
    name: 'expense categorization and monthly-summary phrasing',
    idea: 'Expense tracker that categorizes spending and shows monthly summaries.',
    requirements: [
      { id: 'categorize-spending', label: 'Categorize spending', description: 'Automatically categorize each expense.', priority: 'must-have', source: 'inferred', evidence: '' },
      { id: 'monthly-summaries', label: 'Monthly summaries', description: 'Show monthly expense summaries.', priority: 'must-have', source: 'inferred', evidence: '' }
    ]
  },
  {
    name: 'invoice detection, categorization and search phrasing',
    idea: 'A receipt manager that detects invoice details, categorizes expenses, searches documents, and generates monthly expense summaries.',
    requirements: [
      { id: 'invoice-detection', label: 'Detect invoice details', description: 'Detect merchant, date and totals in invoices.', priority: 'must-have', source: 'inferred', evidence: '' },
      { id: 'expense-categorization', label: 'Categorize expenses', description: 'Categorize expenses.', priority: 'must-have', source: 'inferred', evidence: '' },
      { id: 'document-search', label: 'Search documents', description: 'Search uploaded documents.', priority: 'should-have', source: 'inferred', evidence: '' },
      { id: 'monthly-summaries', label: 'Generate monthly summaries', description: 'Generate monthly expense summaries.', priority: 'must-have', source: 'inferred', evidence: '' }
    ]
  }
];

const STATUSES = new Set(['covered', 'partial', 'missing', 'manual', 'unsupported']);
const run = fixture => analyzeFeatureCoverage(fixture.idea, { nodes: [], edges: [] }, { capabilities: fixture.requirements });

for (const fixture of rephrasingFixtures) {
  test(`every extracted capability is assessed, not just keyword matches: ${fixture.name}`, () => {
    const result = run(fixture);
    const n = fixture.requirements.length;
    assert.equal(result.capabilitiesExtracted, n);
    assert.equal(result.capabilitiesAssessed, n, 'the ledger must assess every extracted capability');
    assert.equal(result.unassessedCapabilityCount, 0);
    assert.equal(typeof result.coverageChecksRun, 'number', 'legacy keyword check count stays reported separately');
    assert.equal(result.status, 'review', 'an empty architecture must never pass');
  });

  test(`Milestone 1: ledger lists every requirement with a valid, non-passing status: ${fixture.name}`, () => {
    const { capabilityLedger } = run(fixture);
    for (const requirement of fixture.requirements) {
      const row = capabilityLedger.items.find(item => item.capabilityId === requirement.id);
      assert.ok(row, `${requirement.id} is missing from the ledger`);
      assert.ok(STATUSES.has(row.status), `${requirement.id} has invalid status ${row.status}`);
      assert.notEqual(row.status, 'covered', `${requirement.id} cannot be covered by an empty graph`);
      assert.ok(row.message && row.message.length > 0);
    }
    assert.equal(capabilityLedger.total, capabilityLedger.items.length);
    assert.ok(capabilityLedger.total >= fixture.requirements.length);
  });
}

test('no requirements object means nothing is claimed as assessed', () => {
  const result = analyzeFeatureCoverage('Users photograph receipts.', { nodes: [], edges: [] }, null);
  assert.equal(result.capabilitiesExtracted, 0);
  assert.equal(result.capabilitiesAssessed, 0);
  assert.equal(result.capabilityLedger, null);
});

test('a capability list with a fully wired architecture can pass; one open item cannot', () => {
  const requirements = { capabilities: [{ id: 'auth', label: 'User sign-in', description: 'Users sign in', priority: 'must-have', source: 'explicit', evidence: 'sign in' }] };
  const wired = { nodes: [{ id: 'api', service: 'apigateway' }, { id: 'fn', service: 'lambda' }, { id: 'auth', service: 'cognito' }], edges: [{ source: 'api', target: 'fn' }, { source: 'auth', target: 'api' }] };
  assert.equal(analyzeFeatureCoverage('Users sign in', wired, requirements).status, 'passed');
  assert.equal(analyzeFeatureCoverage('Users sign in', { nodes: wired.nodes, edges: [] }, requirements).status, 'review');
});
