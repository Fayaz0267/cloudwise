# CloudWise Bedrock Tool Spike v2.6

## Purpose

Experimental benchmark for source-ordered, action-by-action capability extraction. It preserves the v2.5 outcome-first tool contract: Nova returns only a natural-language label, priority, and exact evidence quote. No taxonomy enum is exposed to the model.

## What changed from v2.5

- The system instruction now tells the model to process the complete idea from left to right and extract every distinct explicitly requested action/outcome.
- Separate verbs/actions in coordinated clauses must become separate capabilities (for example, accepting a bill versus reading its contents; drawing together versus seeing instant changes versus saving a board).
- Evidence should be the shortest exact contiguous quote containing only that action and its object.
- The local upload detector no longer treats the verb `provide` as an upload signal.
- Document lookup has explicit search matching, so `provide document lookup` should classify as search rather than file upload.
- The evidence bridge now recognizes equivalent save/board wording such as `Saving shared whiteboards` and `save each board for later`.
- The same seven general and four invoice prompts are retained for direct comparison with v2.5.

## Offline tests

The package includes 27 tests. Run:

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-6.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-6-core.mjs
node .\backend\scripts\bedrock-tool-spike-v2-6.mjs --self-test
```

Expected: 27 passed, 0 failed.

## Bedrock benchmark

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-6.mjs
```

The live run makes 11 sequential Bedrock requests and writes `bedrock-tool-spike-v2-6-results.json` in the project root. Review both the summary and every raw capability/evidence pair. A focused candidate is not a semantic pass.

## Safety boundary

- Additive experimental files only; no production files are modified.
- No production architecture generation or repair module is imported.
- Automatic repair is disabled and every capability remains `automaticRepairEligible: false`.
- v2.5 should be kept as the comparison baseline until v2.6's live output has been reviewed.
