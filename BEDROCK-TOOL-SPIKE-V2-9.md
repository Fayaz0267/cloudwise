# CloudWise Bedrock Tool Spike v2.9 — Action-Level Evaluation

## Purpose

v2.9 fixes a weakness in the benchmark evaluator, not in the model prompt or production extractor. It keeps the same v2.8 extraction prompt/schema and adds a manually curated action-level reference ledger for the seven general scenarios.

The v2.8 general reference check only asked whether broad archetypes were present. That can report a pass even when a specific requested feature is missing. Example: appointment booking had `application_workflow` and `notification`, so its broad archetype check passed even though the model omitted **choosing available time slots**.

## What changed

- Adds 21 action-level expected requirements across the 7 general prompts.
- Compares output labels against curated labels/aliases and compares evidence quotes against source anchors.
- Separates focused candidates from quote-and-label matches that remain locally unfocused.
- Reports missing outcomes, wrong archetypes, duplicates and unexpected capabilities separately.
- Keeps the previous broad archetype check only as a smoke test; it is not a feature-completeness score.
- Keeps the existing 24 invoice checks.
- Does not change the system prompt, Bedrock tool schema, extraction normalizer, production code, or automatic repair behavior.

## Important replay-first workflow — zero Bedrock calls

You already ran v2.8. Do not spend tokens rerunning the same 11 requests just to change the evaluator.

Extract this ZIP into:

`C:\Users\Sunni\OneDrive\Documents\cloudwise`

Then from that CloudWise folder run:

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-9-core.mjs
node --check .\backend\scripts\audit-v2-8-results-v2-9.mjs
node .\backend\scripts\bedrock-tool-spike-v2-9.mjs --self-test
```

Expected offline tests: **41 passed, 0 failed**.

Now re-audit the existing v2.8 result file locally:

```powershell
node .\backend\scripts\audit-v2-8-results-v2-9.mjs .\bedrock-tool-spike-v2-8-results.json
```

This command makes **zero Bedrock requests** and writes:

`bedrock-tool-spike-v2-9-audit-results.json`

It requires the existing v2.8 result JSON to be present in the CloudWise project root. It does not overwrite the v2.8 results.

## Optional fresh v2.9 run

Only run this if you intentionally want a new model sample. It repeats 11 Bedrock requests using the same prompt and tool schema as v2.8; the prompt content was deliberately not changed.

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-9.mjs
```

It writes `bedrock-tool-spike-v2-9-results.json`.

## Interpretation of the v2.8 report you shared

The action-level evaluator is intended to reveal these details:

- General requirements: 21 total.
- 20 have a label + source-evidence candidate.
- 18 are locally focused candidates; these still require human semantic review.
- 2 whiteboard candidates have matching source phrases and labels but fail the local focus/anchor check.
- 1 requirement is missing: choosing available time slots in the appointment-booking idea.
- Invoice requirements: 24/24 possible candidates, still requiring human semantic review.
- Passive “uploaded help articles” is correctly excluded as a requested upload capability.

These are candidate coverage results, not a claim that the model has semantically passed all checks. The human-review requirement stays on every capability. Automatic repair remains disabled.

## Files in this ZIP

- `backend/scripts/bedrock-tool-spike-v2-9-core.mjs`
- `backend/scripts/bedrock-tool-spike-v2-9.mjs` (optional fresh 11-call run)
- `backend/scripts/audit-v2-8-results-v2-9.mjs` (local re-audit; zero Bedrock calls)
- `backend/test/bedrock-tool-spike-v2-9.test.mjs`
- `bedrock-tool-test-v2-9.json` (same model instructions/schema as v2.8)
- `README.txt`

All are additive new v2.9 files. No existing production or v2.8 files are overwritten.
