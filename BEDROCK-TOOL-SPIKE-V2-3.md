# CloudWise Bedrock Tool Spike v2.3

## Scope

This is a benchmark-only experiment. It does not modify or import CloudWise production requirement extraction, architecture generation, pricing, or repair modules.

## Changes from v2.2

- Adds a deterministic taxonomy warning when `generative_ai` is selected but the idea contains no explicit AI/LLM/model request. This does not silently rewrite the model's archetype; it flags the item and excludes it from reference coverage.
- Adds a deterministic warning when `file_upload` is selected but the idea/evidence does not contain an active upload action. Content merely described as already uploaded is not treated as proof of an in-app upload interface.
- Adds a narrow warning when `search` is selected but the idea does not request search, find, filter, lookup, or browse behavior; availability selection alone is not automatically treated as user-facing search.
- Replaces labels that are identical to enum codes with a display label derived from the exact evidence phrase. The original model label remains in `modelLabel` for audit.
- Adds a reference-assessment integrity audit that recomputes matches from the normalized capability rows and detects report contradictions.
- Keeps exact quote matching as a text check only; semantic support still requires human review.
- Keeps automatic repair eligibility permanently false in this benchmark.
- Removes repeated per-prompt instructions from user messages to reduce duplication; taxonomy and evidence rules remain in the system/tool instructions.

## Known limits

- Local taxonomy checks are narrow guardrails, not a general semantic classifier.
- Quote text appearing in the idea does not prove that it supports the capability label.
- The archetype reference score is only a triage signal. Manually review labels, evidence, and priorities before production use.
- No Bedrock structured-output enforcement is claimed; this uses forced tool calling and local validation.

## Install

Extract this ZIP into the existing `cloudwise` project root. It adds only:

- `bedrock-tool-test-v2-3.json`
- `backend/scripts/bedrock-tool-spike-v2-3.mjs`
- `backend/scripts/bedrock-tool-spike-v2-3-core.mjs`
- `backend/test/bedrock-tool-spike-v2-3.test.mjs`
- `BEDROCK-TOOL-SPIKE-V2-3.md`

No production files are overwritten.

## Run offline tests

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-3.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-3-core.mjs
node .\backend\scripts\bedrock-tool-spike-v2-3.mjs --self-test
```

## Run the eight-prompt Bedrock test

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-3.mjs
```

The report is written to `bedrock-tool-spike-v2-3-results.json`.

If a prior `bedrock-tool-spike-v2-2-results.json` exists in the project root, the report's comparison section uses it as the baseline.
