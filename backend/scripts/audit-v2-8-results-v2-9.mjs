#!/usr/bin/env node
/** Re-audit an existing v2.8 report with v2.9 action-level coverage checks. Makes zero Bedrock calls. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizeV29CapabilityBatch,
  summarizeV29Capabilities,
  auditInvoiceCapabilities,
  auditGeneralCapabilities,
  summarizeGeneralCapabilityAudits,
  GENERAL_REFERENCES_V29,
  assessGeneralReference,
  PROMPTS_V29,
  GENERAL_EXPECTED_CAPABILITIES_V29
} from './bedrock-tool-spike-v2-9-core.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '../..');
const inputArg = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const inputPath = path.resolve(inputArg || path.join(PROJECT_ROOT, 'bedrock-tool-spike-v2-8-results.json'));

async function main() {
  if (process.argv.includes('--help')) {
    console.log('Usage: node backend/scripts/audit-v2-8-results-v2-9.mjs [path-to-bedrock-tool-spike-v2-8-results.json]');
    console.log('Re-audits an existing v2.8 result locally. No AWS credentials or Bedrock calls are used.');
    return;
  }
  const source = JSON.parse(await fs.readFile(inputPath, 'utf8'));
  if (!Array.isArray(source.results) || !source.results.length) throw new Error('Input must be a benchmark report with a non-empty results array.');
  if (!String(source.experiment || '').includes('v2.8')) throw new Error(`Expected a v2.8 report; received experiment=${source.experiment || 'unknown'}.`);

  const rows = source.results.map((previous) => {
    const idea = String(previous.idea || '');
    const normalized = normalizeV29CapabilityBatch(previous.rawModelCapabilities || [], idea);
    const capabilities = normalized.capabilities;
    const row = {
      ...previous,
      capabilities,
      excludedCandidates: normalized.excludedCandidates,
      capabilityQuality: summarizeV29Capabilities(capabilities)
    };
    if (row.category === 'invoice') row.invoiceRequirementAudit = auditInvoiceCapabilities(capabilities);
    else {
      const reference = GENERAL_REFERENCES_V29.find((item) => item.id === row.id) || null;
      row.reference = reference;
      row.referenceAssessment = reference ? assessGeneralReference(capabilities, reference) : null;
      row.generalCapabilityAudit = auditGeneralCapabilities(capabilities, row.id);
    }
    return row;
  });

  const general = rows.filter((row) => row.category === 'general');
  const invoices = rows.filter((row) => row.category === 'invoice');
  const generalAudit = summarizeGeneralCapabilityAudits(general.map((row) => row.generalCapabilityAudit || auditGeneralCapabilities([], row.id)));
  const invoiceAudits = invoices.flatMap((row) => row.invoiceRequirementAudit || []);
  const allCapabilities = rows.flatMap((row) => row.capabilities || []);
  const quality = summarizeV29Capabilities(allCapabilities);
  const output = {
    generatedAt: new Date().toISOString(),
    experiment: 'evaluation-v2.9-action-level-audit-of-v2.8-results',
    sourceReport: path.basename(inputPath),
    bedrockRequestsMade: 0,
    productionCodeChanged: false,
    automaticRepairInvoked: false,
    prompts: source.prompts || PROMPTS_V29,
    expectedGeneralCapabilities: GENERAL_EXPECTED_CAPABILITIES_V29,
    expectedInvoiceCapabilities: invoiceAudits.slice(0, 6).map(({ id, label, archetype, family }) => ({ id, label, archetype, family })),
    summary: {
      sourceModelId: source.summary?.modelId || null,
      sourceRegion: source.summary?.region || null,
      promptsAudited: rows.length,
      generalPromptCount: general.length,
      invoicePromptCount: invoices.length,
      totalCapabilities: quality.count,
      evidence: {
        focusedExactQuotes: quality.focusedExactQuotes,
        focusedInflectionNormalizedQuotes: quality.focusedNormalizedQuotes,
        focusedCoordinatedPhraseMatches: quality.focusedCoordinatedQuotes,
        inferredOrUnfocused: quality.inferredOrUnfocused,
        exactQuoteButUnfocused: quality.exactQuoteButUnfocused,
        semanticReviewRequired: quality.count
      },
      generalCapabilityRegression: generalAudit,
      generalReferenceTriage: {
        passed: general.filter((row) => row.referenceAssessment?.valid).length,
        failed: general.filter((row) => row.referenceAssessment && !row.referenceAssessment.valid).length,
        note: 'Broad taxonomy smoke test only; use action-level regression for requirement completeness.'
      },
      invoiceRegression: {
        prompts: invoices.length,
        totalExpectedChecks: invoiceAudits.length,
        possibleDistinctMatches: invoiceAudits.filter((item) => item.status === 'possible-distinct-match-needs-human-review').length,
        mergedOrBroadEvidence: invoiceAudits.filter((item) => item.status === 'merged-or-broad-evidence-needs-review').length,
        missingFromExtraction: invoiceAudits.filter((item) => item.status === 'missing-from-extraction').length,
        automaticRepairEligible: 0,
        note: 'Candidate matches are not semantic passes; all remain subject to human review.'
      },
      excludedPassiveSourceCandidates: rows.reduce((sum, row) => sum + (row.excludedCandidates?.length || 0), 0),
      bedrockRequestsMade: 0,
      productionCodeChanged: false,
      automaticRepairInvoked: false
    },
    results: rows
  };
  const outputPath = path.join(path.dirname(inputPath), 'bedrock-tool-spike-v2-9-audit-results.json');
  await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log('CloudWise v2.9 action-level audit complete.');
  console.log(`Source: ${inputPath}`);
  console.log(`General requirements: ${generalAudit.candidatesFound}/${generalAudit.totalExpectedChecks} candidates; focused=${generalAudit.focusedCandidateMatches}; local-review=${generalAudit.quoteMatchedButLocallyUnfocused}; missing=${generalAudit.missingFromExtraction}; wrong-archetype=${generalAudit.wrongArchetype}; duplicates=${generalAudit.duplicateCandidateCount}; unexpected=${generalAudit.unexpectedCapabilities}`);
  console.log(`Invoice candidates: ${output.summary.invoiceRegression.possibleDistinctMatches}/${output.summary.invoiceRegression.totalExpectedChecks}; missing=${output.summary.invoiceRegression.missingFromExtraction}`);
  console.log('Bedrock requests: 0 | Production changed: no | Automatic repair: disabled');
  console.log(`Output: ${outputPath}`);
}

main().catch((error) => { console.error(error?.stack || error); process.exitCode = 1; });
