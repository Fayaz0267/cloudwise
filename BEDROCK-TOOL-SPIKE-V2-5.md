# CloudWise Bedrock Tool Spike v2.5

## Why v2.5 changes the contract

The v2.4 run showed that the model could still emit the entire archetype enum as a checklist (the recipe-directory prompt returned 14 items). It also produced generic taxonomy-code labels. Tightening the instructions while keeping the enum in the model schema was not sufficient.

v2.5 removes `archetype` from the model's tool input entirely. Nova returns only natural-language capability labels, priority, and a short exact evidence quote. A local deterministic classifier derives the taxonomy from the focused action/evidence phrase. It can return `unclassified`; it does not force every capability into a category.

## What is included

- 7 general app prompts and 4 invoice prompt variations (the same consolidated checkpoint as v2.4).
- The six separate invoice outcomes, including raw OCR and structured invoice-field detection.
- Local classification of common outcomes: uploads, OCR, structured fields, speech-to-text, transcoding, persistence, search, authentication, notifications, GenAI, realtime, payments, event streaming, and application workflows.
- Evidence focus checks; a quote spanning multiple action families is not treated as explicit evidence for one item.
- Inferred must-have items are downgraded to should-have.
- Numeric/model-provided IDs and model-provided archetypes are rejected.
- Oversized output (>25 capabilities) is rejected without truncation.
- Automatic architecture repair remains disabled.

## Offline validation

The self-test includes 22 tests for schema validation, local classification, focused evidence, recipe search/workflow, video captions/transcoding, invoice OCR/field separation, the six invoice regression slots, priority downgrade, stable IDs, and the repair-off invariant.

## How to run

Extract the ZIP into the existing `cloudwise` folder, then run:

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-5.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-5-core.mjs
node .\backend\scripts\bedrock-tool-spike-v2-5.mjs --self-test

$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-5.mjs
```

The live benchmark makes 11 Bedrock requests and writes `bedrock-tool-spike-v2-5-results.json`.

## What success would mean

Success means tool calls and payloads are valid, speculative feature enumeration falls substantially, each invoice requirement is represented by a distinct focused item, and all six invoice checks have candidate matches. These are triage criteria, not proof of semantic correctness. Review the actual labels/evidence before production integration.

**Production code is unchanged. No repair is called.**
