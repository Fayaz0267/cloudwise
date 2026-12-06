import { buildRateFilters, getPricingApiRegion, PRICING_REGION, RATE_DEFINITIONS, getRequiredPricingRateKeys, selectPriceRate } from './pricing-engine.mjs';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_PRODUCT_PAGES = 5;

const cache = new Map();
const activeFetches = new Map();

async function makeClient() {
  const { PricingClient } = await import('@aws-sdk/client-pricing');
  return new PricingClient({ region: getPricingApiRegion() });
}

async function queryUsageType(client, serviceCode, usageType, workloadRegion, definition) {
  const { GetProductsCommand } = await import('@aws-sdk/client-pricing');
  const products = [];
  let nextToken;
  let pages = 0;

  do {
    const result = await client.send(new GetProductsCommand({
      ServiceCode: serviceCode,
      FormatVersion: 'aws_v1',
      MaxResults: 100,
      ...(nextToken ? { NextToken: nextToken } : {}),
      Filters: buildRateFilters(workloadRegion, usageType, definition)
    }));
    products.push(...(result.PriceList || []));
    nextToken = result.NextToken;
    pages += 1;
  } while (nextToken && pages < MAX_PRODUCT_PAGES);

  return products;
}

async function loadOneRate(client, key, definition, workloadRegion) {
  for (const usageType of definition.usageTypeCandidates) {
    const products = await queryUsageType(client, definition.serviceCode, usageType, workloadRegion, definition);
    const rate = selectPriceRate(products, definition);
    if (rate) return { ...rate, key, serviceCode: definition.serviceCode };
  }
  return null;
}

async function loadRateBook(region, requestedKeys) {
  const client = await makeClient();
  const entries = requestedKeys.map(key => [key, RATE_DEFINITIONS[key]]).filter(([, definition]) => definition);
  const book = {};
  // Query only rates needed by this architecture. CloudFront definitions use
  // edge/transfer attributes instead of regionCode; regional services use
  // regionCode + usageType + any required product attributes.
  for (const [key, definition] of entries) {
    book[key] = await loadOneRate(client, key, definition, region);
  }
  return book;
}

export async function getAwsRateBook(region = PRICING_REGION, { forceRefresh = false, plan = null, loader = loadRateBook } = {}) {
  const requestedKeys = plan ? getRequiredPricingRateKeys(plan) : Object.keys(RATE_DEFINITIONS);
  const signature = `${region}:${[...requestedKeys].sort().join(',')}`;
  const cached = cache.get(signature);
  if (!forceRefresh && cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return { rateBook: cached.rateBook, cached: true, stale: false, retrievedAt: new Date(cached.cachedAt).toISOString() };
  }
  // Coalesce concurrent lookups even when callers request a refresh; otherwise
  // several tabs can fan out identical Price List queries and trigger throttling.
  if (activeFetches.has(signature)) return activeFetches.get(signature);
  const activeFetch = (async () => {
    try {
      const rateBook = await loader(region, requestedKeys);
      const timestamp = Date.now();
      cache.set(signature, { rateBook, cachedAt: timestamp });
      return { rateBook, cached: false, stale: false, retrievedAt: new Date(timestamp).toISOString() };
    } catch (error) {
      // A stale rate book is safer than discarding a known AWS result, but it
      // must be visibly labelled as stale by the API/UI. Never fabricate rates.
      if (cached && cached.rateBook && typeof cached.rateBook === 'object') {
        return {
          rateBook: cached.rateBook,
          cached: true,
          stale: true,
          retrievedAt: new Date(cached.cachedAt).toISOString(),
          staleReason: String(error?.name || error?.code || 'PRICING_REFRESH_FAILED')
        };
      }
      throw error;
    }
  })();
  activeFetches.set(signature, activeFetch);
  try {
    return await activeFetch;
  } finally {
    activeFetches.delete(signature);
  }
}

export function clearPricingCacheForTests() {
  cache.clear();
  activeFetches.clear();
}
