CloudWise Bedrock Tool Spike v2.9 — Action-Level Evaluation
==========================================================

This is an additive evaluation-only update. It does NOT change the model prompt,
the Bedrock tool schema, production code, or automatic repair.

Extract into:
  C:\Users\Sunni\OneDrive\Documents\cloudwise

Offline checks:
  node --check .\backend\scripts\bedrock-tool-spike-v2-9-core.mjs
  node --check .\backend\scripts\audit-v2-8-results-v2-9.mjs
  node .\backend\scripts\bedrock-tool-spike-v2-9.mjs --self-test

Expected: 41 passed, 0 failed.

RECOMMENDED: reuse the v2.8 results you already generated. This is local and
makes ZERO Bedrock calls:
  node .\backend\scripts\audit-v2-8-results-v2-9.mjs .\bedrock-tool-spike-v2-8-results.json

Output:
  bedrock-tool-spike-v2-9-audit-results.json

The source v2.8 report is not overwritten.

Optional fresh run (11 Bedrock requests; not required for the audit-only update):
  $env:AWS_PROFILE = "cloudwise"
  $env:AWS_REGION = "ap-south-1"
  aws sts get-caller-identity --profile cloudwise
  node .\backend\scripts\bedrock-tool-spike-v2-9.mjs

See BEDROCK-TOOL-SPIKE-V2-9.md for details and interpretation.
