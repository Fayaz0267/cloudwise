import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TARGETED_PRICE_QUERIES,
  buildInspectionFilters,
  extractProductSummary,
  findEventBridgeServiceCandidates
} from '../src/pricing-inspection.mjs';

const query = id => TARGETED_PRICE_QUERIES.find(item => item.id === id);

test('regional Cognito inspection filters the Mumbai User Pools MAU usage type', () => {
  assert.deepEqual(buildInspectionFilters(query('cognito-user-pools-mau'), 'ap-south-1'), [
    { Type: 'TERM_MATCH', Field: 'regionCode', Value: 'ap-south-1' },
    { Type: 'TERM_MATCH', Field: 'usagetype', Value: 'APS3-CognitoUserPoolsMAU' }
  ]);
});

test('CloudFront inspection never applies the workload region filter to edge pricing', () => {
  const filters = buildInspectionFilters(query('cloudfront-ap-requests-tier1'), 'ap-south-1');
  assert.deepEqual(filters, [
    { Type: 'TERM_MATCH', Field: 'usagetype', Value: 'AP-Requests-Tier1' }
  ]);
});

test('SNS delivery inspection keeps each endpoint type separate', () => {
  assert.equal(query('sns-delivery-sms').usageType, 'APS3-DeliveryAttempts-SMS');
  assert.equal(query('sns-delivery-sms').serviceCode, 'AmazonSNS');
  assert.match(query('sns-delivery-sms').note, /SMS delivery/);
  assert.equal(query('sns-delivery-lambda').usageType, 'APS3-DeliveryAttempts-LAMBDA');
});

test('SES inspection exposes account-plan variants without selecting one', () => {
  for (const plan of ['Essentials', 'Pro', 'Enterprise']) {
    const item = query(`ses-${plan.toLowerCase()}-outbound-email`);
    assert.equal(item.serviceCode, 'AmazonSES');
    assert.equal(item.usageType, `APS3-${plan}-Outbound-Email`);
    assert.match(item.note, new RegExp(`Do not select ${plan}`));
  }
});

test('EventBridge discovery includes broader CloudWatch and Scheduler service-code candidates', () => {
  const found = findEventBridgeServiceCandidates([
    { ServiceCode: 'AmazonCloudWatch', AttributeNames: ['usagetype'] },
    { ServiceCode: 'AmazonEventBridge', AttributeNames: ['usagetype', 'location'] },
    { ServiceCode: 'AmazonCloudWatchLogs', AttributeNames: ['usagetype'] },
    { ServiceCode: 'AmazonS3', AttributeNames: ['usagetype'] }
  ]);
  assert.deepEqual(found.map(item => item.serviceCode), ['AmazonCloudWatch', 'AmazonCloudWatchLogs', 'AmazonEventBridge']);
});

test('inspection parser extracts product attributes, publication date and all On-Demand tiers', () => {
  const raw = new String(JSON.stringify({
    product: {
      sku: 'SNS-MUMBAI-EXAMPLE',
      productFamily: 'API Request',
      attributes: {
        regionCode: 'ap-south-1',
        location: 'Asia Pacific (Mumbai)',
        usagetype: 'APS3-Requests-Tier1',
        endpointType: 'HTTP'
      }
    },
    serviceCode: 'AmazonSNS',
    publicationDate: '2026-12-04T00:00:00Z',
    terms: { OnDemand: { term: {
      effectiveDate: '2026-12-01T00:00:00Z',
      priceDimensions: {
        first: { beginRange: '0', endRange: '1000000', unit: 'Request', pricePerUnit: { USD: '0.0000005' }, description: 'First tier' },
        second: { beginRange: '1000000', endRange: 'Inf', unit: 'Request', pricePerUnit: { USD: '0.0000004' }, description: 'Second tier' }
      }
    } } }
  }));
  const summary = extractProductSummary(raw);
  assert.equal(summary.sku, 'SNS-MUMBAI-EXAMPLE');
  assert.equal(summary.attributes.endpointType, 'HTTP');
  assert.equal(summary.publicationDate, '2026-12-04T00:00:00Z');
  assert.equal(summary.tiers.length, 2);
  assert.equal(summary.tiers[1].usd, '0.0000004');
});

test('inspection parser safely rejects malformed catalogue data', () => {
  assert.equal(extractProductSummary('not-json'), null);
  assert.equal(extractProductSummary(null), null);
});
