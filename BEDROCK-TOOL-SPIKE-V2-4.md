# CloudWise Bedrock Tool Spike v2.4

## Why v2.4
The four-prompt Invoice Manager regression showed that v2.3 could merge OCR and invoice-field detection into a single `document_extraction` item. A single archetype could then appear to represent both requirements even though one of them had not been separately extracted.

## Changes
- Replaces the broad `document_extraction` experimental archetype with `document_ocr` and `document_field_extraction`.
- Requires each evidence quote to be an exact, short, single-outcome phrase with at least one label anchor and archetype-specific support.
- Marks multi-action evidence as inferred/unfocused instead of explicit.
- Adds a requirement-level invoice audit with six distinct checks: upload, OCR, field detection, expense categorization, document search, and monthly summaries.
- A combined OCR + field-detection result cannot satisfy both checks.
- Recognizes active upload phrasing such as "accepts scanned bills" and "submit scanned documents" while not treating past-tense "uploaded help articles" as a user-facing upload interface.
- Recognizes "document lookup" as search intent.
- Uses friendly fallback labels for archetype-code labels even when evidence is empty.
- Consolidates 7 general prompts and 4 invoice prompts into one 11-request runner.
- Consolidates the experiment test surface into one 24-case v2.4 self-test suite.
- Includes exact-name cleanup for obsolete experimental v1-v2.3 test runners and test files.

## Guardrails
- Production CloudWise code is not imported or changed.
- No architecture repair is called.
- `automaticRepairEligible` is hard-coded false for every result.
- Exact quote matching is not claimed to prove semantic correctness.
- Invoice audit results are candidate matches for human review, not automatic pass/fail.

## Validation
Package verification: 24 offline tests passed; both v2.4 JavaScript files passed `node --check`.

Run the included Node test suite with:

```powershell
node .\backend\scripts\bedrock-tool-spike-v2-4.mjs --self-test
```

Run the experiment with:

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-4.mjs
```

The full report is written to `bedrock-tool-spike-v2-4-results.json`.

## Test cleanup
The included `cleanup-old-bedrock-spikes.ps1` removes only named obsolete experimental runners, configs and test suites from v1-v2.3. It preserves production `backend/test` files, original `bedrock-test.json` / `bedrock-tool-test.json`, historical result reports, and the v2.4 test suite. Run it with `-Preview` first, then without switches to apply.
