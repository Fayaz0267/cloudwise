# CloudWise Bedrock Tool Spike v2.2

Additive experiment only. It does not import or modify CloudWise production extraction, architecture generation, pricing, or repair modules.

## Why v2.2 exists

The v2.1 run had 8/8 forced tool calls and 8/8 locally valid payloads, but its detailed records exposed four risks:

- A text substring match was labelled `explicit-verified` even when the quote did not semantically support the capability (for example, `reorder threshold` did not support `Set reorder thresholds`).
- `generate monthly expense summaries` was misclassified as `generative_ai`; ordinary report/summary generation is an application workflow unless AI/LLM behavior is explicitly requested.
- An explicitly requested low-stock email was classified `should-have`, although directly requested outcomes should default to `must-have`.
- Labels such as `file_upload` were copied from the taxonomy instead of describing the user outcome.

## v2.2 changes

- Evidence is reported as `evidenceTextMatch`, not semantic verification. A matched quote is explicitly marked `quote-found-needs-semantic-review`.
- The experiment no longer derives a trusted `source: explicit` value from substring matching.
- Every capability requires semantic evidence review. Automatic repair eligibility is always false in this experiment.
- A must-have item with a text-matched quote is only a `repairCandidateForManualReview`, never an authorization to modify architecture.
- Directly requested notifications default to must-have; should-have is for implied supporting functionality; nice-to-have requires explicit optional wording.
- `generative_ai` is reserved for explicit AI/LLM/model behavior. Ordinary summaries, reports, calculations, and aggregation use `application_workflow`.
- `file_upload` means the app accepts uploads, not merely that the app consumes previously uploaded content.
- Actor/context-only and generic-interface labels are discouraged; labels should be human-readable outcomes.
- Archetype scoring is set-based. Repeating multiple tasks in one archetype does not inflate the reference score.
- Duplicate labels are measured within each prompt, not across different app ideas.
- Technical taxonomy labels used as capability labels are counted as a quality warning.

## Measurement caveats

- `evidenceTextMatch` means only that the normalized evidence string occurs in the idea. It does not prove that the quote supports the label.
- `matchedCoreArchetypes` is a rough, set-based triage signal, not semantic precision/recall.
- The script does not invoke or change production repair. `automaticRepairEligible` is always false.
- Keep the same eight prompts for comparison with v2.1. Review each result manually before considering production integration.

## Install into the existing CloudWise folder

Extract this ZIP into the existing `cloudwise` folder, allowing folder merge. All files are new v2.2 files.

## Offline checks

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-2.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-2-core.mjs
node .\backend\scripts\bedrock-tool-spike-v2-2.mjs --self-test
```

## Run the eight Bedrock prompts

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-2.mjs
```

The run makes eight sequential Bedrock Converse requests and writes `bedrock-tool-spike-v2-2-results.json`.

## Files added

- `bedrock-tool-test-v2-2.json`
- `backend/scripts/bedrock-tool-spike-v2-2.mjs`
- `backend/scripts/bedrock-tool-spike-v2-2-core.mjs`
- `backend/test/bedrock-tool-spike-v2-2.test.mjs`
- `BEDROCK-TOOL-SPIKE-V2-2.md`

No v1, v2, v2.1, or production file is overwritten.
