import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPricingEstimate,
  buildPriceListFilters,
  calculateTieredCost,
  parsePriceListProduct,
  quantityForPriceUnit,
  selectPriceRate,
  unitMultiplier
} from '../src/pricing-engine.mjs';

function product({
  sku = 'SKU-TEST',
  serviceCode = 'AWSLambda',
  productFamily = 'AWS Lambda',
  location = 'Asia Pacific (Mumbai)',
  usageType = 'APS3-Test-Usage',
  unit = 'Requests',
  rate = '0.000001',
  beginRange = '0',
  endRange = 'Inf',
  architecture = 'x86'
} = {}) {
  return JSON.stringify({
    product: {
      sku,
      productFamily,
      attributes: { servicecode: serviceCode, location, usagetype: usageType, architecture }
    },
    serviceCode,
    terms: {
      OnDemand: {
        [`${sku}.JRTCKXETXF`]: {
          sku,
          effectiveDate: '2026-12-01T00:00:00Z',
          priceDimensions: {
            [`${sku}.JRTCKXETXF.6YS6EN2CT7`]: {
              unit,
              beginRange,
              endRange,
              description: 'Test on-demand price',
              pricePerUnit: { USD: rate }
            }
          }
        }
      }
    }
  });
}

const rates = {
  apiGatewayHttpRequest: {
    sku: 'API-HTTP', serviceCode: 'AmazonApiGateway', productFamily: 'API Calls', usageType: 'APS3-ApiGatewayHttpRequest',
    unit: '1M Requests', ratePerUnit: 1, tiers: [{ beginRange: '0', endRange: 'Inf', rateUsd: 1, unit: '1M Requests' }]
  },
  lambdaRequest: {
    sku: 'LAMBDA-REQ', serviceCode: 'AWSLambda', usageType: 'APS3-Request', unit: 'Requests', ratePerUnit: 0.0000002,
    tiers: [{ beginRange: '0', endRange: 'Inf', rateUsd: 0.0000002, unit: 'Requests' }]
  },
  lambdaCompute: {
    sku: 'LAMBDA-COMPUTE', serviceCode: 'AWSLambda', usageType: 'APS3-Lambda-GB-Second', unit: 'Lambda-GB-Second', ratePerUnit: 0.0000166667,
    tiers: [{ beginRange: '0', endRange: 'Inf', rateUsd: 0.0000166667, unit: 'Lambda-GB-Second' }]
  },
  dynamoRead: {
    sku: 'DDB-READ', serviceCode: 'AmazonDynamoDB', productFamily: 'Amazon DynamoDB PayPerRequest Throughput', usageType: 'APS3-ReadRequestUnits', unit: 'ReadRequestUnits', ratePerUnit: 0.00000025,
    tiers: [{ beginRange: '0', endRange: 'Inf', rateUsd: 0.00000025, unit: 'ReadRequestUnits' }]
  },
  dynamoWrite: {
    sku: 'DDB-WRITE', serviceCode: 'AmazonDynamoDB', productFamily: 'Amazon DynamoDB PayPerRequest Throughput', usageType: 'APS3-WriteRequestUnits', unit: 'WriteRequestUnits', ratePerUnit: 0.00000125,
    tiers: [{ beginRange: '0', endRange: 'Inf', rateUsd: 0.00000125, unit: 'WriteRequestUnits' }]
  },
  dynamoStorage: {
    sku: 'DDB-STORAGE', serviceCode: 'AmazonDynamoDB', productFamily: 'Database Storage', usageType: 'APS3-TimedStorage-ByteHrs', unit: 'GB-Mo', ratePerUnit: 0.25,
    tiers: [{ beginRange: '0', endRange: 'Inf', rateUsd: 0.25, unit: 'GB-Mo' }]
  },
  s3Storage: {
    sku: 'S3-STORAGE', serviceCode: 'AmazonS3', productFamily: 'Storage', usageType: 'APS3-TimedStorage-ByteHrs', unit: 'GB-Mo', ratePerUnit: 0.025,
    tiers: [{ beginRange: '0', endRange: 'Inf', rateUsd: 0.025, unit: 'GB-Mo' }]
  }
};

const campusPlan = {
  nodes: [
    { id: 'frontend', service: 'cloudfront', detail: 'Static frontend distribution' },
    { id: 'static-assets', service: 's3', detail: 'Stores frontend static assets' },
    { id: 'api', service: 'apigateway', detail: 'HTTP API' },
    { id: 'api-handler', service: 'lambda', detail: 'Application API handler' },
    { id: 'database', service: 'dynamodb', detail: 'Stores event and registration records' },
    { id: 'auth', service: 'cognito', detail: 'Student sign-in' },
    { id: 'scheduler', service: 'scheduler', detail: 'Timed event reminders' },
    { id: 'reminder-worker', service: 'lambda', detail: 'Reminder worker Lambda' },
    { id: 'email', service: 'ses', detail: 'Email delivery' }
  ],
  edges: [
    { id: 'e-api-lambda', source: 'api', target: 'api-handler' },
    { id: 'e-scheduler-worker', source: 'scheduler', target: 'reminder-worker' },
    { id: 'e-lambda-db', source: 'api-handler', target: 'database' },
    { id: 'e-lambda-s3', source: 'api-handler', target: 'static-assets' }
  ]
};

test('parses AWS Price List Query API product JSON and On-Demand terms', () => {
  const parsed = parsePriceListProduct(product({ serviceCode: 'AmazonS3', productFamily: 'Storage', usageType: 'APS3-TimedStorage-ByteHrs', unit: 'GB-Mo', rate: '0.025' }));
  assert.equal(parsed.sku, 'SKU-TEST');
  assert.equal(parsed.serviceCode, 'AmazonS3');
  assert.equal(parsed.location, 'Asia Pacific (Mumbai)');
  assert.equal(parsed.usageType, 'APS3-TimedStorage-ByteHrs');
  assert.equal(parsed.tiers[0].rateUsd, 0.025);
  assert.equal(parsed.effectiveDate, '2026-12-01T00:00:00Z');
});

test('parses boxed String product entries returned by the AWS SDK Pricing client', () => {
  const rawJson = product({ serviceCode: 'AWSLambda', usageType: 'APS3-Request', unit: 'Request', rate: '0.0000002' });
  const sdkProduct = new String(rawJson);
  // The live SDK response exposes String wrappers with helper methods.
  sdkProduct.deserializeJSON = () => JSON.parse(String(sdkProduct));
  sdkProduct.toJSON = () => String(sdkProduct);

  const parsed = parsePriceListProduct(sdkProduct);
  assert.equal(parsed.sku, 'SKU-TEST');
  assert.equal(parsed.usageType, 'APS3-Request');
  assert.equal(parsed.tiers[0].rateUsd, 0.0000002);
});

test('selects a price rate from boxed String entries returned by AWS SDK', () => {
  const rawJson = lambdaPriceProduct({
    sku: 'SDK-BOXED-LAMBDA',
    usageType: 'APS3-Request',
    dimensions: [{ beginRange: '0', endRange: 'Inf', unit: 'Request', usd: '0.0000002000', description: 'AWS Lambda requests in Mumbai' }]
  });
  const sdkProduct = new String(rawJson);
  sdkProduct.deserializeJSON = () => JSON.parse(String(sdkProduct));
  sdkProduct.toJSON = () => String(sdkProduct);

  const selected = selectPriceRate([sdkProduct], { expectedProductFamily: 'Serverless' });
  assert.equal(selected.sku, 'SDK-BOXED-LAMBDA');
  assert.equal(selected.ratePerUnit, 0.0000002);
});

test('ignores products from another location and prefers matching product family', () => {
  const products = [
    product({ sku: 'WRONG-REGION', location: 'Asia Pacific (Singapore)' }),
    product({ sku: 'WRONG-FAMILY', productFamily: 'Other family' }),
    product({ sku: 'RIGHT', productFamily: 'API Calls', serviceCode: 'AmazonApiGateway', usageType: 'APS3-ApiGatewayHttpRequest' })
  ];
  const selected = selectPriceRate(products, { expectedProductFamily: 'API Calls' });
  assert.equal(selected.sku, 'RIGHT');
});


test('builds exact Price List filters using the verified Mumbai regionCode and usageType fields', () => {
  assert.deepEqual(buildPriceListFilters('ap-south-1', 'APS3-Request'), [
    { Type: 'TERM_MATCH', Field: 'regionCode', Value: 'ap-south-1' },
    { Type: 'TERM_MATCH', Field: 'usagetype', Value: 'APS3-Request' }
  ]);
});

function lambdaPriceProduct({ sku, usageType, dimensions }) {
  const priceDimensions = Object.fromEntries(dimensions.map((dimension, index) => [
    `${sku}.dimension-${index + 1}`,
    {
      unit: dimension.unit,
      beginRange: dimension.beginRange,
      endRange: dimension.endRange,
      description: dimension.description,
      pricePerUnit: { USD: dimension.usd }
    }
  ]));
  return JSON.stringify({
    product: {
      sku,
      productFamily: 'Serverless',
      attributes: {
        servicecode: 'AWSLambda',
        location: 'Asia Pacific (Mumbai)',
        regionCode: 'ap-south-1',
        usagetype: usageType
      }
    },
    serviceCode: 'AWSLambda',
    terms: {
      OnDemand: {
        [`${sku}.JRTCKXETXF`]: {
          sku,
          effectiveDate: '2026-12-04T00:00:00Z',
          priceDimensions
        }
      }
    }
  });
}

test('parses the real Mumbai Lambda request SKU and price returned by AWS', () => {
  const raw = lambdaPriceProduct({
    sku: 'VPGUBFQ4KNZKMKGJ',
    usageType: 'APS3-Request',
    dimensions: [{ beginRange: '0', endRange: 'Inf', unit: 'Request', usd: '0.0000002000', description: 'AWS Lambda - Total Requests - Asia Pacific (Mumbai)' }]
  });
  const rate = selectPriceRate([raw], { expectedProductFamily: 'Serverless' });
  assert.equal(rate.sku, 'VPGUBFQ4KNZKMKGJ');
  assert.equal(rate.usageType, 'APS3-Request');
  assert.equal(rate.ratePerUnit, 0.0000002);
  assert.equal(rate.location, 'Asia Pacific (Mumbai)');
});

test('parses and progressively calculates all three real Mumbai Lambda compute tiers', () => {
  const raw = lambdaPriceProduct({
    sku: 'PHDF9YNAFR3HDSR8',
    usageType: 'APS3-Lambda-GB-Second',
    dimensions: [
      { beginRange: '0', endRange: '6000000000', unit: 'Lambda-GB-Second', usd: '0.0000166667', description: 'Mumbai Lambda compute tier 1' },
      { beginRange: '6000000000', endRange: '15000000000', unit: 'Lambda-GB-Second', usd: '0.0000150000', description: 'Mumbai Lambda compute tier 2' },
      { beginRange: '15000000000', endRange: 'Inf', unit: 'Lambda-GB-Second', usd: '0.0000133334', description: 'Mumbai Lambda compute tier 3' }
    ]
  });
  const rate = selectPriceRate([raw], { expectedProductFamily: 'Serverless' });
  assert.equal(rate.sku, 'PHDF9YNAFR3HDSR8');
  assert.equal(rate.tiers.length, 3);
  assert.deepEqual(rate.tiers.map(tier => tier.rateUsd), [0.0000166667, 0.000015, 0.0000133334]);
  assert.equal(calculateTieredCost(rate, 20_000_000_000), 301667.2);
});

test('converts common AWS Price List billing units', () => {
  assert.equal(unitMultiplier('1M Requests'), 1_000_000);
  assert.equal(unitMultiplier('1000 Requests'), 1_000);
  assert.equal(quantityForPriceUnit(2, 'GB_MONTH', 'GB-Hours'), 1460);
  assert.equal(quantityForPriceUnit(3, 'COUNT', 'Requests'), 3);
});

test('calculates progressive price tiers without flat-rate multiplication errors', () => {
  const rate = { tiers: [
    { beginRange: '0', endRange: '100', rateUsd: 0.1 },
    { beginRange: '100', endRange: 'Inf', rateUsd: 0.05 }
  ] };
  assert.equal(calculateTieredCost(rate, 150), 12.5);
  assert.equal(calculateTieredCost(rate, 50), 5);
});

test('calculates on-demand API, Lambda, DynamoDB and S3 line items for all scenarios', () => {
  const result = buildPricingEstimate({ plan: campusPlan, rateBook: rates, retrievedAt: '2026-12-04T10:00:00.000Z' });
  assert.equal(result.pricingSource, 'AWS Price List Query API');
  assert.equal(result.region, 'ap-south-1');
  assert.equal(result.estimates.low.status, 'partial');
  assert.ok(result.estimates.low.knownSubtotalUsd > 0);
  assert.ok(result.estimates.medium.knownSubtotalUsd > result.estimates.low.knownSubtotalUsd);
  assert.ok(result.estimates.growth.knownSubtotalUsd > result.estimates.medium.knownSubtotalUsd);
  assert.ok(result.estimates.low.lineItems.some(row => row.title === 'API Gateway HTTP API requests'));
  assert.ok(result.estimates.low.lineItems.some(row => row.title === 'AWS Lambda compute duration'));
  assert.ok(result.estimates.low.lineItems.some(row => row.title === 'DynamoDB table storage'));
  assert.ok(result.estimates.low.lineItems.some(row => row.title === 'Amazon S3 Standard storage'));
});

test('exposes progressive Lambda tier metadata in calculated line items', () => {
  const requestRate = selectPriceRate([
    lambdaPriceProduct({
      sku: 'VPGUBFQ4KNZKMKGJ',
      usageType: 'APS3-Request',
      dimensions: [{ beginRange: '0', endRange: 'Inf', unit: 'Request', usd: '0.0000002000', description: 'Mumbai Lambda requests' }]
    })
  ], { expectedProductFamily: 'Serverless' });
  const computeRate = selectPriceRate([
    lambdaPriceProduct({
      sku: 'PHDF9YNAFR3HDSR8',
      usageType: 'APS3-Lambda-GB-Second',
      dimensions: [
        { beginRange: '0', endRange: '6000000000', unit: 'Lambda-GB-Second', usd: '0.0000166667', description: 'Tier 1' },
        { beginRange: '6000000000', endRange: '15000000000', unit: 'Lambda-GB-Second', usd: '0.0000150000', description: 'Tier 2' },
        { beginRange: '15000000000', endRange: 'Inf', unit: 'Lambda-GB-Second', usd: '0.0000133334', description: 'Tier 3' }
      ]
    })
  ], { expectedProductFamily: 'Serverless' });
  const plan = {
    nodes: [{ id: 'api', service: 'apigateway' }, { id: 'handler', service: 'lambda', detail: 'Application API Lambda' }],
    edges: [{ id: 'api-handler', source: 'api', target: 'handler' }]
  };
  const result = buildPricingEstimate({ plan, rateBook: { lambdaRequest: requestRate, lambdaCompute: computeRate } });
  const compute = result.estimates.low.lineItems.find(row => row.title === 'AWS Lambda compute duration');
  assert.equal(compute.rateTiers.length, 3);
  assert.equal(compute.rateTiers[0].rateUsd, 0.0000166667);
  assert.equal(compute.amountUsd, 0.000833335);
});

test('counts Lambda only when a supported direct trigger path is present', () => {
  const plan = {
    nodes: [
      { id: 'api', service: 'apigateway' },
      { id: 'handler', service: 'lambda', detail: 'Application API handler' },
      { id: 'scheduler', service: 'scheduler' },
      { id: 'worker', service: 'lambda', detail: 'Reminder worker' },
      { id: 'queue-worker', service: 'lambda', detail: 'Queue consumer' }
    ],
    edges: [
      { id: 'a1', source: 'api', target: 'handler' },
      { id: 's1', source: 'scheduler', target: 'worker' }
    ]
  };
  const result = buildPricingEstimate({ plan, rateBook: rates });
  const low = result.estimates.low;
  const invocationRow = low.lineItems.find(item => item.title === 'AWS Lambda invocations');
  assert.equal(invocationRow.quantity, 1_100);
  assert.ok(low.missingComponents.some(item => item.title === 'Other Lambda triggers'));
});

test('keeps CloudFront and unresolved Cognito/Scheduler/SES pricing gaps explicit', () => {
  const result = buildPricingEstimate({ plan: campusPlan, rateBook: rates });
  const low = result.estimates.low;
  assert.ok(low.unpricedServices.some(item => item.service === 'scheduler'));
  assert.ok(low.unpricedServices.some(item => item.service === 'cognito'));
  assert.ok(low.missingComponents.some(item => item.title === 'CloudFront HTTPS requests'));
  assert.ok(low.missingComponents.some(item => item.title === 'CloudFront outbound data transfer')); 
  assert.ok(low.missingComponents.some(item => item.title === 'Amazon SES outbound email'));
  assert.equal(low.status, 'partial');
  assert.ok(low.notIncluded.some(item => item.includes('CloudFront origin')));
});

test('does not substitute zero when a required live rate is missing', () => {
  const plan = { nodes: [{ id: 'api', service: 'apigateway' }], edges: [] };
  const result = buildPricingEstimate({ plan, rateBook: {} });
  assert.equal(result.estimates.low.status, 'no-rates');
  assert.equal(result.estimates.low.knownSubtotalUsd, null);
  assert.ok(result.estimates.low.missingComponents.length > 0);
});

test('requires a non-empty architecture', () => {
  assert.throws(() => buildPricingEstimate({ plan: { nodes: [], edges: [] }, rateBook: {} }), /at least one service/);
});


test('preserves AWS source decimal precision for unit rates and every tier', () => {
  const raw = lambdaPriceProduct({
    sku: 'DDB-READ-PRECISE',
    usageType: 'APS3-ReadRequestUnits',
    dimensions: [
      { beginRange: '0', endRange: 'Inf', unit: 'ReadRequestUnits', usd: '0.0000001425', description: 'DynamoDB read request units in Mumbai' }
    ]
  });
  const selected = selectPriceRate([raw], { expectedProductFamily: null });
  assert.equal(selected.ratePerUnitText, '0.0000001425');
  assert.equal(selected.tiers[0].rateUsdText, '0.0000001425');
});

test('retains a published zero-priced DynamoDB storage tier separately from paid storage', () => {
  const raw = JSON.stringify({
    product: {
      sku: 'DDB-STORAGE-MUMBAI',
      productFamily: 'Database Storage',
      attributes: {
        servicecode: 'AmazonDynamoDB',
        location: 'Asia Pacific (Mumbai)',
        regionCode: 'ap-south-1',
        usagetype: 'APS3-TimedStorage-ByteHrs'
      }
    },
    serviceCode: 'AmazonDynamoDB',
    terms: {
      OnDemand: {
        term: {
          sku: 'DDB-STORAGE-MUMBAI',
          effectiveDate: '2026-12-01T00:00:00Z',
          priceDimensions: {
            free: { unit: 'GB-Mo', beginRange: '0', endRange: '25', description: 'First 25 GB-month', pricePerUnit: { USD: '0.00' } },
            paid: { unit: 'GB-Mo', beginRange: '25', endRange: 'Inf', description: 'Additional GB-month', pricePerUnit: { USD: '0.285' } }
          }
        }
      }
    }
  });
  const rate = selectPriceRate([raw], { expectedProductFamily: 'Database Storage' });
  assert.equal(rate.tiers.length, 2);
  assert.equal(rate.tiers[0].rateUsd, 0);
  assert.equal(rate.tiers[0].rateUsdText, '0.00');
  assert.equal(rate.tiers[1].rateUsd, 0.285);
  assert.equal(calculateTieredCost(rate, 100), 21.375);
});

test('describes published zero-priced tiers and separates them from account-specific Free Tier eligibility', () => {
  const result = buildPricingEstimate({ plan: campusPlan, rateBook: rates });
  const low = result.estimates.low;
  assert.ok(low.assumptions.some(item => item.includes('zero-priced tiers')));
  assert.ok(low.assumptions.some(item => item.includes('individual Free Tier eligibility')));
  assert.ok(low.notIncluded.some(item => item.includes('Account-specific Free Tier')));
});


test('carries exact AWS unit-rate text into estimate line items', () => {
  const preciseRate = {
    sku: 'API-PRECISE',
    usageType: 'APS3-Test-HTTP',
    productFamily: 'API Calls',
    unit: 'Request',
    ratePerUnit: 0.00000105,
    ratePerUnitText: '0.0000010500',
    tiers: [{ beginRange: '0', endRange: 'Inf', unit: 'Request', rateUsd: 0.00000105, rateUsdText: '0.0000010500' }]
  };
  const estimate = buildPricingEstimate({
    plan: { nodes: [{ id: 'api', service: 'apigateway' }], edges: [] },
    rateBook: { apiGatewayHttpRequest: preciseRate }
  });
  const line = estimate.estimates.low.lineItems[0];
  assert.equal(line.ratePerUnitText, '0.0000010500');
  assert.equal(line.rateTiers[0].rateUsdText, '0.0000010500');
});

test('v1.1.6: services added by repair without verified formulas (Textract, Kinesis) stay explicitly unpriced', () => {
  const plan = { ...campusPlan, nodes: [...campusPlan.nodes, { id: 'amazon-textract', service: 'textract' }, { id: 'event-stream', service: 'kinesis' }] };
  const withExtra = buildPricingEstimate({ plan, rateBook: rates }).estimates.low;
  const baseline = buildPricingEstimate({ plan: campusPlan, rateBook: rates }).estimates.low;
  for (const service of ['textract', 'kinesis']) {
    const row = withExtra.unpricedServices.find(item => item.service === service);
    assert.ok(row, `${service} must be listed as unpriced`);
    assert.ok(row.reason && row.reason.length > 0, 'an unpriced service must carry a reason');
  }
  assert.equal(withExtra.knownSubtotalUsd, baseline.knownSubtotalUsd, 'unpriced services must not change the known subtotal (no silent $0 or invented price)');
});
