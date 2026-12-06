import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRICING_CATALOGUE_TARGETS,
  filterUsageTypeCandidates,
  resolveCatalogueTarget,
  selectInspectAttributes
} from '../src/pricing-catalogue.mjs';

const target = id => PRICING_CATALOGUE_TARGETS.find(item => item.id === id);

test('catalogue target resolution uses exact AWS Price List service codes', () => {
  const services = [
    { ServiceCode: 'AmazonCognitoSync', AttributeNames: ['usagetype'] },
    { ServiceCode: 'AmazonCognito', AttributeNames: ['usagetype', 'pricingPlans'] },
    { ServiceCode: 'AmazonSNS', AttributeNames: ['usagetype'] },
    { ServiceCode: 'AmazonSES', AttributeNames: ['usagetype'] }
  ];
  assert.equal(resolveCatalogueTarget(services, target('cognito')).service.ServiceCode, 'AmazonCognito');
  assert.equal(resolveCatalogueTarget(services, target('sns')).service.ServiceCode, 'AmazonSNS');
  assert.equal(resolveCatalogueTarget(services, target('ses')).service.ServiceCode, 'AmazonSES');
});

test('Cognito target does not accidentally select the legacy Cognito Sync catalogue', () => {
  const services = [{ ServiceCode: 'AmazonCognitoSync', AttributeNames: ['usagetype'] }];
  const resolved = resolveCatalogueTarget(services, target('cognito'));
  assert.equal(resolved.service, null);
  assert.equal(resolved.match, 'missing');
});

test('EventBridge Scheduler prefers the Amazon CloudWatch Events price catalogue', () => {
  const services = [
    { ServiceCode: 'AmazonCloudWatchEvents', AttributeNames: ['usagetype', 'invocation'] },
    { ServiceCode: 'AmazonEventBridge', AttributeNames: ['usagetype'] }
  ];
  assert.equal(resolveCatalogueTarget(services, target('eventbridgeScheduler')).service.ServiceCode, 'AmazonCloudWatchEvents');
});

test('CloudFront candidate discovery does not assume Mumbai APS3 usage prefixes', () => {
  const result = filterUsageTypeCandidates([
    'DataTransfer-Out-Bytes',
    'Requests-HTTPS',
    'APS3-Lambda-Edge-Request',
    'APS3-Requests-OriginShield',
    'USW2-Requests-HTTPS'
  ], target('cloudfront'), 'ap-south-1');
  assert.deepEqual(result.regional, []);
  assert.ok(result.globalOrOther.includes('DataTransfer-Out-Bytes'));
  assert.ok(result.globalOrOther.includes('USW2-Requests-HTTPS'));
  assert.match(result.note, /Do not apply an ap-south-1 usage-prefix filter/);
});

test('Cognito usage discovery selects Mumbai user-pool MAU products, not Sync products', () => {
  const result = filterUsageTypeCandidates([
    'APS3-CognitoUserPoolsMAU',
    'APS3-CognitoASFMAU',
    'APS3-CognitoEnterpriseMAU',
    'APS3-CognitoSyncOperation'
  ], target('cognito'), 'ap-south-1');
  assert.deepEqual(result.regional, [
    'APS3-CognitoUserPoolsMAU',
    'APS3-CognitoASFMAU',
    'APS3-CognitoEnterpriseMAU'
  ]);
});

test('SES discovery keeps account pricing plan selection explicit', () => {
  const result = filterUsageTypeCandidates([
    'APS3-Recipients',
    'APS3-Recipients-MailboxSim',
    'APS3-AttachmentsSize-Bytes'
  ], target('ses'), 'ap-south-1');
  assert.ok(result.regional.includes('APS3-Recipients'));
  assert.ok(!result.regional.includes('APS3-Recipients-MailboxSim'));
  assert.match(result.note, /pricingPlans filter/);
});

test('attribute inspection includes only attributes actually returned by DescribeServices', () => {
  const actual = ['location', 'pricingPlans', 'feature', 'usagetype'];
  assert.deepEqual(selectInspectAttributes(actual, target('ses')), ['location', 'pricingPlans', 'feature']);
});
