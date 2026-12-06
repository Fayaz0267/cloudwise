#!/usr/bin/env node
/** CloudWise Bedrock Tool Spike v2.4: consolidated general + invoice regression. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import {
  TOOL_NAME_V24,
  PROMPTS_V24,
  GENERAL_REFERENCES_V24,
  validateV24ToolPayload,
  normalizeV24Capabilities,
  assessGeneralReference,
  auditInvoiceCapabilities,
  summarizeV24Capabilities
} from './bedrock-tool-spike-v2-4-core.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '../..');
const DEFAULT_CONFIG = path.join(PROJECT_ROOT, 'bedrock-tool-test-v2-4.json');
const CONFIG_ARG = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const CONFIG_PATH = path.resolve(CONFIG_ARG || DEFAULT_CONFIG);
const RESULTS_PATH = path.join(PROJECT_ROOT, 'bedrock-tool-spike-v2-4-results.json');

function findToolSpec(config) {
  const match = (config?.toolConfig?.tools || []).find((entry) => entry?.toolSpec?.name === TOOL_NAME_V24);
  if (!match?.toolSpec) throw new Error(`Could not find toolSpec named "${TOOL_NAME_V24}" in ${CONFIG_PATH}`);
  return match.toolSpec;
}

function findGeneralReference(promptId) {
  return GENERAL_REFERENCES_V24.find((item) => item.id === promptId) || null;
}

function summarizeResponse(prompt, response, latencyMs) {
  const blocks = response?.output?.message?.content || [];
  const toolUse = blocks.find((block) => block?.toolUse?.name === TOOL_NAME_V24)?.toolUse;
  const validation = validateV24ToolPayload(toolUse?.input);
  if (toolUse && response?.stopReason !== 'tool_use') validation.errors.push(`Expected stopReason=tool_use, received ${response?.stopReason || 'none'}`);
  const rawModelCapabilities = validation.capabilities;
  const capabilities = normalizeV24Capabilities(rawModelCapabilities, prompt.idea);
  const row = {
    id: prompt.id,
    category: prompt.category,
    label: prompt.label || null,
    idea: prompt.idea,
    stopReason: response?.stopReason || null,
    toolCalled: Boolean(toolUse),
    toolName: toolUse?.name || null,
    validStructuredPayload: Boolean(toolUse) && response?.stopReason === 'tool_use' && validation.valid,
    validationErrors: validation.errors,
    rawModelCapabilities,
    capabilities,
    capabilityQuality: summarizeV24Capabilities(capabilities),
    latencyMs: Math.round(latencyMs),
    usage: response?.usage || null,
    error: null
  };
  if (prompt.category === 'invoice') {
    row.invoiceRequirementAudit = auditInvoiceCapabilities(capabilities);
  } else {
    const reference = findGeneralReference(prompt.id);
    row.reference = reference;
    row.referenceAssessment = reference ? assessGeneralReference(capabilities, reference) : null;
  }
  return row;
}

async function runSelfTests() {
  const { spawnSync } = await import('node:child_process');
  const testFile = path.resolve(SCRIPT_DIR, '../test/bedrock-tool-spike-v2-4.test.mjs');
  const result = spawnSync(process.execPath, ['--test', testFile], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

async function main() {
  if (process.argv.includes('--self-test')) return runSelfTests();
  if (process.argv.includes('--help')) {
    console.log('Usage: node backend/scripts/bedrock-tool-spike-v2-4.mjs [config-path] [--self-test]');
    return;
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  findToolSpec(config);
  if (!config.modelId || !Array.isArray(config.system) || !config.system.length) throw new Error('Config must include modelId and a system instruction.');

  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1';
  const { BedrockRuntimeClient, ConverseCommand } = await import('@aws-sdk/client-bedrock-runtime');
  const client = new BedrockRuntimeClient({ region });
  const rows = [];

  console.log('CloudWise Bedrock Tool Spike v2.4 — consolidated checkpoint');
  console.log(`Model: ${config.modelId} | Region: ${region} | Temperature: ${config.inferenceConfig?.temperature ?? 'service default'}`);
  console.log(`Schema: ${CONFIG_PATH}`);
  console.log(`Prompts: ${PROMPTS_V24.length} total (7 general + 4 invoice) | Sequential requests | Production unchanged | Repair disabled\n`);

  try {
    for (let index = 0; index < PROMPTS_V24.length; index += 1) {
      const prompt = PROMPTS_V24[index];
      const request = structuredClone(config);
      request.messages = [{ role: 'user', content: [{ text: `App idea: ${prompt.idea}` }] }];
      const started = performance.now();
      let row;
      try {
        const response = await client.send(new ConverseCommand(request));
        row = summarizeResponse(prompt, response, performance.now() - started);
      } catch (error) {
        row = {
          id: prompt.id,
          category: prompt.category,
          label: prompt.label || null,
          idea: prompt.idea,
          stopReason: null,
          toolCalled: false,
          toolName: null,
          validStructuredPayload: false,
          validationErrors: [],
          rawModelCapabilities: [],
          capabilities: [],
          capabilityQuality: summarizeV24Capabilities([]),
          latencyMs: Math.round(performance.now() - started),
          usage: null,
          error: `${error?.name || 'Error'}: ${error?.message || String(error)}`
        };
        if (prompt.category === 'invoice') row.invoiceRequirementAudit = auditInvoiceCapabilities([]);
      }
      rows.push(row);
      const status = row.validStructuredPayload ? 'VALID' : row.error ? 'ERROR' : 'REVIEW';
      if (prompt.category === 'invoice') {
        const audit = row.invoiceRequirementAudit || [];
        const possible = audit.filter((item) => item.status === 'possible-distinct-match-needs-human-review').length;
        const ambiguous = audit.filter((item) => item.status === 'merged-or-broad-capability-needs-review').length;
        console.log(`${String(index + 1).padStart(2, '0')}/${PROMPTS_V24.length} ${prompt.id}: ${status}; capabilities=${row.capabilities.length}; invoiceCandidates=${possible}/6; ambiguous=${ambiguous}; latency=${row.latencyMs}ms`);
      } else {
        const quality = row.capabilityQuality;
        console.log(`${String(index + 1).padStart(2, '0')}/${PROMPTS_V24.length} ${prompt.id}: ${status}; capabilities=${quality.count}; unfocusedEvidence=${quality.inferredOrUnfocused}; taxonomyWarnings=${quality.archetypeWarnings}; latency=${row.latencyMs}ms`);
      }
    }
  } finally {
    await client.destroy();
  }

  const allCapabilities = rows.flatMap((row) => row.capabilities || []);
  const quality = summarizeV24Capabilities(allCapabilities);
  const invoiceRows = rows.filter((row) => row.category === 'invoice');
  const generalRows = rows.filter((row) => row.category === 'general');
  const invoiceAuditRows = invoiceRows.flatMap((row) => row.invoiceRequirementAudit || []);
  const totalInputTokens = rows.reduce((sum, row) => sum + (row.usage?.inputTokens || 0), 0);
  const totalOutputTokens = rows.reduce((sum, row) => sum + (row.usage?.outputTokens || 0), 0);
  const latencies = rows.map((row) => row.latencyMs).filter(Number.isFinite);
  const summary = {
    modelId: config.modelId,
    region,
    temperature: config.inferenceConfig?.temperature ?? null,
    maxTokens: config.inferenceConfig?.maxTokens ?? null,
    attempted: rows.length,
    generalPromptCount: generalRows.length,
    invoicePromptCount: invoiceRows.length,
    apiSuccesses: rows.filter((row) => !row.error).length,
    apiErrors: rows.filter((row) => row.error).length,
    forcedToolCalls: rows.filter((row) => row.toolCalled).length,
    validStructuredPayloads: rows.filter((row) => row.validStructuredPayload).length,
    totalCapabilities: quality.count,
    averageCapabilitiesPerPrompt: Number((quality.count / rows.length).toFixed(2)),
    evidence: {
      explicitWithFocusedQuote: quality.explicitSpecificEvidence,
      inferredOrUnfocused: quality.inferredOrUnfocused,
      exactQuoteButUnfocused: quality.exactQuoteButUnfocused,
      semanticReviewStillRequired: quality.count
    },
    taxonomy: {
      warnings: quality.archetypeWarnings,
      combinedLabels: quality.combinedLabels,
      codeLabelsRemaining: quality.codeLabels
    },
    priorities: {
      mustHave: quality.mustHave,
      shouldHave: quality.shouldHave,
      niceToHave: quality.niceToHave,
      invalid: quality.invalidPriority
    },
    generalReferenceTriage: {
      passed: generalRows.filter((row) => row.referenceAssessment?.valid).length,
      failed: generalRows.filter((row) => row.referenceAssessment && !row.referenceAssessment.valid).length,
      note: 'Archetype coverage is a triage check only; labels and evidence still require human review.'
    },
    invoiceRegression: {
      prompts: invoiceRows.length,
      totalExpectedChecks: invoiceAuditRows.length,
      possibleDistinctMatches: invoiceAuditRows.filter((item) => item.status === 'possible-distinct-match-needs-human-review').length,
      mergedOrBroadEvidence: invoiceAuditRows.filter((item) => item.status === 'merged-or-broad-capability-needs-review').length,
      missingFromExtraction: invoiceAuditRows.filter((item) => item.status === 'missing-from-extraction').length,
      automaticRepairEligible: 0,
      note: 'A possible match is not a pass. Review each capability label and its short evidence phrase against the six requirements; the audit deliberately never authorizes repair.'
    },
    totalInputTokens,
    totalOutputTokens,
    averageLatencyMs: latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null,
    perPrompt: rows.map((row) => ({
      id: row.id,
      category: row.category,
      toolCalled: row.toolCalled,
      validStructuredPayload: row.validStructuredPayload,
      capabilityCount: row.capabilities?.length || 0,
      focusedEvidence: row.capabilityQuality?.explicitSpecificEvidence || 0,
      inferredOrUnfocused: row.capabilityQuality?.inferredOrUnfocused || 0,
      taxonomyWarnings: row.capabilityQuality?.archetypeWarnings || 0,
      invoicePossibleMatches: row.invoiceRequirementAudit?.filter((item) => item.status === 'possible-distinct-match-needs-human-review').length ?? null,
      invoiceAmbiguous: row.invoiceRequirementAudit?.filter((item) => item.status === 'merged-or-broad-capability-needs-review').length ?? null,
      invoiceMissing: row.invoiceRequirementAudit?.filter((item) => item.status === 'missing-from-extraction').length ?? null,
      latencyMs: row.latencyMs,
      inputTokens: row.usage?.inputTokens || 0,
      outputTokens: row.usage?.outputTokens || 0,
      error: row.error
    })),
    productionCodeChanged: false,
    automaticRepairInvoked: false,
    automaticRepairEligible: 0
  };

  const report = {
    generatedAt: new Date().toISOString(),
    experiment: 'tool-schema-v2.4-consolidated-checkpoint',
    productionCodeChanged: false,
    automaticRepairInvoked: false,
    prompts: PROMPTS_V24,
    expectedInvoiceCapabilities: invoiceRows[0]?.invoiceRequirementAudit?.map(({ id, label, archetype, guidance }) => ({ id, label, archetype, guidance })) || [],
    summary,
    results: rows
  };
  await fs.writeFile(RESULTS_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log('\n--- v2.4 Consolidated Summary ---');
  console.log(`API successes: ${summary.apiSuccesses}/${summary.attempted}`);
  console.log(`Forced tool calls: ${summary.forcedToolCalls}/${summary.attempted}`);
  console.log(`Valid structured payloads: ${summary.validStructuredPayloads}/${summary.attempted}`);
  console.log(`Capabilities: ${summary.totalCapabilities}; average=${summary.averageCapabilitiesPerPrompt}`);
  console.log(`Focused evidence: ${quality.explicitSpecificEvidence}; inferred/unfocused: ${quality.inferredOrUnfocused}; semantic review still required: ${quality.count}`);
  console.log(`Invoice outcome checks with possible distinct candidates: ${summary.invoiceRegression.possibleDistinctMatches}/${summary.invoiceRegression.totalExpectedChecks}`);
  console.log(`Invoice merged/broad: ${summary.invoiceRegression.mergedOrBroadEvidence}; missing: ${summary.invoiceRegression.missingFromExtraction}`);
  console.log(`Tokens: ${totalInputTokens} input; ${totalOutputTokens} output; average latency=${summary.averageLatencyMs}ms`);
  console.log('Automatic repair: DISABLED');
  console.log(`\nFull report: ${RESULTS_PATH}`);

  if (summary.apiErrors > 0 || summary.validStructuredPayloads !== summary.attempted) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`\nTool Spike v2.4 failed: ${error.message}`);
  process.exitCode = 1;
});
