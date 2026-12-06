import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_SERVICE_KEYS, SERVICE_CATALOGUE, buildServiceCataloguePrompt, getServiceCatalogueEntry } from '../src/service-catalogue.mjs';

test('service catalogue is the single reviewed source for the backend allow-list', () => {
  assert.ok(ALLOWED_SERVICE_KEYS.includes('appsync'));
  assert.ok(ALLOWED_SERVICE_KEYS.includes('kinesis'));
  assert.ok(ALLOWED_SERVICE_KEYS.includes('mediaconvert'));
  assert.ok(ALLOWED_SERVICE_KEYS.includes('textract'));
  assert.ok(ALLOWED_SERVICE_KEYS.includes('transcribe'));
  assert.equal(new Set(ALLOWED_SERVICE_KEYS).size, ALLOWED_SERVICE_KEYS.length);
  assert.equal(Object.keys(SERVICE_CATALOGUE).length, ALLOWED_SERVICE_KEYS.length);
});

test('catalogue prompt includes suitability, avoidance and connection guidance', () => {
  const prompt = buildServiceCataloguePrompt();
  assert.match(prompt, /appsync.*AWS AppSync.*USE WHEN/i);
  assert.match(prompt, /kinesis.*Kinesis Data Streams.*AVOID WHEN/i);
  assert.match(prompt, /textract.*Textract.*CONNECTION GUIDANCE/i);
  assert.match(prompt, /transcribe/i);
});

test('unknown service keys are not returned from the catalogue', () => {
  assert.equal(getServiceCatalogueEntry('made-up-service'), null);
  assert.equal(getServiceCatalogueEntry('APPSYNC').name, 'AWS AppSync');
});
