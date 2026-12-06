# CloudWise Bedrock Tool Spike v2.8

## Goal

Continue the outcome-first extraction experiment after the v2.7 Bedrock run. v2.7 retained the invoice benchmark at 24/24 possible distinct candidates and fixed video-resolution duplication, but one appointment-booking phrase was incorrectly treated as inferred, and a combined whiteboard evidence quote prevented realtime capability recognition. A passive “uploaded help articles” item also remained as an unclassified inferred capability.

## v2.7 checkpoint

- API successes, forced tool calls, and valid structured payloads: 11/11.
- Invoice regression: 24/24 possible distinct candidates; still requires semantic review.
- General reference triage: 6/7.
- Video learning: one multi-resolution outcome, no artificial tier duplicates.
- Knowledge support: generative-AI question answering and answer rating were identified, but an unsupported passive-source upload candidate remained.
- Appointment booking: “book appointments” was not a contiguous quote and the coordinated matcher selected the wrong early occurrence of “book” in “appointment booking app”; it was downgraded to inferred.
- Whiteboard: drawing and live synchronization were bundled into one multi-family quote, so realtime was not counted as focused.
- 45 capabilities; input 11,093; output 1,421; average latency 1,136 ms.

## v2.8 changes

1. **Best-span coordinated evidence matching.** The matcher evaluates all possible starting positions and chooses the tightest ordered span. This handles “book or reschedule appointments” without being distracted by the earlier word “booking” in “appointment booking app”. A coordinated match remains explicitly labeled as such, never as an exact quote.
2. **Atomic extraction from multi-action evidence.** When an exact evidence quote contains multiple recognized action families and each family has its own non-overlapping exact source phrase, the local normalizer splits it into atomic candidates. For the whiteboard phrase, drawing and seeing other users' changes instantly become separate workflow and realtime outcomes. If distinct source spans cannot be safely isolated, the original remains unfocused for review.
3. **Passive source-material exclusion.** A candidate like “Upload help articles” backed only by the passive phrase “uploaded help articles” is removed from the usable capability list and recorded under `excludedCandidates` with a reason. It is not treated as a user-requested upload feature.
4. **Priority preservation.** A coordinated quote that focuses a directly requested action remains explicit and keeps `must-have` priority.
5. **Audit trail.** Split candidates retain `parentModelLabel`; excluded passive-source candidates are reported separately. Exact, inflection-normalized, and coordinated evidence match modes remain separate.

## Safety boundaries

- Same 11 prompts, same Bedrock model, region, temperature, and max token settings as v2.7.
- Model schema remains only `label`, `priority`, and `evidence`; model does not emit taxonomy.
- Local taxonomy and family patterns are experimental classifiers, not semantic proof.
- No production imports or production-file modifications.
- No architecture generation, no automatic repair, and no automatic repair eligibility.
- Invoice candidates remain “possible distinct matches requiring human review”, not confirmed semantic passes.

## Run

From the CloudWise project folder:

```powershell
node --check .\backend\scripts\bedrock-tool-spike-v2-8.mjs
node --check .\backend\scripts\bedrock-tool-spike-v2-8-core.mjs
node .\backend\scripts\bedrock-tool-spike-v2-8.mjs --self-test
```

Then run the 11-call Bedrock benchmark:

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
aws sts get-caller-identity --profile cloudwise
node .\backend\scripts\bedrock-tool-spike-v2-8.mjs
```

Results are written to `bedrock-tool-spike-v2-8-results.json`.

## Review gates

- Appointment booking: both booking and rescheduling are explicit `must-have` outcomes; booking uses `coordinated-phrase` if the model returns “book appointments”.
- Collaborative whiteboard: the combined phrase is split into separate drawing and realtime evidence spans, and persistent board saving remains distinct.
- Knowledge support: generative-AI answering and answer ratings remain; passive “uploaded help articles” is excluded from requested capabilities and logged separately.
- Video learning: exactly one `media_transcode` capability for the resolution set.
- All four invoice phrasings retain six distinct possible candidate matches (24/24 total).
- Every non-exact match is honestly labeled; all capabilities still require semantic review.
- Compare token usage and latency with v2.7 before considering the next stage.

A good result is not merely 11/11 valid tool calls. It must preserve completeness, avoid duplicates and unsupported inferences, keep action evidence focused, and remain stable across paraphrases. This benchmark alone does not authorize production integration or automatic repair.
