# CloudWise Bedrock Tool Spike v2.7

## Goal

Continue the outcome-first experiment after reviewing the v2.6 Bedrock run. v2.6 improved the invoice regression to 24/24 possible distinct candidates, but the model split one video-resolution requirement into three labels and failed the knowledge-support general reference because the generative-AI qualifier was omitted from the answer capability.

## v2.6 checkpoint

- API calls, forced tool calls, and structured payloads: 11/11 each.
- Invoice regression: 24/24 possible distinct candidates, with no missing or merged requirements.
- General reference triage: 6/7.
- Video-resolution variants were duplicated as low-, medium-, and high-resolution capabilities.
- Knowledge-support answer capability omitted the explicitly requested generative-AI detail; its rating evidence had a minor inflection mismatch (`lets` vs `let`).
- 48 capabilities total, 45 counted as focused by the v2.6 local rules. All candidates still required semantic review.

## v2.7 changes

1. **Keep variants together.** The system prompt says different resolution/quality/format values are one outcome. The local normalizer also merges repeated media-transcode labels when they differ only by resolution/quality variants and share the same evidence.
2. **Preserve explicit technology qualifiers.** The answer capability should retain the phrase that a generative-AI model is used; AI must not be dropped or emitted as an unrelated standalone capability.
3. **Do not infer uploads from passive wording.** “Uploaded help articles” alone is not a user-facing upload request.
4. **Handle natural inflection.** Evidence comparison distinguishes exact quotes from inflection-normalized matches, such as `lets` / `let`.
5. **Handle shared-object coordination cautiously.** For wording such as “book or reschedule appointments,” a short ordered phrase match can focus the “book appointments” outcome. This is recorded as a coordinated-phrase match, not an exact quote.
6. **Improve audit honesty.** Exact, inflection-normalized, and coordinated phrase matches are reported separately; every capability still requires semantic review.

## What is unchanged

- Same Bedrock model, region, inference settings, and 11 benchmark prompts as v2.6.
- Model schema contains only `label`, `priority`, and `evidence`; the model does not supply taxonomy.
- Local taxonomy remains an experimental classifier.
- No production imports, no production file modifications, no architecture generation, and no automatic repair.
- Invoice audit labels remain possible candidates requiring human review, not confirmed semantic passes.

## Run

From the CloudWise project folder:

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-7.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-7-core.mjs
node .\backend\scripts\bedrock-tool-spike-v2-7.mjs --self-test
```

Then run the 11-call Bedrock benchmark:

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-7.mjs
```

The output file is `bedrock-tool-spike-v2-7-results.json`.

## Review gates

Before considering production integration, manually inspect:

- Video learning has exactly one multi-resolution outcome, not three duplicated outcomes.
- Knowledge support preserves the generative-AI answer capability and the user-rating workflow without inventing an upload action from passive “uploaded help articles” wording.
- Appointment booking retains both book and reschedule as directly requested must-have outcomes.
- The collaborative whiteboard keeps drawing, instant collaboration, and board persistence distinct.
- All four invoice phrasings still yield six distinct outcomes: upload, raw OCR, structured field detection, expense categorization, document search, and monthly summaries.
- Evidence matching metrics distinguish exact from normalized/coordinated matches. All candidates remain subject to semantic review.
- Token usage and latency are compared with v2.6 before choosing the prompt for further work.

A good result is not merely 11/11 valid tool calls. Extraction completeness, no duplicate outcomes, no unsupported inferences, evidence quality, and stable behavior across paraphrases are the important gates.
