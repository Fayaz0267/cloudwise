import test from 'node:test';
import assert from 'node:assert/strict';
import { clearPricingCacheForTests, getAwsRateBook } from '../src/pricing-provider.mjs';

test('pricing refresh falls back to last known AWS rates and labels them stale', async () => {
  clearPricingCacheForTests();
  const region = 'test-pricing-stale-fallback';
  const knownRateBook = { lambdaRequests: { sku: 'known-sku', ratePerUnit: 0.0000002 } };
  const first = await getAwsRateBook(region, {
    forceRefresh: true,
    loader: async () => knownRateBook
  });
  assert.equal(first.cached, false);
  assert.equal(first.stale, false);
  assert.deepEqual(first.rateBook, knownRateBook);

  const refreshed = await getAwsRateBook(region, {
    forceRefresh: true,
    loader: async () => { throw Object.assign(new Error('Price List unavailable'), { name: 'ServiceUnavailableException' }); }
  });
  assert.equal(refreshed.cached, true);
  assert.equal(refreshed.stale, true);
  assert.deepEqual(refreshed.rateBook, knownRateBook);
  assert.equal(refreshed.staleReason, 'ServiceUnavailableException');
  assert.equal(refreshed.retrievedAt, first.retrievedAt);
  clearPricingCacheForTests();
});

test('pricing does not invent a fallback when no successful rate book exists', async () => {
  clearPricingCacheForTests();
  await assert.rejects(
    () => getAwsRateBook('test-pricing-no-cache-fallback', {
      forceRefresh: true,
      loader: async () => { throw Object.assign(new Error('not authorised'), { name: 'AccessDeniedException' }); }
    }),
    error => error.name === 'AccessDeniedException'
  );
  clearPricingCacheForTests();
});

test('concurrent pricing callers share one in-flight retrieval', async () => {
  clearPricingCacheForTests();
  const region = 'test-pricing-coalescing';
  let loads = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const loader = async () => {
    loads += 1;
    await gate;
    return { shared: { sku: 'one-fetch' } };
  };
  const first = getAwsRateBook(region, { loader });
  const second = getAwsRateBook(region, { loader });
  await new Promise(resolve => setImmediate(resolve));
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(loads, 1);
  assert.deepEqual(a.rateBook, b.rateBook);
  clearPricingCacheForTests();
});
