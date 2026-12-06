# CloudWise v1.3.1 — Discovery correctness and deployment fixes

CloudWise turns a plain-English application idea into a beginner-friendly AWS architecture, explains why services were selected, checks whether the design represents the user's stated capabilities, and provides a partial usage-based AWS cost outlook.

**Audience:** beginner developers, students, self-taught builders and hackathon teams.  
**Default workload Region:** Mumbai (`ap-south-1`).  
**Pricing API endpoint:** `us-east-1` by default.

## What's new in v1.3.1

A code review of v1.3.0 (all 231 tests were green, so these defects were invisible to the suite). Every item below was reproduced first, then fixed, then locked in with a regression test that was verified to fail when the fix is reverted.

**Deployment**
- **The SAM template did not expose `/discover`, `/validate` or `/improve`.** The local server served them, so everything worked on a laptop, but a deployed API would have returned 404 for requirement discovery, the entry point of the whole app. Routes added. A new test compares every route in `index.mjs` and every endpoint called by `app.js` against `backend/template.yaml`, so this cannot silently return.
- **Lambda timeout was 35 s; API Gateway HTTP APIs cut off at 30 s.** The longer timeout only hid failures behind a generic 503. Now 29 s (test-enforced to stay under 30).
- The local server accepted request bodies up to 64 KB only; a long discovery session could get stuck on a 413. The limit is now 256 KB.

**Discovery correctness**
- **Bedrock rejects conversations that do not start with a user message or that repeat a role.** Such history silently pushed every turn into local fallback. Messages sent to the model are now normalised (leading assistant dropped, consecutive same-role messages merged, only the last 12 turns sent; the full user transcript is already in the context block).
- **Confirmed requirements were silently downgraded to "inferred" in long sessions.** Evidence is re-checked against retained user messages, and the old 30-message cap discarded the middle of the conversation. History shedding now removes the oldest *assistant* messages first and always protects the original idea and the latest turns. The user-transcript prompt block also no longer cuts off the newest messages when it is long.
- **Evidence matching was a bare substring test.** A one-letter quote, or `"ai"` inside `"email"`, could confirm a requirement. Quotes must now match whole words and be at least 3 characters.
- **Proceed intent had false negatives.** "I do not know the budget, just start building" was refused because an unrelated "not" appeared earlier in the sentence. Negation must now directly govern the action. "do not start building yet", "wait, do not use defaults" and "stop" still block; "don't wait, go ahead" now proceeds.
- **"Only teachers can edit grades" erased the confirmed students and parents.** A bare "only" is no longer treated as an audience correction ("Actually it is only for teachers" still is).
- A question about the active project ("How does login work for the app we are building?") is now a project turn instead of a standalone question. "What is DynamoDB?" is still a question.
- Audience size understands `5k` and `2 thousand`.

**Honest failure messages**
- Fallback notices used to say "temporarily unavailable" for every failure, including permanent ones. They now say what happened: `transient` (retry later), `credentials` (sign in again / check `AWS_PROFILE`), `access` (IAM permission, model access, Region), `request` (Bedrock rejected the request shape), `output` (unusable model reply), `setup` (backend `npm install` missing) or `unknown`. The API returns `fallbackKind` and `fallbackNotice`, and the UI shows the specific notice.

**Housekeeping:** removed unused imports/constants from `index.mjs`; `ModelTimeoutException` is now treated as retryable.

**Validation:** `npm run check` passes; `npm test` passes **247 tests** (231 existing + 16 new). Two existing tests were intentionally changed: one pinned the misleading "temporarily unavailable" wording for an expired-credentials failure, and one is unchanged in intent (history shedding still keeps the first idea and the newest message). The HTTP server was smoke-tested (health, static page, a 121 KB discovery body, and the 409 confirmation gate). A live Nova Lite call, IAM permissions and `sam deploy` still need to be verified in your AWS account.

**Known limits that remain** (see also `DISCOVERY-RESILIENCE.md`): the confirmation gate validates requirement *structure* server-side, but the requirements and quoted messages are supplied by the client, so a hand-crafted API request can still satisfy it; local fallback extraction is deliberately conservative (for example it does not extract "attendance and fee viewing" as capabilities or record "Do not add payments" as out of scope); pricing queries run one rate at a time and a very large architecture could approach the 29 s limit.

## What's new in v1.3.0

**Discovery now has layered fallbacks rather than relying on a single successful Nova response.**

- **Intent continuity:** local session classification keeps an active project session from being downgraded to `question` or `ambiguous` by a short follow-up. A clear standalone knowledge question can still switch to question mode.
- **Full transcript evidence:** local parsing and the model work from all retained user messages, with history sanitation and bounded context. Invalid roles are not misinterpreted as user statements.
- **Deterministic fallback:** if credentials, Bedrock capacity, a tool call, output parsing or token limits fail, CloudWise can still merge explicit local evidence into the brief. It returns a degraded/local-fallback state rather than dropping the turn or pretending architecture generation occurred.
- **Bounded transient retry:** the Bedrock SDK client is configured for one attempt, and CloudWise applies one shared application-level retry with jitter for `InternalServerException`, `ServiceUnavailableException`, `ThrottlingException` and `ModelNotReadyException`. This keeps retry ownership at one layer rather than multiplying SDK and app retries; permission, validation and other permanent failures are not retried.
- **Incremental merge protection:** previously confirmed requirements and accepted assumptions survive sparse model updates. Confirmed arrays merge additively by default, and a complete list is replaced only when the model marks an explicit user correction through `replaceFields`.
- **Question loop guard:** the server picks the next question only from unresolved critical fields and rotates through clearer rephrasings when a field has already been asked. Model-provided duplicate or unrelated questions do not override the server's readiness decision.
- **Stop-intent safety:** negative instructions such as "do not start building" or "do not use defaults" are not interpreted as approval to proceed.
- **Frontend recovery:** a failed network turn no longer becomes fake assistant conversation history. The user's answer remains in the composer for retry, in-flight answers are checkpointed before the network request, prior notes remain visible, discovery requests time out cleanly, and an unfinished draft (including a pending reply and recovery notice) is restored from session storage for up to 24 hours in the same browser tab.
- **Architecture recovery:** initial generation and AI improvement share the same bounded transient retry. If the model still returns invalid/truncated output or a permanent error, CloudWise does not invent a demo architecture or overwrite the current one; the request fails with a clear message. Rule-based architecture repair remains local and deterministic.
- **Pricing recovery:** a failed refresh can reuse a previously successful in-process AWS rate book. The API and UI mark it as stale and preserve its original retrieval timestamp; if no previous rates exist, CloudWise reports the failure instead of showing made-up numbers. Pricing remains a partial known-price subtotal, not a guaranteed bill.
- **Server-side gate retained:** local fallback never bypasses the six critical requirements or the explicit review/confirmation step before `/api/design`.

**Validation:** `npm run check` passes; `npm test` passes 231 tests in the local Node test suite. Tests cover local fallback, stale/short follow-ups, malformed/truncated responses, transient and permanent Bedrock errors, transcript sanitation, question rotation, additive and replacement updates, accepted-assumption preservation, architecture readiness gating, pricing stale-cache fallback, no-cache pricing failure and in-flight pricing request coalescing. The HTTP discovery route was also smoke-tested without an AWS SDK available and returned a degraded local-evidence result (HTTP 200); a live Nova Lite/AWS Price List smoke test still needs to be run in the user's AWS environment.

## What's new in v1.2.4

**Stops repeating requirements already present in the conversation.**
- The server deterministically extracts clearly stated audiences, numeric audience size, login intent, named capabilities, the implied view workflow and the records those capabilities need from the complete user transcript—not only the latest reply.
- For the educational-app example, the initial idea records students, the 2,000-student scale, individual sign-in, progress, attendance and fee viewing. The follow-up about moving from offline methods to digital profiles records the product outcome.
- CloudWise does not claim to know where the records originate: it asks whether teachers/admin staff will enter them or whether the app should connect to an existing school system.
- The coach acknowledgement is now composed from the structured requirement notes. It cannot contain duplicate or hidden questions; the server chooses one next question exclusively from genuinely unresolved critical fields.
- Follow-up messages merge with existing notes, and the model cannot downgrade a fact found directly in the transcript.
- Added regression tests for the exact educational-app conversation, preservation of the first-turn details, one-question selection and ready-for-review behavior.

**Validation at v1.2.4:** `npm run check` passed; `npm test` passed 207 tests.

## What's new in v1.2.3

**Fixes incomplete requirement-update failures during discovery.**
- The discovery tool schema now supports partial specification updates; Nova Lite no longer needs to repeat every requirement field on every turn.
- The server accepts partial tool payloads and fills omitted coach wrapper fields safely. Existing requirement notes are passed as a fallback and merged with any new values.
- A missing or omitted field in a later turn cannot erase an earlier confirmed or accepted requirement; the readiness gate still decides whether the requirement brief is ready for review.
- The discovery prompt explicitly describes `spec` as an incremental update, not a full replacement document.
- Added regression coverage for partial tool payloads, omitted wrapper fields, preservation of prior notes, and empty payload rejection.

**Validation:** `npm run check` passes; `npm test` passes 204 tests. This validates the local parsing and merge behavior; a live Nova Lite call still needs to be verified in the user's AWS environment.

## What's new in v1.2.2

**Fixes repetitive requirement questions and lost requirement confirmations.**
- Requirement fields from earlier turns are merged into subsequent model updates. A model omission or downgrade can no longer silently erase a previously confirmed field; a newly grounded correction can still replace it.
- Evidence matching now ignores punctuation, line breaks and formatting while still requiring the quoted words to appear in a user's message.
- Replies such as "nothing more", "just start building", "go ahead" and "use defaults" are treated as an explicit decision to proceed with the coach's current interpretation. Populated but unverified fields are labelled **accepted assumptions**, not falsely labelled as directly confirmed.
- If data or security details remain unspecified after the user asks to proceed, CloudWise uses conservative defaults: data minimization, managed authentication, no plaintext password storage, encryption where supported, and least-privilege access.
- The coach stops asking about resolved fields and selects the next question from the actual missing critical fields. When the six fields are ready, the user receives the requirement review rather than another discovery question.
- The review count now reports **critical details resolved**, separating directly confirmed details from user-accepted assumptions.
- Accepted-assumption approval is preserved through the design request and saved requirement brief. The architecture generator remains behind the explicit review-and-confirm action.

**Validation:** `npm run check` passes; `npm test` passes 202 tests. Offline tests cover evidence punctuation normalization, preservation across turns, proceed/default acceptance, secure data/security defaults, and acceptance-evidence validation. A live Bedrock smoke test is still required in the user's AWS environment.

## What's new in v1.2.0

**Guided requirement discovery now runs before new architecture generation.**
- New `/api/discover` endpoint classifies a user's message as a general question, a project request, or an ambiguous request.
- Project requests enter a one-question-at-a-time Bedrock discovery conversation. The discovery prompt does not select AWS services or create an architecture.
- The working specification tracks the problem, users, roles, capabilities, workflows, data handling, access/privacy, integrations, scale, budget and constraints. Field provenance distinguishes confirmed, inferred, assumed and unknown details.
- A server-side readiness gate requires confirmed evidence for the product outcome, target users, core capabilities, main workflow, data decision, and security/access decision. A separate confirmation action is required before `/api/design` will run.
- `/api/design` rejects direct or incomplete requests with HTTP 409. The existing architecture generator receives the confirmed brief as context; the service catalogue, architecture validation, repair and pricing engines remain in place.
- Discovery notes are stored with saved architecture versions so regeneration can reuse the confirmed brief.

**Validation:** `npm run check` passes; `npm test` passes 189 tests. The Bedrock discovery conversation itself still requires a real AWS credential/model smoke test; offline tests cover the deterministic readiness and bypass checks.

## What's new in v1.1.7

**Fixed**
- **Must-have-only automatic repair.** A capability can still show a suggested repair recipe when it is `should-have` or `nice-to-have`, but it is not eligible for automatic service additions unless its priority is `must-have`.
- **No legacy-check bypass.** When a legacy keyword gap maps to a capability already in the ledger, that capability's priority now controls whether the keyword check may trigger repair.
- **Derived persistence respects priority.** A lower-priority search, categorization or summary capability can no longer independently create a derived must-have database requirement.
- **Media workflow completion is gated.** An existing Transcribe or MediaConvert node is only auto-completed when a matching must-have capability exists.
- **Deferred items remain visible.** No-op repair responses now include unresolved ledger rows so lower-priority items can be reviewed rather than silently discarded.
- **Capability IDs are normalized.** Numeric placeholders and non-slug IDs are converted to meaningful kebab-case IDs using the capability label as a fallback.
- **Tighter extraction instructions.** The model is explicitly told not to treat possible archetypes or AWS service categories as a checklist, to keep only stated or genuinely necessary user outcomes, and to put optional possibilities in open questions.

**Not changed / still open**
- The application's production `ConverseCommand` call still uses prompt-based JSON text; the tool-use experiment has **not** been integrated into the live generation path.
- The one successful tool-use sample shows feasibility, not reliability. Run a multi-prompt spike (about 8–10 ideas) and report schema-shaped response rate, capability counts, numeric/non-kebab IDs, and evidence that fails verbatim validation before switching production to tool use.
- Nova tool use supports forced `toolChoice: { tool: { name } }`; AWS documents a restricted top-level JSON Schema shape and recommends temperature 0. Keep the current safe parser until the production integration and regression corpus are complete.
- A `must-have` inferred capability remains eligible for local auto-repair. Its inferred provenance stays visible, but the team should review whether this policy is appropriate after the multi-prompt extraction spike.
- Archetype classification is still local heuristic matching, not a model-returned canonical type. The model should not be asked to emit every archetype as a checklist.

**Validation:** `npm test` passes 180 tests; `npm run check` passes. Repair and validation remain local and do not call Bedrock.

---

# CloudWise v1.1.6 — Capability ledger, honest coverage and document-intelligence repair

CloudWise turns a plain-English application idea into a beginner-friendly AWS architecture, explains why services were selected, checks whether the design represents the user's stated capabilities, and provides a partial usage-based AWS cost outlook.

**Audience:** beginner developers, students, self-taught builders and hackathon teams.  
**Default workload Region:** Mumbai (`ap-south-1`).  
**Pricing API endpoint:** `us-east-1` by default. The endpoint Region is separate from the workload Region; product filters still request Mumbai prices.  
**Development priority:** model behaviour, architecture quality, correctness and cost transparency. Visual redesign remains intentionally postponed.

## What's new in v1.1.6

Driven by a source-level technical review of v1.1.5 (Test B: Invoice Manager).

**Fixed**
- **True coverage denominator.** New `backend/src/capability-ledger.mjs` assesses *every* extracted capability against the architecture graph (covered / partial / missing / needs decision / not supported). Test B now reports 7 assessed items (6 extracted + 1 derived) instead of 2. The UI shows a *Capability ledger* with the true count.
- **Provenance bug.** A capability the model labelled `explicit` with missing or non-verbatim evidence used to stay `explicit`. It is now `inferred`; the evidence check, not the model's claim, decides.
- **Textract repair.** `document-extraction` was detected but had no repair handler. Repair now adds Amazon Textract, an S3 document source and the backend → Textract path. `event-streaming` (Kinesis producer/consumer) also gained a repair.
- **Derived persistence.** If extracted data clearly needs durable storage (documents, search, summaries, 2+ data entities) and no capability says so, a *derived* "Persistent records" item is added and repaired with DynamoDB. The DynamoDB-vs-RDS trade-off is recorded as an assumption, never decided silently.
- **Keyword brittleness.** The legacy regexes recognise more natural phrasings (e.g. "photograph receipts", "pulls out amounts", "management", "categorizes"). They are now only a backstop; the ledger covers capabilities no regex sees.
- **Duplicate bucket bug.** Repair-generated S3 descriptions mentioned "static website assets", which made the repair engine fail to recognise its own upload bucket. Adoption now looks at node identity only.
- **Lambda no longer credited** with OCR/transcription/transcoding capabilities once a dedicated service exists; recommendations for Textract and the database list the right capability IDs.
- Coverage output now includes `capabilitiesExtracted`, `coverageChecksRun` (legacy keyword checks that ran), `capabilitiesAssessed` and `unassessedCapabilityCount`. Status is `review` whenever any ledger item is not covered, so an empty or partial architecture can never read as a pass. `coverage-known-gaps.test.mjs` was rewritten from "documents the gap" to "proves the gap is closed".
- Truncation of capabilities beyond the 10-item limit is now counted (`droppedCapabilityCount`) and shown.
- `npm run check` now syntax-checks `requirement-analysis.mjs` and `capability-ledger.mjs`.

**Not changed / still open (be honest in demos)**
- Search stays a *decision*: database queries first, OpenSearch only for real full-text needs. Repair never adds OpenSearch automatically.
- Textract, Transcribe, MediaConvert, Kinesis, SQS and Step Functions still have **no verified pricing formulas**; they remain listed as unpriced (test-enforced; never $0).
- "Covered" means the diagram shows the right services and connections. It does not mean anything is configured.
- Archetype classification in the ledger is still heuristic text matching (over every capability, with an application-logic fallback). A closed archetype enum returned by the model is the next step.
- Model JSON reliability is unchanged. Forced tool use (`toolChoice`) on Nova is documented by AWS but **has not been tested here**; it is the next spike.
- Repairing a saved plan still trusts previously stored `explicit` evidence (needed when prompts are shortened); a hand-edited saved project could forge it.
- `resolveRepairIdea` still uses a token-overlap heuristic.

## What's new in v1.1.5

- Fixes a requirement-coverage blind spot where a Bedrock-extracted **must-have** capability such as `Transcript Generation` could be labelled as an inference in **What CloudWise understood** but disappear from Architecture Design Checks when the saved/editable idea text was shortened or used different wording.
- Feature coverage now retains a matching inferred must-have transcript capability as a visible gap. It keeps the original provenance as an inference and explicitly tells the user to confirm the inferred requirement; it does not rewrite it as verbatim user evidence.
- Adds recognition for natural phrasing such as “transcript generation”, “automatic transcription”, and “transcription” when normalizing explicit evidence from the user's submitted idea.
- Extends repair regression coverage so a shortened saved idea plus a structured inferred must-have Transcript Generation capability still triggers the local Transcribe workflow repair: S3 source media → Amazon Transcribe, transcription Lambda → Amazon Transcribe, and Amazon Transcribe → separate S3 transcript output.
- Adds corresponding tests for the exact symptom in the latest Video Learning Platform screenshot: 2/2 capabilities appearing even though **What CloudWise understood** still listed transcript generation.
- Updates `/api/health` to report backend version `1.1.5`.

**Provenance note:** If the original prompt does not explicitly say transcription, CloudWise keeps the requirement marked as an inference and asks for confirmation in the design checks. The repair adds the AWS workflow only because Bedrock classified that inferred capability as `must-have`; the Requirements panel continues to show that its source is inferred. Repair is local and does not call Bedrock or deploy AWS resources.

## What's new in v1.1.4

- Fixes repair requests where an older saved architecture contained a short/stale `originalIdea` that overrode the more detailed current project idea. Repair and improve now reconcile the submitted idea with the saved text, preserve a richer saved prompt when the submitted text is merely an abbreviation, and otherwise treat the current project description as authoritative.
- Writes the resolved source idea back to a repaired plan so later saves and repairs do not repeat the stale-prompt problem.
- Completes an already-selected Amazon Transcribe node even when a stale requirement snapshot causes text-based feature coverage to miss the transcription capability. The repair connects original S3 video/audio media → Transcribe, a backend Lambda job starter → Transcribe, and Transcribe → a separate S3 transcript-output destination.
- Uses S3 media input terminology for batch transcription. Amazon Transcribe batch jobs accept supported media files including MP4; no separate audio-extraction service is assumed by default. The required media format, language, retention and output settings still need user review.
- Adds a MediaConvert job-status workflow: AWS Elemental MediaConvert → Amazon EventBridge → a dedicated Lambda status handler. The validator now recognizes MediaConvert as an AWS service-event source and checks for the completion/error route.
- Keeps output preset, codec/container, target resolutions, HLS/DASH packaging, IAM service role and failure policy as explicit configuration review items. Automatic repair documents these decisions but does not invent settings or claim that the MediaConvert job is deployed.
- Adds regression tests for stale saved ideas, incomplete existing Transcribe workflows, MediaConvert EventBridge event routing, and the `/api/repair` route. All repair operations remain deterministic and local; no Bedrock call is made.

**AWS behavior references:** [MediaConvert events in EventBridge](https://docs.aws.amazon.com/eventbridge/latest/ref/events-ref-mediaconvert.html), [Using EventBridge with MediaConvert](https://docs.aws.amazon.com/mediaconvert/latest/ug/eventbridge_events.html), and [Amazon Transcribe batch input](https://docs.aws.amazon.com/transcribe/latest/dg/getting-started.html).


## What's new in v1.1.3

- Fixes a live generation failure where Amazon Nova Lite occasionally returned malformed JSON with a missing comma between array elements or object properties. CloudWise now applies narrowly-scoped local recovery only when the JavaScript parser explicitly reports one of those missing-separator errors. It does not invent missing fields or guess at arbitrary malformed content.
- Raises the Converse output ceiling from 2,400 to 5,000 tokens (the documented maximum for the Amazon Nova Converse inference configuration) and lowers temperature slightly to encourage more consistent structured responses. The actual billable output depends on tokens generated, not the configured ceiling.
- Detects `stopReason: max_tokens` before attempting JSON parsing and displays a clear incomplete-output message instead of a raw SyntaxError.
- Adds safe extraction of the first balanced JSON object, including support for fenced JSON and braces inside quoted strings.
- Adds nine offline parser regression tests covering clean JSON, fenced output, missing array/object commas, multiple missing separators, braces inside strings, truncated responses and malformed JSON that must not be guessed.

**Model compatibility note:** Amazon Nova Lite does not currently support Bedrock Structured Outputs / JSON Schema mode, so this release does not send an unsupported `outputConfig.textFormat` option. It uses prompt constraints plus conservative local parsing instead. See the [Nova Lite model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-lite.html) and [Nova Converse inference parameters](https://docs.aws.amazon.com/nova/latest/userguide/using-converse-api.html).

**Token note:** no automatic second Bedrock request is made when a response cannot be parsed. A Generate, Regenerate or Improve action still makes one model call; local parsing and recovery do not consume Bedrock tokens.

## What's new in v1.1.2

- Persists the exact original app idea on every newly generated architecture as `originalIdea`, so saved projects and repairs can use the source prompt rather than relying on a shortened text field.
- The `/api/repair` and `/api/improve` paths prefer the original idea stored with the architecture. This prevents a stale or abbreviated UI input from silently dropping requirements between generation and repair.
- Architecture repair now normalizes and passes the saved structured requirements into both the before/after feature-coverage checks. Previously verified explicit evidence is preserved during repair when the original prompt text is abbreviated; new Bedrock output still needs verbatim evidence from the prompt.
- Fixes the Video Learning Platform regression where the repair step could show only uploads and transcoding (2 of 2), omit the explicit transcript gap, and therefore never add Amazon Transcribe. Repair now preserves the transcript capability, adds Amazon Transcribe plus a separate S3 transcript-output destination, and rechecks all three detected capabilities.
- `/api/health` now returns the backend application version (`1.1.2`) to make stale local processes or older deployed APIs easier to identify.
- Adds offline regression tests for abbreviated repair prompts, saved explicit requirement evidence, and the repair API route.

**No additional Bedrock request is needed to repair an existing architecture.** The rule-based repair remains local and token-free.

## What's new in v1.1.1

- Corrects requirement provenance for phrases the user explicitly supplied, including "automatically generated transcripts" and "videos in different resolutions". These are now retained as explicit must-have capabilities with verbatim evidence rather than being mislabeled as inferred.
- Expands deterministic feature coverage so those natural-language phrases trigger the transcription and multi-resolution video checks even when the user never uses the technical words "Transcribe", "transcoding", or "adaptive bitrate".
- Strengthens the Bedrock design prompt: Lambda may orchestrate transcription and media-processing jobs, but it does not itself perform speech recognition or video transcoding. Explicit transcript requirements call for Amazon Transcribe; device-dependent multi-resolution playback calls for AWS Elemental MediaConvert.
- Extends **Fix my architecture** to add the missing Amazon Transcribe and MediaConvert nodes, preserve separate S3 input/output roles, and create the backend job-start, service and output-storage connections. It reuses role-specific Lambda functions already present where possible.
- Adds service-to-capability recommendations for repaired Transcribe and MediaConvert nodes, so the UI no longer attributes the core transcription/transcoding function to Lambda alone.
- Adds offline regression tests using the exact Video Learning Platform idea and the same failure pattern from the v1.1.0 test.

**Regional note:** Amazon Transcribe supports batch and streaming transcription in Mumbai (`ap-south-1`), and AWS Elemental MediaConvert has a Mumbai service endpoint. The design still requires account-level quotas, IAM roles, job settings and actual deployment configuration to be checked. See the [Transcribe regional availability documentation](https://docs.aws.amazon.com/transcribe/latest/dg/what-is.html) and [MediaConvert endpoints](https://docs.aws.amazon.com/general/latest/gr/mediaconvert.html).

## What's new in v1.1.0

- Adds a reviewed, central AWS service catalogue containing **23 supported services**. The same catalogue is the source of truth for the backend allow-list and the guidance injected into Bedrock's architecture prompt.
- Adds five new supported service choices: **AWS AppSync**, **Amazon Kinesis Data Streams**, **AWS Elemental MediaConvert**, **Amazon Textract**, and **Amazon Transcribe**.
- Replaces the old duplicated service-key prompt list with catalogue-generated guidance. Each service entry explains when to use it, when to avoid it, likely connections, complexity and pricing support status.
- Makes the architecture stage requirement-first. In its Bedrock Converse response, the model extracts the app purpose, actors, user-facing capabilities, data entities, integrations, constraints and open questions before selecting AWS services. v1.2.0 adds a separate conversational discovery stage before that architecture request.
- Separates explicit user requirements from inferred assumptions. A capability is marked explicit only when its evidence phrase appears verbatim in the submitted idea; inferred assumptions are displayed separately and are not silently promoted into hard feature checks.
- Adds `serviceRecommendations`, mapping selected services to requirement capability IDs with a rationale, trade-off and simpler alternative. The UI displays this under **How requirements became AWS services**.
- Extends feature-coverage checks for real-time GraphQL updates, retained event streams, document extraction, speech-to-text and video transcoding. Ambiguous container, caching, advanced-search and workflow requirements are flagged for review rather than automatically treated as mandatory service choices.
- Adds structural checks and service/connection explanations for the five new services.
- Makes the AWS Price List SDK import lazy so offline tests can import the backend route code without installing or contacting AWS SDK services. Actual pricing calls still load the AWS SDK at runtime.
- Keeps the v1.0 saved-project and architecture-history workflow, current partial pricing engine, Bedrock integration, repair flow and service/edge explainers.

**Important scope limit:** the model is not allowed to choose from every AWS product. It generates based on the user's complete description, but only within this curated 23-service catalogue. Unsupported service keys returned by the model are removed during server-side normalization. Add more services only after their suitability, connections, validation and cost treatment have been reviewed.

## How requirement discovery and architecture generation work

1. The user can start with a product idea, a project title, or an ordinary cloud question. `/api/discover` asks Bedrock to classify the intent; a general question is answered without starting architecture generation.
2. For a project request, each user reply triggers a discovery Converse request. The coach asks one focused question at a time and updates the structured brief. Each reply uses Bedrock tokens; this is intentionally a separate stage from architecture generation.
3. Critical fields must be explicitly confirmed with matching user-message evidence: the problem/outcome, target users, core capabilities, main workflow, data decision, and security/access decision. Inferred or assumed details do not satisfy these blockers.
4. The user reviews the brief and explicitly selects **Confirm requirements & generate**. The backend independently rechecks readiness and rejects direct or incomplete `/api/design` requests with HTTP 409.
5. Only then does one architecture Converse request receive the original idea, confirmed requirement brief, workload scenario, design constraints and reviewed service catalogue. It returns structured architecture requirements, a proposed graph and service-to-capability recommendations.
6. The backend sanitizes the graph against the catalogue, normalizes requirements/recommendations and validates node IDs and connections. Existing validation, repair and pricing flows remain separate.
5. Structural validation and feature-coverage checks run locally. Explicit requirement evidence may supplement the rule-based coverage patterns; inferred assumptions do not become mandatory coverage checks.
6. The frontend renders the architecture, requirement interpretation, service rationale, connections and review items.

The model is making the service selections based on the user's idea; this is not a fixed architecture template or a simple keyword-to-template mapping. However, CloudWise still has a finite reviewed catalogue and deterministic validation patterns. A service outside the catalogue cannot currently appear in the final graph. Unsupported or ambiguous requirements are surfaced for review rather than silently guessed.

## Supported AWS service catalogue (23)

| Key | AWS service | Typical reason to select it |
|---|---|---|
| `cloudfront` | Amazon CloudFront | Edge delivery, caching or routing static/API paths |
| `s3` | Amazon S3 | Static assets, uploads, documents or media |
| `apigateway` | Amazon API Gateway | Managed HTTP API entry point |
| `lambda` | AWS Lambda | Request handlers, event handlers and short background workers |
| `dynamodb` | Amazon DynamoDB | Key-based application records and flexible data |
| `cognito` | Amazon Cognito User Pools | Explicit user sign-up, sign-in or federation |
| `bedrock` | Amazon Bedrock | Generative AI is a product capability |
| `sqs` | Amazon SQS | Queueing, buffering, retries and independent consumers |
| `sns` | Amazon SNS | Pub/sub or endpoint fan-out notifications |
| `ses` | Amazon SES | Transactional or application-generated email |
| `eventbridge` | Amazon EventBridge | Routing application events |
| `scheduler` | Amazon EventBridge Scheduler | One-time or recurring time-based triggers |
| `rds` | Amazon RDS | Relational joins, constraints or SQL transactions |
| `stepfunctions` | AWS Step Functions | Multi-step, branching or approval workflows |
| `ecs` | Amazon ECS on AWS Fargate | Explicit container or long-running workload |
| `ecr` | Amazon ECR | Private container image registry |
| `elasticache` | Amazon ElastiCache | Justified low-latency cache or hot data |
| `opensearch` | Amazon OpenSearch Service | Full-text, relevance-ranked or faceted search |
| `appsync` | AWS AppSync | GraphQL API and GraphQL subscriptions |
| `kinesis` | Amazon Kinesis Data Streams | Retained, ordered, continuous event streams |
| `mediaconvert` | AWS Elemental MediaConvert | Managed video transcoding and renditions |
| `textract` | Amazon Textract | OCR, tables, forms and key-value extraction |
| `transcribe` | Amazon Transcribe | Audio transcription and captions |

## Implemented product capabilities

- Plain-English idea input with an input-quality gate.
- Amazon Bedrock Converse integration using the APAC Nova Lite inference profile by default.
- Requirement extraction and service recommendations in the same Bedrock request as architecture generation.
- Reviewed 23-service catalogue and server-side service allow-list validation.
- Interactive architecture diagram with clickable service blocks and connection explanations.
- Structural checks separated from requested feature coverage.
- Deterministic **Fix my architecture** for supported high-confidence gaps. This updates the diagram only; it does not deploy AWS resources or invoke Bedrock.
- **Generate new project**, **Regenerate alternative**, and **Improve existing** as distinct actions.
- Saved projects and version history in browser `localStorage`; reopening saved versions does not call Bedrock.
- Scenario-based cost outlook: Prototype, Small launch and Growing app.
- Partial live AWS Price List Query API pricing, with missing components explicitly excluded rather than given invented prices.
- Local API endpoints: `/api/health` (includes backend version), `/api/discover`, `/api/design` (confirmation-gated), `/api/improve`, `/api/validate`, `/api/repair` and `/api/pricing`.

## Pricing carried forward from v0.9.3

CloudWise displays a **known-price subtotal**, not a complete AWS bill or invoice quote. The pricing engine uses actual AWS Price List SKUs and visible usage assumptions for the supported dimensions.

Currently modelled when present in the architecture:

- API Gateway HTTP API requests.
- Lambda invocation requests and GB-seconds with progressive tiers.
- DynamoDB on-demand read/write request units and Standard table storage.
- S3 Standard storage.
- CloudFront Asia-Pacific HTTPS edge requests and Asia-Pacific outbound data transfer, using explicit viewer-geography/traffic assumptions.
- SNS Standard/FIFO API request dimensions and selected Standard endpoints, only after topic type/endpoint selection.
- SES outbound email under an explicitly selected Essentials, Pro or Enterprise plan; Pro/Enterprise fixed account/Region plan charges are separately included.

Cognito, EventBridge Scheduler, SQS, RDS, Bedrock token usage, Kinesis, MediaConvert, Textract, Transcribe, AppSync, Step Functions, ECS/ECR, ElastiCache and OpenSearch are not included in the current subtotal unless a specific supported component above applies. An unpriced service is shown as excluded; it is never silently treated as zero.

**Free Tier interpretation:** a zero-priced tier returned by an AWS Price List SKU is applied as published. That is separate from account-specific Free Tier eligibility, AWS promotional credits or shared account/organization allowances. These are not deducted unless CloudWise has a separately verified rule for them.

Pricing assumptions remain approximate. Actual usage depends on request patterns, item sizes, consistency, storage growth, payload size, viewer geography, endpoints, plan selections, data transfer, logs, taxes, support and other services. The Price List API is informational; AWS service pricing pages take precedence if they conflict.

## Saved projects and history

- Successful Bedrock generations create a saved project in the current browser.
- Regenerate and Improve append versions instead of overwriting history.
- Rule-based repair adds a version without Bedrock.
- Reopening a saved version restores the architecture, scenario and saved pricing snapshot without Bedrock or Price List calls.
- Browser library limit: up to 30 projects and 12 versions per project.

**Storage limitation:** projects live in this browser's `localStorage`. They are not uploaded to AWS or synchronized across browsers/devices. Clearing site data can remove them. Do not save credentials, secrets or sensitive personal data in app descriptions.

## Token and cost behaviour

- A successful **Generate**, **Regenerate** or **Improve** action makes one Bedrock request.
- Requirement extraction and architecture generation happen in the same request; there is no separate extraction call.
- Reopening saved history, rule-based repair, local validation, service/connection explanations, tests and scenario switching do not invoke Bedrock.
- Refreshing live AWS prices makes read-only Price List API calls; it does not invoke Bedrock or provision resources.
- AWS resources are not created by this local application.

## Project layout

```text
cloudwise/
├── index.html
├── src/
│   ├── app.js
│   ├── project-store.js
│   ├── styles.css
│   └── architecture-explanations.js
├── server.mjs
├── package.json
└── backend/
    ├── src/
    │   ├── index.mjs
    │   ├── service-catalogue.mjs
    │   ├── architecture-normalizer.mjs
    │   ├── requirement-analysis.mjs
    │   ├── architecture-rules.mjs
    │   ├── feature-coverage.mjs
    │   ├── architecture-repair.mjs
    │   ├── pricing-engine.mjs
    │   ├── pricing-provider.mjs
    │   ├── pricing-catalogue.mjs
    │   └── pricing-inspection.mjs
    ├── scripts/
    └── test/
```

## Prerequisites

- Node.js 20+ (Node.js 22 recommended; Node.js 24 also works).
- AWS CLI v2.
- An AWS identity with `bedrock:InvokeModel` access for real architecture generation.
- An AWS identity with `pricing:GetProducts` access for live pricing.
- Access to the selected Bedrock inference profile/model.

Backend dependencies are `@aws-sdk/client-bedrock-runtime` and `@aws-sdk/client-pricing`. The frontend has no npm dependencies.

## Install and run on Windows PowerShell

Open PowerShell in the extracted `cloudwise` folder.

```powershell
cd backend
npm install
cd ..
```

Configure the existing AWS profile for this PowerShell session:

```powershell
$env:AWS_PROFILE = "cloudwise"
$env:AWS_REGION = "ap-south-1"
$env:AWS_DEFAULT_REGION = "ap-south-1"
$env:AWS_PRICING_API_REGION = "us-east-1"
aws sts get-caller-identity --profile cloudwise
```

Start the app:

```powershell
npm start
```

Open `http://localhost:4173`.

If port `4173` is already in use, stop the previous CloudWise server with `Ctrl + C` in its original PowerShell window before starting another instance. A second Node server cannot listen on the same address/port.

## Tests and validation

From the project root:

```powershell
npm test
npm run check
```

The v1.1.6 offline suite contains **175 passing tests**. These tests do not require AWS credentials, do not invoke Bedrock, do not create AWS resources and do not make live Price List calls. `npm run check` separately performs JavaScript syntax validation.

## Safety and limitations

- CloudWise generates and explains architecture diagrams; it does not deploy them.
- The 23-service catalogue is intentionally curated, not the entire AWS service catalogue. Unsupported model selections are removed during server-side normalization.
- Bedrock's structured interpretation is a recommendation, not a confirmed product specification. Review explicit/inferred capability labels and open questions.
- Architecture checks are deterministic guardrails, not proof of production readiness. They do not prove IAM, networking, retries, scaling, data protection, observability or application code are fully configured.
- Feature coverage uses conservative patterns plus explicit evidence extracted by the model. Unusual phrasing can still require human review.
- Cost scenarios are assumptions, not measured traffic. The displayed subtotal is partial and excludes unsupported services/components.
- Before public deployment, add authentication, rate limits, request-size controls, secure secret handling, origin restrictions, budget alerts and least-privilege IAM. Do not use AWS root credentials or expose AWS credentials to the browser.

## Current milestone

CloudWise v1.2.0 is a functional local MVP with real Bedrock architecture generation, a curated 23-service catalogue, requirement-to-service explanations, deterministic architecture checks/repair, interactive service/connection explanations, saved project history and a partial live AWS cost estimate. It is not a production-ready all-AWS architecture designer or complete-bill estimator, and AWS deployment is a separate milestone.
