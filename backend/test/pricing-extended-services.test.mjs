import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SES_PLAN_MONTHLY_FEES_USD,
  buildPricingEstimate,
  buildRateFilters,
  calculateStandardSnsBillableChunks,
  calculateTieredCost,
  getRequiredPricingRateKeys,
  RATE_DEFINITIONS,
  selectPriceRate
} from '../src/pricing-engine.mjs';

function rawProduct({ sku, serviceCode, productFamily = '', attributes, dimensions }) {
  const priceDimensions = Object.fromEntries(dimensions.map((item, index) => [
    `${sku}.dimension-${index + 1}`,
    {
      unit: item.unit,
      beginRange: item.beginRange,
      endRange: item.endRange,
      description: item.description || `${sku} tier ${index + 1}`,
      pricePerUnit: { USD: item.usd }
    }
  ]));
  return JSON.stringify({
    product: { sku, productFamily, attributes: { servicecode: serviceCode, ...attributes } },
    serviceCode,
    publicationDate: '2026-11-25T15:02:42Z',
    terms: { OnDemand: { [`${sku}.JRTCKXETXF`]: {
      sku,
      effectiveDate: '2026-11-01T00:00:00Z',
      priceDimensions
    } } }
  });
}

function select(key, product) {
  return selectPriceRate([product], RATE_DEFINITIONS[key]);
}

const cloudfrontRequest = rawProduct({
  sku: 'W6KHTEW6VCKTZFTR', serviceCode: 'AmazonCloudFront', productFamily: 'Request',
  attributes: {
    location: 'Asia Pacific', locationType: 'AWS Edge Location',
    usagetype: 'AP-Requests-Tier2-HTTPS', requestType: 'CloudFront-Request-Tier2'
  },
  dimensions: [{ beginRange: '0', endRange: 'Inf', unit: 'Requests', usd: '0.0000012000', description: '$0.012 per 10,000 HTTPS requests' }]
});

const cloudfrontTransfer = rawProduct({
  sku: 'A86N9S7CGUKZHH8P', serviceCode: 'AmazonCloudFront', productFamily: 'Data Transfer',
  attributes: {
    usagetype: 'AP-DataTransfer-Out-Bytes', transferType: 'CloudFront Outbound',
    fromLocation: 'Asia Pacific', toLocation: 'External'
  },
  dimensions: [
    { beginRange: '0', endRange: '10240', unit: 'GB', usd: '0.1200000000' },
    { beginRange: '10240', endRange: '51200', unit: 'GB', usd: '0.1000000000' },
    { beginRange: '51200', endRange: '153600', unit: 'GB', usd: '0.0950000000' },
    { beginRange: '153600', endRange: '512000', unit: 'GB', usd: '0.0900000000' },
    { beginRange: '512000', endRange: '1048576', unit: 'GB', usd: '0.0800000000' },
    { beginRange: '1048576', endRange: '5242880', unit: 'GB', usd: '0.0700000000' },
    { beginRange: '5242880', endRange: 'Inf', unit: 'GB', usd: '0.0600000000' }
  ]
});

const cognitoMau = rawProduct({
  sku: 'SJDJQB52YRYNVHRN', serviceCode: 'AmazonCognito', productFamily: 'User Pool MAU',
  attributes: {
    location: 'Asia Pacific (Mumbai)', regionCode: 'ap-south-1',
    usagetype: 'APS3-CognitoUserPoolsMAU', operation: 'CognitoUserPoolsOperation'
  },
  dimensions: [
    { beginRange: '0', endRange: '50000', unit: 'CognitoUserPoolsMAU', usd: '0.0055000000' },
    { beginRange: '50000', endRange: '950000', unit: 'CognitoUserPoolsMAU', usd: '0.0046000000' },
    { beginRange: '950000', endRange: '9950000', unit: 'CognitoUserPoolsMAU', usd: '0.0032500000' },
    { beginRange: '9950000', endRange: 'Inf', unit: 'CognitoUserPoolsMAU', usd: '0.0025000000' }
  ]
});

const snsApi = rawProduct({
  sku: '7PXYA8BKMSN5P7X5', serviceCode: 'AmazonSNS', productFamily: 'API Request',
  attributes: {
    location: 'Asia Pacific (Mumbai)', regionCode: 'ap-south-1',
    usagetype: 'APS3-Requests-Tier1', group: 'SNS-Requests-Tier1'
  },
  dimensions: [
    { beginRange: '0', endRange: '1000000', unit: 'Requests', usd: '0.0000000000' },
    { beginRange: '1000000', endRange: 'Inf', unit: 'Requests', usd: '0.0000005000' }
  ]
});

const snsFifoApi = rawProduct({
  sku: '6P4F8KRF6U7GZHS5', serviceCode: 'AmazonSNS', productFamily: '',
  attributes: {
    location: 'Asia Pacific (Mumbai)', regionCode: 'ap-south-1',
    usagetype: 'APS3-F-Request-Tier1', group: 'SNS-FIFO-Requests'
  },
  dimensions: [{ beginRange: '0', endRange: 'Inf', unit: 'Requests', usd: '0.0000003300' }]
});

const snsHttp = rawProduct({
  sku: '73RF4ZCUBMSPTT2S', serviceCode: 'AmazonSNS', productFamily: 'Message Delivery',
  attributes: {
    location: 'Asia Pacific (Mumbai)', regionCode: 'ap-south-1',
    usagetype: 'APS3-DeliveryAttempts-HTTP', endpointType: 'HTTP'
  },
  dimensions: [
    { beginRange: '0', endRange: '100000', unit: 'Notifications', usd: '0.0000000000' },
    { beginRange: '100000', endRange: 'Inf', unit: 'Notifications', usd: '0.0000006000' }
  ]
});

const snsSmtp = rawProduct({
  sku: 'YG5S2MFBDGGRRNCF', serviceCode: 'AmazonSNS', productFamily: 'Message Delivery',
  attributes: {
    location: 'Asia Pacific (Mumbai)', regionCode: 'ap-south-1',
    usagetype: 'APS3-DeliveryAttempts-SMTP', endpointType: 'SMTP'
  },
  dimensions: [
    { beginRange: '0', endRange: '1000', unit: 'Notifications', usd: '0.0000000000' },
    { beginRange: '1000', endRange: 'Inf', unit: 'Notifications', usd: '0.0000200000' }
  ]
});

function sesProduct(plan, sku, rates) {
  const usage = `APS3-${plan}-Outbound-Email`;
  return rawProduct({
    sku, serviceCode: 'AmazonSES', productFamily: '',
    attributes: {
      location: 'Asia Pacific (Mumbai)', regionCode: 'ap-south-1',
      usagetype: usage, pricingPlans: plan, feature: 'Outbound-Email', operation: 'Send'
    },
    dimensions: [
      { beginRange: '0', endRange: '10000000', unit: 'Count', usd: rates[0] },
      { beginRange: '10000000', endRange: '100000000', unit: 'Count', usd: rates[1] },
      { beginRange: '100000000', endRange: 'Inf', unit: 'Count', usd: rates[2] }
    ]
  });
}

const sesEssentials = sesProduct('Essentials', 'V3PYYA5BQ2KQWBCX', ['0.0001600000', '0.0001400000', '0.0001100000']);
const sesPro = sesProduct('Pro', 'SC8P4H8QP8WNSMGM', ['0.0002200000', '0.0001700000', '0.0001200000']);
const sesEnterprise = sesProduct('Enterprise', 'H9FD8P6N58ZX9CRX', ['0.0002300000', '0.0001800000', '0.0001300000']);

test('builds CloudFront filters from edge/traffic geography without an AWS workload region filter', () => {
  assert.deepEqual(buildRateFilters('ap-south-1', 'AP-Requests-Tier2-HTTPS', RATE_DEFINITIONS.cloudfrontHttpsRequest), [
    { Type: 'TERM_MATCH', Field: 'usagetype', Value: 'AP-Requests-Tier2-HTTPS' },
    { Type: 'TERM_MATCH', Field: 'locationType', Value: 'AWS Edge Location' },
    { Type: 'TERM_MATCH', Field: 'requestType', Value: 'CloudFront-Request-Tier2' }
  ]);
  assert.equal(select('cloudfrontHttpsRequest', cloudfrontRequest).sku, 'W6KHTEW6VCKTZFTR');
  assert.equal(select('cloudfrontOutboundData', cloudfrontTransfer).sku, 'A86N9S7CGUKZHH8P');
});

test('CloudFront outbound transfer applies all seven inspected Asia Pacific tiers progressively', () => {
  const rate = select('cloudfrontOutboundData', cloudfrontTransfer);
  assert.equal(rate.tiers.length, 7);
  assert.equal(calculateTieredCost(rate, 60_000), 6_160.8);
  assert.equal(rate.tiers[0].rateUsdText, '0.1200000000');
});

test('Cognito remains excluded until plan, sign-in method and shared allowance can be resolved', () => {
  const rate = select('cognitoUserPoolMau', cognitoMau);
  assert.equal(rate.sku, 'SJDJQB52YRYNVHRN');
  const plan = { nodes: [{ id: 'auth', service: 'cognito' }], edges: [] };
  assert.deepEqual(getRequiredPricingRateKeys(plan), []);
  const result = buildPricingEstimate({ plan, rateBook: { cognitoUserPoolMau: rate } });
  const estimate = result.estimates.low;
  assert.equal(estimate.lineItems.some(row => row.service === 'cognito'), false);
  assert.ok(estimate.unpricedServices.some(item => item.service === 'cognito' && /Lite, Essentials or Plus/.test(item.reason)));
});

test('uses SNS Standard API request free tier and HTTP delivery tiers independently', () => {
  const apiRate = select('snsApiRequest', snsApi);
  const httpRate = select('snsDeliveryHttp', snsHttp);
  assert.equal(apiRate.sku, '7PXYA8BKMSN5P7X5');
  assert.equal(apiRate.publicationDate, '2026-11-25T15:02:42Z');
  assert.equal(calculateTieredCost(apiRate, 1_000_000), 0);
  assert.equal(calculateTieredCost(apiRate, 2_000_000), 0.5);
  assert.equal(calculateTieredCost(httpRate, 100_000), 0);
  assert.equal(calculateTieredCost(httpRate, 200_000), 0.06);
});


test('SNS SMTP delivery applies the 1,000-notification zero-priced tier before paid deliveries', () => {
  const rate = select('snsDeliverySmtp', snsSmtp);
  assert.equal(rate.sku, 'YG5S2MFBDGGRRNCF');
  assert.equal(calculateTieredCost(rate, 1_000), 0);
  assert.equal(calculateTieredCost(rate, 5_000), 0.08);
});

test('SNS Standard request and delivery counts use 64 KB message chunks', () => {
  assert.equal(calculateStandardSnsBillableChunks(100, 1), 100);
  assert.equal(calculateStandardSnsBillableChunks(100, 64), 100);
  assert.equal(calculateStandardSnsBillableChunks(100, 65), 200);
  assert.equal(calculateStandardSnsBillableChunks(100, 129), 300);
});

test('SNS FIFO uses its distinct API request SKU and leaves subscription-message charges excluded', () => {
  const rate = select('snsFifoApiRequest', snsFifoApi);
  assert.equal(rate.sku, '6P4F8KRF6U7GZHS5');
  assert.equal(calculateTieredCost(rate, 1_000_000), 0.33);
  const plan = { nodes: [{ id: 'notify', service: 'sns' }], edges: [], snsTopicType: 'fifo' };
  assert.deepEqual(getRequiredPricingRateKeys(plan), ['snsFifoApiRequest']);
  const estimate = buildPricingEstimate({ plan, rateBook: { snsFifoApiRequest: rate } }).estimates.low;
  assert.equal(estimate.lineItems.find(row => row.title === 'SNS FIFO publish API requests').amountUsd, 0.000033);
  assert.ok(estimate.missingComponents.some(item => /FIFO pricing also depends/.test(item.reason)));
});

test('SES rates are plan-specific and a plan is never inferred', () => {
  const rate = select('sesEssentialsOutbound', sesEssentials);
  assert.equal(rate.sku, 'V3PYYA5BQ2KQWBCX');
  assert.equal(calculateTieredCost(rate, 100), 0.016);
  const withoutPlanKeys = getRequiredPricingRateKeys({ nodes: [{ id: 'email', service: 'ses' }] });
  const withPlanKeys = getRequiredPricingRateKeys({ nodes: [{ id: 'email', service: 'ses' }], sesPricingPlan: 'Essentials' });
  assert.deepEqual(withoutPlanKeys, []);
  assert.deepEqual(withPlanKeys, ['sesEssentialsOutbound']);
  assert.deepEqual(SES_PLAN_MONTHLY_FEES_USD, { Essentials: 0, Pro: 105, Enterprise: 500 });
});

test('SNS API and delivery rates are fetched only after explicit topic and endpoint choices', () => {
  const noType = getRequiredPricingRateKeys({ nodes: [{ id: 'notify', service: 'sns' }] });
  const endpointButNoType = getRequiredPricingRateKeys({ nodes: [{ id: 'notify', service: 'sns', endpointType: 'HTTP' }], snsEndpoint: 'http' });
  const standardNoEndpoint = getRequiredPricingRateKeys({ nodes: [{ id: 'notify', service: 'sns' }], snsTopicType: 'standard' });
  const standardHttp = getRequiredPricingRateKeys({ nodes: [{ id: 'notify', service: 'sns' }], snsTopicType: 'standard', snsEndpoint: 'http' });
  const standardSms = getRequiredPricingRateKeys({ nodes: [{ id: 'notify', service: 'sns' }], snsTopicType: 'standard', snsEndpoint: 'sms' });
  const fifo = getRequiredPricingRateKeys({ nodes: [{ id: 'notify', service: 'sns' }], snsTopicType: 'fifo', snsEndpoint: 'http' });
  assert.deepEqual(noType, []);
  assert.deepEqual(endpointButNoType, []);
  assert.deepEqual(standardNoEndpoint, ['snsApiRequest']);
  assert.deepEqual(standardHttp, ['snsApiRequest', 'snsDeliveryHttp']);
  assert.deepEqual(standardSms, ['snsApiRequest']);
  assert.deepEqual(fifo, ['snsFifoApiRequest']);
});

test('CloudFront, Cognito and SNS add only the supported measured components to a subtotal', () => {
  const plan = {
    nodes: [
      { id: 'cdn', service: 'cloudfront' },
      { id: 'auth', service: 'cognito' },
      { id: 'notify', service: 'sns' }
    ],
    edges: [],
    snsTopicType: 'standard',
    snsEndpoint: 'http'
  };
  const rateBook = {
    cloudfrontHttpsRequest: select('cloudfrontHttpsRequest', cloudfrontRequest),
    cloudfrontOutboundData: select('cloudfrontOutboundData', cloudfrontTransfer),
    cognitoUserPoolMau: select('cognitoUserPoolMau', cognitoMau),
    snsApiRequest: select('snsApiRequest', snsApi),
    snsDeliveryHttp: select('snsDeliveryHttp', snsHttp)
  };
  const result = buildPricingEstimate({ plan, rateBook });
  const low = result.estimates.low;
  assert.equal(low.lineItems.find(row => row.title === 'CloudFront HTTPS requests').amountUsd, 0.006);
  assert.equal(low.lineItems.find(row => row.title === 'CloudFront Asia Pacific data transfer out').amountUsd, 0.024);
  assert.equal(low.lineItems.some(row => row.service === 'cognito'), false);
  assert.ok(low.unpricedServices.some(item => item.service === 'cognito'));
  assert.equal(low.lineItems.find(row => row.title === 'SNS Standard API requests').amountUsd, 0);
  assert.equal(low.lineItems.find(row => row.title === 'SNS HTTP/HTTPS notification deliveries').amountUsd, 0);
  assert.equal(low.knownSubtotalUsd, 0.03);
});

test('SES Essentials estimate uses only the selected SKU and has no fixed plan fee', () => {
  const node = { id: 'email', service: 'ses' };
  const rateBook = { sesEssentialsOutbound: select('sesEssentialsOutbound', sesEssentials) };
  const missing = buildPricingEstimate({ plan: { nodes: [node], edges: [] }, rateBook }).estimates.low;
  assert.equal(missing.lineItems.length, 0);
  assert.ok(missing.missingComponents.some(item => /Select the account\/Region SES pricing plan/.test(item.reason)));

  const selected = buildPricingEstimate({ plan: { nodes: [node], edges: [], sesPricingPlan: 'Essentials' }, rateBook }).estimates.low;
  assert.equal(selected.lineItems.length, 1);
  assert.equal(selected.lineItems[0].title, 'Amazon SES Essentials outbound email');
  assert.equal(selected.lineItems[0].amountUsd, 0.016);
});

test('SES Pro and Enterprise add the fixed per-account per-Region fee from the AWS pricing page', () => {
  const planNode = { id: 'email', service: 'ses' };
  const pro = buildPricingEstimate({
    plan: { nodes: [planNode], edges: [], sesPricingPlan: 'Pro' },
    rateBook: { sesProOutbound: select('sesProOutbound', sesPro) }
  }).estimates.low;
  assert.equal(pro.lineItems.find(row => row.title === 'Amazon SES Pro outbound email').amountUsd, 0.022);
  const proFee = pro.lineItems.find(row => row.title === 'Amazon SES Pro plan fee');
  assert.equal(proFee.amountUsd, 105);
  assert.match(proFee.source, /AWS SES pricing page/);
  assert.equal(pro.knownSubtotalUsd, 105.022);

  const enterprise = buildPricingEstimate({
    plan: { nodes: [planNode], edges: [], sesPricingPlan: 'Enterprise' },
    rateBook: { sesEnterpriseOutbound: select('sesEnterpriseOutbound', sesEnterprise) }
  }).estimates.low;
  assert.equal(enterprise.lineItems.find(row => row.title === 'Amazon SES Enterprise plan fee').amountUsd, 500);
  assert.equal(enterprise.knownSubtotalUsd, 500.023);
});
