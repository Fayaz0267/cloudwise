#!/usr/bin/env node
/** CloudWise Bedrock Tool Spike v2.9: no model-supplied taxonomy. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import {
  TOOL_NAME_V29, PROMPTS_V29, GENERAL_REFERENCES_V29,
  validateV29ToolPayload, normalizeV29CapabilityBatch, auditInvoiceCapabilities,
  assessGeneralReference, summarizeV29Capabilities, auditGeneralCapabilities, summarizeGeneralCapabilityAudits, GENERAL_EXPECTED_CAPABILITIES_V29
} from './bedrock-tool-spike-v2-9-core.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '../..');
const DEFAULT_CONFIG = path.join(PROJECT_ROOT, 'bedrock-tool-test-v2-9.json');
const CONFIG_ARG = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const CONFIG_PATH = path.resolve(CONFIG_ARG || DEFAULT_CONFIG);
const RESULTS_PATH = path.join(PROJECT_ROOT, 'bedrock-tool-spike-v2-9-results.json');

function findToolSpec(config) {
  const match = (config?.toolConfig?.tools || []).find((entry) => entry?.toolSpec?.name === TOOL_NAME_V29);
  if (!match?.toolSpec) throw new Error(`Could not find toolSpec named "${TOOL_NAME_V29}" in ${CONFIG_PATH}`);
  return match.toolSpec;
}
function findGeneralReference(id) { return GENERAL_REFERENCES_V29.find((item) => item.id === id) || null; }

function summarizeResponse(prompt, response, latencyMs) {
  const blocks = response?.output?.message?.content || [];
  const toolUse = blocks.find((block) => block?.toolUse?.name === TOOL_NAME_V29)?.toolUse;
  const validation = validateV29ToolPayload(toolUse?.input);
  if (toolUse && response?.stopReason !== 'tool_use') validation.errors.push(`Expected stopReason=tool_use, received ${response?.stopReason || 'none'}`);
  const rawModelCapabilities = validation.capabilities;
  const normalized = normalizeV29CapabilityBatch(rawModelCapabilities, prompt.idea);
  const capabilities = normalized.capabilities;
  const row = {
    id: prompt.id, category: prompt.category, label: prompt.label || null, idea: prompt.idea,
    stopReason: response?.stopReason || null, toolCalled: Boolean(toolUse), toolName: toolUse?.name || null,
    validStructuredPayload: Boolean(toolUse) && response?.stopReason === 'tool_use' && validation.valid,
    validationErrors: validation.errors, rawModelCapabilities, capabilities,
    excludedCandidates: normalized.excludedCandidates,
    capabilityQuality: summarizeV29Capabilities(capabilities), latencyMs: Math.round(latencyMs),
    usage: response?.usage || null, error: null
  };
  if (prompt.category === 'invoice') row.invoiceRequirementAudit = auditInvoiceCapabilities(capabilities);
  else {
    row.reference = findGeneralReference(prompt.id);
    row.referenceAssessment = row.reference ? assessGeneralReference(capabilities, row.reference) : null;
    row.generalCapabilityAudit = auditGeneralCapabilities(capabilities, prompt.id);
  }
  return row;
}

async function runSelfTests() {
  const { spawnSync } = await import('node:child_process');
  const testFile = path.resolve(SCRIPT_DIR, '../test/bedrock-tool-spike-v2-9.test.mjs');
  const result = spawnSync(process.execPath, ['--test', testFile], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

async function main() {
  if (process.argv.includes('--self-test')) return runSelfTests();
  if (process.argv.includes('--help')) {
    console.log('Usage: node backend/scripts/bedrock-tool-spike-v2-9.mjs [config-path] [--self-test]');
    return;
  }
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  findToolSpec(config);
  if (!config.modelId || !Array.isArray(config.system) || !config.system.length) throw new Error('Config must include modelId and a system instruction.');
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1';
  const { BedrockRuntimeClient, ConverseCommand } = await import('@aws-sdk/client-bedrock-runtime');
  const client = new BedrockRuntimeClient({ region });
  const rows = [];

  console.log('CloudWise Bedrock Tool Spike v2.9 — outcome-first extraction');
  console.log(`Model: ${config.modelId} | Region: ${region} | Temperature: ${config.inferenceConfig?.temperature ?? 'service default'}`);
  console.log('Model schema: label + priority + evidence only; archetype inferred locally');
  console.log(`Prompts: ${PROMPTS_V29.length} total (7 general + 4 invoice) | Sequential | Production unchanged | Repair disabled\n`);

  try {
    for (let index = 0; index < PROMPTS_V29.length; index += 1) {
      const prompt = PROMPTS_V29[index];
      const request = structuredClone(config);
      request.messages = [{ role: 'user', content: [{ text: `App idea: ${prompt.idea}` }] }];
      const started = performance.now();
      let row;
      try {
        const response = await client.send(new ConverseCommand(request));
        row = summarizeResponse(prompt, response, performance.now() - started);
      } catch (error) {
        row = {
          id: prompt.id, category: prompt.category, label: prompt.label || null, idea: prompt.idea,
          stopReason: null, toolCalled: false, toolName: null, validStructuredPayload: false,
          validationErrors: [], rawModelCapabilities: [], capabilities: [], excludedCandidates: [],
          capabilityQuality: summarizeV29Capabilities([]), latencyMs: Math.round(performance.now() - started),
          usage: null, error: `${error?.name || 'Error'}: ${error?.message || String(error)}`
        };
        if (prompt.category === 'invoice') row.invoiceRequirementAudit = auditInvoiceCapabilities([]);
        else {
          row.reference = findGeneralReference(prompt.id);
          row.referenceAssessment = row.reference ? assessGeneralReference([], row.reference) : null;
          row.generalCapabilityAudit = auditGeneralCapabilities([], prompt.id);
        }
      }
      rows.push(row);
      const status = row.validStructuredPayload ? 'VALID' : row.error ? 'ERROR' : 'REVIEW';
      if (prompt.category === 'invoice') {
        const audit = row.invoiceRequirementAudit || [];
        const possible = audit.filter((item) => item.status === 'possible-distinct-match-needs-human-review').length;
        const ambiguous = audit.filter((item) => item.status === 'merged-or-broad-evidence-needs-review').length;
        console.log(`${String(index + 1).padStart(2, '0')}/${PROMPTS_V29.length} ${prompt.id}: ${status}; capabilities=${row.capabilities.length}; focusedCandidates=${possible}/6; ambiguous=${ambiguous}; latency=${row.latencyMs}ms`);
      } else {
        const q = row.capabilityQuality;
        console.log(`${String(index + 1).padStart(2, '0')}/${PROMPTS_V29.length} ${prompt.id}: ${status}; capabilities=${q.count}; focused=${q.explicitFocused}; inferred/unfocused=${q.inferredOrUnfocused}; unclassified=${q.invalidArchetype}; latency=${row.latencyMs}ms`);
      }
    }
  } finally { await client.destroy(); }

  const all = rows.flatMap((row) => row.capabilities || []);
  const quality = summarizeV29Capabilities(all);
  const invoices = rows.filter((row) => row.category === 'invoice');
  const general = rows.filter((row) => row.category === 'general');
  const invoiceAudits = invoices.flatMap((row) => row.invoiceRequirementAudit || []);
  const generalAudits = summarizeGeneralCapabilityAudits(general.map((row) => row.generalCapabilityAudit || []));
  const totalInputTokens = rows.reduce((sum, row) => sum + (row.usage?.inputTokens || 0), 0);
  const totalOutputTokens = rows.reduce((sum, row) => sum + (row.usage?.outputTokens || 0), 0);
  const latencies = rows.map((row) => row.latencyMs).filter(Number.isFinite);
  const summary = {
    modelId: config.modelId, region, temperature: config.inferenceConfig?.temperature ?? null,
    maxTokens: config.inferenceConfig?.maxTokens ?? null, attempted: rows.length,
    generalPromptCount: general.length, invoicePromptCount: invoices.length,
    apiSuccesses: rows.filter((row) => !row.error).length, apiErrors: rows.filter((row) => row.error).length,
    forcedToolCalls: rows.filter((row) => row.toolCalled).length,
    validStructuredPayloads: rows.filter((row) => row.validStructuredPayload).length,
    modelSuppliedArchetype: false, totalCapabilities: quality.count,
    averageCapabilitiesPerPrompt: Number((quality.count / rows.length).toFixed(2)),
    evidence: { focusedExactQuotes: quality.focusedExactQuotes, focusedInflectionNormalizedQuotes: quality.focusedNormalizedQuotes, focusedCoordinatedPhraseMatches: quality.focusedCoordinatedQuotes, inferredOrUnfocused: quality.inferredOrUnfocused, exactQuoteButUnfocused: quality.exactQuoteButUnfocused, semanticReviewRequired: quality.count },
    localTaxonomy: { unclassified: quality.invalidArchetype, taxonomyReviewFlags: quality.reviewFlags, modelCodeLabels: quality.codeLabels },
    priorities: { mustHave: quality.mustHave, shouldHave: quality.shouldHave, niceToHave: quality.niceToHave, invalid: quality.invalidPriority },
    generalCapabilityRegression: generalAudits,
    generalReferenceTriage: { passed: general.filter((row) => row.referenceAssessment?.valid).length, failed: general.filter((row) => row.referenceAssessment && !row.referenceAssessment.valid).length, note: 'Broad archetype smoke test only; it does not prove every requested action was extracted.' },
    invoiceRegression: {
      prompts: invoices.length, totalExpectedChecks: invoiceAudits.length,
      possibleDistinctMatches: invoiceAudits.filter((item) => item.status === 'possible-distinct-match-needs-human-review').length,
      mergedOrBroadEvidence: invoiceAudits.filter((item) => item.status === 'merged-or-broad-evidence-needs-review').length,
      missingFromExtraction: invoiceAudits.filter((item) => item.status === 'missing-from-extraction').length,
      automaticRepairEligible: 0,
      note: 'A focused candidate is not a semantic pass. Review label and evidence manually; no repair is invoked.'
    },
    totalInputTokens, totalOutputTokens,
    averageLatencyMs: latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null,
    perPrompt: rows.map((row) => ({
      id: row.id, category: row.category, toolCalled: row.toolCalled, validStructuredPayload: row.validStructuredPayload,
      capabilityCount: row.capabilities?.length || 0, focusedEvidence: row.capabilityQuality?.explicitFocused || 0,
      inferredOrUnfocused: row.capabilityQuality?.inferredOrUnfocused || 0,
      unclassified: row.capabilityQuality?.invalidArchetype || 0,
      excludedPassiveSourceCandidates: row.excludedCandidates?.length || 0,
      invoicePossibleMatches: row.invoiceRequirementAudit?.filter((item) => item.status === 'possible-distinct-match-needs-human-review').length ?? null,
      invoiceAmbiguous: row.invoiceRequirementAudit?.filter((item) => item.status === 'merged-or-broad-evidence-needs-review').length ?? null,
      invoiceMissing: row.invoiceRequirementAudit?.filter((item) => item.status === 'missing-from-extraction').length ?? null,
      generalFocusedMatches: row.generalCapabilityAudit?.requirements?.filter((item) => item.status === 'focused-candidate-needs-human-review').length ?? null,
      generalUnfocusedMatches: row.generalCapabilityAudit?.requirements?.filter((item) => item.status === 'quote-and-label-match-but-local-validation-needs-review').length ?? null,
      generalMissing: row.generalCapabilityAudit?.requirements?.filter((item) => item.status === 'missing-from-extraction').length ?? null,
      generalUnexpectedCapabilities: row.generalCapabilityAudit?.unexpectedCandidates?.length ?? null,
      latencyMs: row.latencyMs, inputTokens: row.usage?.inputTokens || 0, outputTokens: row.usage?.outputTokens || 0, error: row.error
    })),
    productionCodeChanged: false, automaticRepairInvoked: false, automaticRepairEligible: 0,
    excludedPassiveSourceCandidates: rows.reduce((sum, row) => sum + (row.excludedCandidates?.length || 0), 0)
  };
  const report = {
    generatedAt: new Date().toISOString(), experiment: 'tool-schema-v2.9-atomic-evidence-audit',
    productionCodeChanged: false, automaticRepairInvoked: false, prompts: PROMPTS_V29,
    expectedGeneralCapabilities: GENERAL_EXPECTED_CAPABILITIES_V29,
    expectedInvoiceCapabilities: invoices[0]?.invoiceRequirementAudit?.map(({ id, label, archetype, family }) => ({ id, label, archetype, family })) || [],
    summary, results: rows
  };
  await fs.writeFile(RESULTS_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log('\n--- v2.9 Summary ---');
  console.log(`API successes: ${summary.apiSuccesses}/${summary.attempted}; forced tool calls: ${summary.forcedToolCalls}/${summary.attempted}; valid payloads: ${summary.validStructuredPayloads}/${summary.attempted}`);
  console.log(`Capabilities: ${summary.totalCapabilities}; average=${summary.averageCapabilitiesPerPrompt}; unclassified=${quality.invalidArchetype}`);
  console.log(`Focused evidence: exact=${quality.focusedExactQuotes}; inflection-normalized=${quality.focusedNormalizedQuotes}; coordinated=${quality.focusedCoordinatedQuotes}; inferred/unfocused=${quality.inferredOrUnfocused}; semantic review required=${quality.count}`);
  console.log(`General action-level candidates: ${generalAudits.candidatesFound}/${generalAudits.totalExpectedChecks}; focused=${generalAudits.focusedCandidateMatches}; locally unfocused=${generalAudits.quoteMatchedButLocallyUnfocused}; wrong type=${generalAudits.wrongArchetype}; missing=${generalAudits.missingFromExtraction}`);
  console.log(`Invoice focused candidates: ${summary.invoiceRegression.possibleDistinctMatches}/${summary.invoiceRegression.totalExpectedChecks}; ambiguous=${summary.invoiceRegression.mergedOrBroadEvidence}; missing=${summary.invoiceRegression.missingFromExtraction}`);
  console.log(`Excluded passive-source candidates: ${summary.excludedPassiveSourceCandidates}; automatic repairs invoked: 0; results: ${RESULTS_PATH}`);
}

main().catch((error) => { console.error(error?.stack || error); process.exitCode = 1; });
