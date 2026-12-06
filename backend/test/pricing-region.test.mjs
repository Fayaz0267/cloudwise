import test from 'node:test';
import assert from 'node:assert/strict';
import { getPricingApiRegion, PRICING_LOCATION, PRICING_REGION } from '../src/pricing-engine.mjs';

test('Price List API uses the allowed us-east-1 endpoint by default', () => {
  assert.equal(getPricingApiRegion({}), 'us-east-1');
});

test('Price List API endpoint can be explicitly overridden', () => {
  assert.equal(getPricingApiRegion({ AWS_PRICING_API_REGION: 'eu-central-1' }), 'eu-central-1');
});

test('CloudWise still prices the Mumbai workload independently of endpoint Region', () => {
  assert.equal(PRICING_REGION, 'ap-south-1');
  assert.equal(PRICING_LOCATION, 'Asia Pacific (Mumbai)');
  assert.equal(getPricingApiRegion({}), 'us-east-1');
});
