# CloudWise v1.3.1 — Resilience and fallback matrix

This release is designed around failure boundaries, not one-off prompts. A fallback must preserve user work, make its degraded state visible, and never invent a successful architecture or a live price.

| Boundary | Failure mode | Recovery behavior | Safety limit |
|---|---|---|---|
| Intent detection | A short reply is misclassified as a new question or ambiguous prompt | Local session-aware classification keeps an active project session intact | A standalone knowledge question can still be handled as a question |
| Conversation input | Invalid roles, non-text messages, duplicate adjacent messages or oversized history | Sanitize roles and lengths; preserve the initial idea plus recent context | Assistant text is not treated as user evidence |
| Requirement extraction | Bedrock returns a sparse or partial tool update | Merge only fields returned; keep earlier user evidence and accepted assumptions | Missing fields remain missing; no invented confirmation |
| Requirement extraction | Missing tool call, malformed tool input, truncation or model stop | Deterministic transcript extraction becomes the degraded response | Local extraction can only infer what its deterministic rules recognise |
| Requirement extraction | A transient Bedrock service/capacity error | One bounded application-level retry with jitter; the Bedrock SDK client is configured for one attempt so retries do not multiply across layers | Access denied, invalid input and other permanent errors are not retried |
| Question selection | Model repeats a completed question or asks several questions | Server selects one unresolved critical field and rotates phrasing | It must not pretend an architecture-critical unknown was answered |
| User approval | User says stop / wait / do not use defaults | Negative-intent guard blocks proceed interpretation | A positive proceed message only accepts visible current interpretations/assumptions |
| Browser request | Network failure, timeout or unreadable response | Failed turn is not appended as an assistant answer; user reply stays editable and draft is checkpointed | A failed response is not treated as a successful requirements update |
| Page refresh | User leaves during discovery | Same-tab session draft restores transcript, brief, status and pending reply for up to 24 hours; an unacknowledged in-flight final user turn is moved back into the composer to prevent duplicate bubbles | It is not cross-device or durable account storage |
| Architecture handoff | Direct API call or incomplete requirement summary | Server readiness and confirmation gate returns 409 | Frontend state alone cannot bypass the gate |
| Architecture generation | Transient Bedrock failure | Bounded retry for generation and AI improvement | Invalid/truncated output or permanent errors remain explicit failures; no fake architecture is substituted |
| Architecture repair | Model unavailable | Rule-based repair remains local and deterministic | Repair only applies supported rules; unresolved gaps are reported |
| Pricing refresh | AWS Price List refresh fails after a successful retrieval | Reuse last in-process rate book and clearly label it stale | Original retrieval timestamp remains visible; no prior cache means normal error |
| Pricing retrieval | Concurrent identical requests | Share the in-flight retrieval | Cache is in-process only, so a cold start/new deployment has no stale backup |
| Saved projects | Browser data is corrupt or storage quota is exceeded | Corrupt project data is detected and warned about; CloudWise preserves the original JSON in a dedicated browser backup key and refuses to overwrite it. Quota/permission failures return a visible save error | Browser storage is local to that browser and is not a cloud backup |
| Model request shape | History starts with an assistant message or repeats a role; Bedrock returns ValidationException | Messages are normalised before every call (user first, roles alternate, last 12 turns) | The full user-only transcript always travels in the context block |
| Long sessions | Early evidence messages scroll out of the retained window and confirmed fields look unverified | Oldest assistant messages are shed first; every user message, the original idea and the latest turns are protected | Beyond ~120 retained messages the oldest non-first user messages are dropped |
| Failure reporting | A permanent error (credentials, IAM, wrong Region, missing `npm install`) is described as a temporary outage | `fallbackKind` (`transient`, `credentials`, `access`, `request`, `output`, `setup`, `unknown`) selects an accurate, actionable notice | Local fallback still preserves notes; it never claims the AI coach ran |
| Deployment parity | A route exists in the backend but not in the SAM template, or Lambda outlives the API Gateway 30 s limit | Tests compare backend routes and browser endpoints with `backend/template.yaml` and enforce `Timeout < 30` | Tests do not run `sam deploy` |

## Operational test checklist

1. Start a new project with a one-line and a detailed prompt. Verify all deterministic fields are extracted before asking a follow-up.
2. Answer with a short fragment such as `students`, `same as above`, or `nothing more, use defaults`. Verify previous notes remain and only one true gap is asked.
3. Simulate Bedrock `ServiceUnavailableException`, `ThrottlingException`, `AccessDeniedException`, a missing tool call and `max_tokens`. Verify retry/fallback vs. permanent failure behavior.
4. Refresh the browser while a reply is pending. Verify the draft and typed reply return in the same tab.
5. Call `/api/design` without confirmation and with incomplete requirements. Verify both are blocked server-side.
6. Simulate an architecture-generation service failure and malformed output. Verify no placeholder architecture replaces the current one.
7. Fetch pricing successfully, then force a failed refresh. Verify old rates are returned with `stalePricing: true` and the old retrieval time. Repeat with an empty cache; it must return an error, not a zero or placeholder estimate.
8. Test saved-project storage with corrupt JSON and a quota exception. Verify CloudWise reports save failure rather than claiming the project was saved.

## Known limits

- The server-side confirmation gate checks that the requirement brief is structurally complete and that quoted evidence appears in the supplied messages. Both are supplied by the client, so it is an integrity check, not a security boundary.
- Pricing retrieval queries rates sequentially; very large architectures could approach the 29 s Lambda limit.
- Local requirement extraction is deliberately conservative and cannot understand every possible wording. An unrecognised requirement should remain a question or assumption for review, not be marked confirmed.
- The in-memory pricing cache is lost when the Node process/container restarts. Durable stale-price storage is a separate feature and would need its own retention/provenance policy.
- Browser discovery drafts are session-scoped, same-tab data and expire after 24 hours.
- Offline tests do not prove the live Nova Lite tool-call path, AWS IAM permissions, credentials, region availability or Price List SKU correctness. Run the smoke tests in the actual AWS account before a demo.
