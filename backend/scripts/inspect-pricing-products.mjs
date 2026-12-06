import {
  DescribeServicesCommand,
  GetAttributeValuesCommand,
  GetProductsCommand,
  PricingClient
} from '@aws-sdk/client-pricing';
import {
  TARGETED_PRICE_QUERIES,
  buildInspectionFilters,
  extractProductSummary,
  findEventBridgeServiceCandidates
} from '../src/pricing-inspection.mjs';

const endpointRegion = process.env.AWS_PRICING_API_REGION || 'us-east-1';
const workloadRegion = process.env.AWS_REGION_CODE || 'ap-south-1';
const client = new PricingClient({ region: endpointRegion });
const MAX_PAGES_PER_QUERY = 2;
const MAX_PRODUCTS_TO_PRINT = 12;

async function listServices() {
  const services = [];
  let nextToken;
  do {
    const response = await client.send(new DescribeServicesCommand({
      FormatVersion: 'aws_v1',
      MaxResults: 100,
      ...(nextToken ? { NextToken: nextToken } : {})
    }));
    services.push(...(response.Services || []));
    nextToken = response.NextToken;
  } while (nextToken);
  return services;
}

async function listAttributeValues(serviceCode, attributeName) {
  const values = [];
  let nextToken;
  do {
    const response = await client.send(new GetAttributeValuesCommand({
      ServiceCode: serviceCode,
      AttributeName: attributeName,
      MaxResults: 100,
      ...(nextToken ? { NextToken: nextToken } : {})
    }));
    values.push(...(response.AttributeValues || []).map(item => item.Value).filter(Boolean));
    nextToken = response.NextToken;
  } while (nextToken);
  return values;
}

async function getProducts(query) {
  const products = [];
  let nextToken;
  let pages = 0;
  do {
    const response = await client.send(new GetProductsCommand({
      ServiceCode: query.serviceCode,
      FormatVersion: 'aws_v1',
      MaxResults: 100,
      Filters: buildInspectionFilters(query, workloadRegion),
      ...(nextToken ? { NextToken: nextToken } : {})
    }));
    products.push(...(response.PriceList || []));
    nextToken = response.NextToken;
    pages += 1;
  } while (nextToken && pages < MAX_PAGES_PER_QUERY);
  return { products, hasMore: Boolean(nextToken), pages };
}

function printSummary(summary, query) {
  if (!summary) {
    console.log('  Product could not be parsed as an On-Demand Price List record.');
    return;
  }
  const attrs = summary.attributes;
  const keys = query.scope === 'global-edge'
    ? ['location', 'locationType', 'requestType', 'transferType', 'fromLocation', 'toLocation', 'fromRegionCode', 'toRegionCode', 'group', 'groupDescription']
    : ['location', 'regionCode', 'usagetype', 'pricingPlans', 'feature', 'recipient', 'endpointType', 'operation', 'productFamily', 'group', 'groupDescription'];
  console.log(`  SKU: ${summary.sku}`);
  console.log(`  Product family: ${summary.productFamily || '(not supplied)'}`);
  for (const key of keys) {
    if (attrs[key] !== undefined && attrs[key] !== '') console.log(`  ${key}: ${attrs[key]}`);
  }
  console.log(`  Effective date(s): ${summary.effectiveDates.join(', ') || '(not supplied)'}`);
  console.log(`  Publication date: ${summary.publicationDate || '(not supplied)'}`);
  if (!summary.tiers.length) {
    console.log('  On-Demand tiers: none returned');
  } else {
    console.log('  On-Demand price dimensions:');
    for (const tier of summary.tiers) {
      console.log(`    ${tier.beginRange}–${tier.endRange} ${tier.unit}: $${tier.usd}`);
      if (tier.description) console.log(`      ${tier.description}`);
    }
  }
}

try {
  console.log(`AWS Price List API endpoint: ${endpointRegion}`);
  console.log(`Target workload Region: ${workloadRegion}`);
  console.log('Inspection only: read-only Price List API calls; no Bedrock calls and no AWS resources created.');
  console.log('CloudFront queries omit regionCode because edge/transfer rates depend on traffic geography.');

  for (const query of TARGETED_PRICE_QUERIES) {
    console.log(`\n=== ${query.label} ===`);
    console.log(`Service code: ${query.serviceCode}`);
    console.log(`Usage type: ${query.usageType}`);
    console.log(`Scope: ${query.scope}`);
    console.log(`Assumption note: ${query.note}`);
    const { products, hasMore, pages } = await getProducts(query);
    console.log(`Products returned: ${products.length} across ${pages} page(s)${hasMore ? ' (more pages available; output capped)' : ''}`);
    for (const raw of products.slice(0, MAX_PRODUCTS_TO_PRINT)) {
      printSummary(extractProductSummary(raw), query);
      console.log('');
    }
    if (products.length > MAX_PRODUCTS_TO_PRINT) {
      console.log(`  ... ${products.length - MAX_PRODUCTS_TO_PRINT} additional products not printed.`);
    }
  }

  console.log('\n=== EventBridge / Scheduler service-code discovery ===');
  const services = await listServices();
  const candidates = findEventBridgeServiceCandidates(services);
  if (!candidates.length) {
    console.log('No Price List service code containing CloudWatch, EventBridge or Scheduler was returned.');
  }
  for (const candidate of candidates) {
    console.log(`\nService code: ${candidate.serviceCode}`);
    console.log(`Attributes: ${candidate.attributeNames.join(', ')}`);
    const usageAttribute = candidate.attributeNames.find(name => name.toLowerCase() === 'usagetype');
    if (usageAttribute) {
      const values = await listAttributeValues(candidate.serviceCode, usageAttribute);
      const matches = values.filter(value => /schedul|scheduled/i.test(value));
      console.log(`Scheduler-specific usage types: ${matches.length}`);
      for (const value of matches.slice(0, 30)) console.log(`  ${value}`);
    }
  }

  console.log('\nInspection complete. Do not add a formula until the SKU, product attributes, unit, tiers, geography and account-plan assumptions have been reviewed.');
} catch (error) {
  console.error('\nPricing product inspection failed.');
  console.error(`${error.name || 'Error'}: ${error.message || 'Unknown error'}`);
  if (error.$metadata?.httpStatusCode) console.error(`HTTP status: ${error.$metadata.httpStatusCode}`);
  process.exitCode = 1;
}
