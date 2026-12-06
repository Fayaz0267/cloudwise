# CloudWise Bedrock Tool Spike v2.1

This is a separate experiment layered beside v1 and v2. It does not modify production requirement extraction, architecture generation, pricing, or repair.

## What's new in v2.1

- Adds explicit archetype boundaries for `application_workflow`, `persistent_records`, `search`, and `file_upload`.
- Clarifies that create/update/assign/publish actions are user workflows, not automatically persistent-record requirements.
- Clarifies that searching/filtering by criteria uses `search`.
- Does not infer an in-app upload feature solely because the idea references already-uploaded documents.
- Does not infer authentication just because an app has multiple users.
- Requires the shortest exact quote when a capability is explicitly requested, including phrases such as "automatically generated captions".
- Revises the manual reference set: appointment booking/rescheduling may be grouped as one workflow; uploaded help articles do not automatically imply an in-app upload UI.
- The runner compares v2.1 against v2 results when `bedrock-tool-spike-v2-results.json` exists, including input and output token deltas. Core archetype scoring counts only explicit must-have capabilities so inferred support cannot mask a missing core requirement.

## Additive files

The package contains only five new files; it does not overwrite the original v1 or v2 experiment files.

- `bedrock-tool-test-v2-1.json`
- `backend/scripts/bedrock-tool-spike-v2-1.mjs`
- `backend/scripts/bedrock-tool-spike-v2-1-core.mjs`
- `backend/test/bedrock-tool-spike-v2-1.test.mjs`

## Run offline tests

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-1.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-1-core.mjs
node .\backend\scripts\bedrock-tool-spike-v2-1.mjs --self-test
```

## Run all eight prompts

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-1.mjs
```

This makes eight sequential Bedrock Converse calls and writes `bedrock-tool-spike-v2-1-results.json`.

The original v1 and v2 config, reports, runners, and production modules remain untouched.

## How to interpret

- `validStructuredPayloadRate` measures forced tool-call shape and local schema validation, not semantic correctness.
- `evidenceVerified` means exact normalized substring only; it does not prove the quote logically supports the label.
- `repairEligiblePreview` is a diagnostic only and does not invoke production repair or prove a recipe exists.
- The manual reference set has 18 expected core slots across the eight ideas. Core slot scoring counts explicit must-have items only, so inferred supporting items cannot mask a missing category. It is still not a semantic judge; inspect the labels and priorities.
