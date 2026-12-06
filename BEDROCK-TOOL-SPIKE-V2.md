# CloudWise Bedrock Tool Spike v2

This is an isolated benchmark experiment. It does **not** alter production requirement extraction, architecture generation, pricing, or repair.

## Files

- `bedrock-tool-test-v2.json` — new forced-tool schema and extraction instructions.
- `backend/scripts/bedrock-tool-spike-v2.mjs` — runs the same eight app ideas used by the v1 baseline.
- `backend/scripts/bedrock-tool-spike-v2-core.mjs` — offline validation, evidence verification, local ID generation, and reference comparison helpers.
- `backend/test/bedrock-tool-spike-v2.test.mjs` — seven offline regression tests.

The existing `bedrock-tool-test.json`, `bedrock-tool-spike.mjs`, and `bedrock-tool-spike-results.json` are not modified.

## Changes being tested

1. The model returns `label`, `archetype`, `priority`, and `evidence` only.
2. The model no longer supplies `id` or `source`.
3. CloudWise derives `source` locally: exact evidence quote = `explicit`; empty or unverifiable evidence = `inferred`.
4. IDs are generated locally from labels and duplicate slugs receive stable numeric suffixes.
5. `other` and `application_logic` are removed from the enum. `application_workflow` is the deliberate category for user-facing operations/business rules that do not fit a more specific archetype.
6. `priority` is one of `must-have`, `should-have`, or `nice-to-have`.
7. The tool description explicitly says the archetypes are choices, not a checklist, and tells the model not to brainstorm.
8. A benchmark-only repair eligibility preview requires both `must-have` priority and locally verified explicit evidence. It does not call production repair.

## Run offline tests

From the CloudWise project root in PowerShell:

```powershell
node .\backend\scripts\bedrock-tool-spike-v2.mjs --self-test
```

Check both experimental JavaScript files and run the complete project suite:

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-core.mjs
npm test
```

## Run the eight-prompt Bedrock benchmark

Make sure the AWS CLI profile is authenticated. The script uses the normal AWS SDK credential chain and the existing Bedrock runtime dependency in `backend/package.json`.

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
node .\backend\scripts\bedrock-tool-spike-v2.mjs
```

This performs eight sequential Bedrock Converse calls. It writes:

`bedrock-tool-spike-v2-results.json`

If `bedrock-tool-spike-results.json` exists from the v1 baseline, the report includes a basic comparison of total capability count, output tokens, and average latency.

## Reading the report

- `rawModelCapabilities` preserves exactly what the tool returned.
- `capabilities` contains locally generated IDs and locally derived source/evidence status.
- `unverifiable-quote` means the model supplied non-empty evidence that is not an exact normalized substring of the original idea. It is treated as inferred, not explicit.
- `inferred-no-quote` means the model left evidence empty; this is allowed for supporting inferred requirements.
- `repairEligiblePreview` is only a preliminary safety diagnostic. It requires a `must-have` item and a textually verifiable quote. It does not execute repair, prove the quote supports the label, or prove a matching recipe exists.
- `manualReference` compares archetype counts against the included reference list. It is only a triage signal; read the capability labels and descriptions to judge meaning. It is not a semantic precision/recall score.

Do not integrate the v2 schema into production based on one run. Review all eight records and compare them with the v1 report first.
