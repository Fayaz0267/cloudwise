CloudWise Bedrock tool-use baseline spike

This is a benchmark-only addition. It does not change CloudWise production generation or repair code.
The included bedrock-tool-test.json is the exact baseline tool schema/config you supplied.

1. Extract this ZIP into the CloudWise project root:
   C:\Users\Sunni\OneDrive\Documents\cloudwise
   Merge folders if Windows asks. The ZIP contains only these files:
   - bedrock-test.json
   - bedrock-tool-test.json
   - backend\scripts\bedrock-tool-spike.mjs

2. In PowerShell, from the project root, set the profile and region:
   $env:AWS_PROFILE = "cloudwise"
   $env:AWS_REGION = "ap-south-1"

3. Optional one-call connectivity check:
   aws bedrock-runtime converse --profile cloudwise --region ap-south-1 --cli-input-json file://bedrock-test.json

4. Optional one-call tool-schema reproduction:
   aws bedrock-runtime converse --profile cloudwise --region ap-south-1 --cli-input-json file://bedrock-tool-test.json

5. Run the eight-prompt baseline benchmark:
   node .\backend\scripts\bedrock-tool-spike.mjs

The benchmark sends eight sequential Bedrock Converse requests using the supplied bedrock-tool-test.json as-is, replacing only the user prompt for each sample. It records forced tool-call success, schema-shaped payload validity, capability counts, evidence quote verification, ID format, latency, and token usage.

The full report is written to bedrock-tool-spike-results.json in the project root. This script makes eight Bedrock calls and may incur token charges. It is a baseline test only: it does not yet apply the proposed improved tool description, priority field, or reduced archetype enum.
