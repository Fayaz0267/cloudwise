export const PRICING_REGION = 'ap-south-1';
export const PRICING_LOCATION = 'Asia Pacific (Mumbai)';

// The Price List API endpoint is independent of the product/workload Region.
// us-east-1 is allowed by the AWS project-account RegionFloor guardrail.
export function getPricingApiRegion(env = process.env) {
  return env.AWS_PRICING_API_REGION || 'us-east-1';
}

// Match the verified AWS Price List Query API fields for a specific workload Region and usage type.
export function buildPriceListFilters(regionCode, usageType) {
  return [
    { Type: 'TERM_MATCH', Field: 'regionCode', Value: regionCode },
    { Type: 'TERM_MATCH', Field: 'usagetype', Value: usageType }
  ];
}

// CloudFront prices are associated with edge/traffic geography, not just the
// application's AWS Region. Definition-specific attributes keep those SKUs
// precise while regional services retain regionCode + usageType filtering.
export function buildRateFilters(regionCode, usageType, definition = {}) {
  const filters = [];
  if (definition.regionFilter !== false) {
    filters.push({ Type: 'TERM_MATCH', Field: 'regionCode', Value: regionCode });
  }
  filters.push({ Type: 'TERM_MATCH', Field: 'usagetype', Value: usageType });
  for (const [field, value] of Object.entries(definition.requiredAttributes || {})) {
    filters.push({ Type: 'TERM_MATCH', Field: field, Value: String(value) });
  }
  return filters;
}

export const COST_SCENARIOS = {
  low: {
    label: 'Prototype',
    monthlyApiRequests: 1_000,
    lambdaDurationMs: 200,
    lambdaMemoryMb: 256,
    databaseReadsPerRequest: 2,
    databaseWritesPerRequest: 0.25,
    databaseStorageGb: 1,
    uploadStorageGb: 1,
    frontendStorageGb: 0.05,
    scheduledInvocationsPerMonth: 100,
    monthlyActiveUsers: 100,
    notificationPublishesPerMonth: 100,
    snsAveragePayloadKb: 1,
    snsSubscriptionsPerPublish: 1,
    monthlyEmailRecipients: 100,
    cloudFrontHttpsRequests: 5_000,
    cloudFrontAverageResponseKb: 40,
    cloudFrontOutboundGb: 0.2
  },
  medium: {
    label: 'Small launch',
    monthlyApiRequests: 25_000,
    lambdaDurationMs: 250,
    lambdaMemoryMb: 256,
    databaseReadsPerRequest: 2,
    databaseWritesPerRequest: 0.35,
    databaseStorageGb: 10,
    uploadStorageGb: 10,
    frontendStorageGb: 0.2,
    scheduledInvocationsPerMonth: 2_500,
    monthlyActiveUsers: 2_500,
    notificationPublishesPerMonth: 2_500,
    snsAveragePayloadKb: 1,
    snsSubscriptionsPerPublish: 1,
    monthlyEmailRecipients: 2_500,
    cloudFrontHttpsRequests: 125_000,
    cloudFrontAverageResponseKb: 40,
    cloudFrontOutboundGb: 5
  },
  growth: {
    label: 'Growing app',
    monthlyApiRequests: 250_000,
    lambdaDurationMs: 300,
    lambdaMemoryMb: 512,
    databaseReadsPerRequest: 2.5,
    databaseWritesPerRequest: 0.5,
    databaseStorageGb: 100,
    uploadStorageGb: 100,
    frontendStorageGb: 0.5,
    scheduledInvocationsPerMonth: 25_000,
    monthlyActiveUsers: 25_000,
    notificationPublishesPerMonth: 25_000,
    snsAveragePayloadKb: 1,
    snsSubscriptionsPerPublish: 1,
    monthlyEmailRecipients: 25_000,
    cloudFrontHttpsRequests: 1_250_000,
    cloudFrontAverageResponseKb: 40,
    cloudFrontOutboundGb: 50
  }
};

export const PRICED_COMPONENTS = {
  apigateway: { name: 'API Gateway HTTP API requests', requiredRates: ['apiGatewayHttpRequest'] },
  lambda: { name: 'AWS Lambda', requiredRates: ['lambdaRequest', 'lambdaCompute'] },
  dynamodb: { name: 'Amazon DynamoDB', requiredRates: ['dynamoRead', 'dynamoWrite', 'dynamoStorage'] },
  s3: { name: 'Amazon S3 Standard storage', requiredRates: ['s3Storage'] },
  cloudfront: { name: 'Amazon CloudFront', requiredRates: ['cloudfrontHttpsRequest', 'cloudfrontOutboundData'] },
  sns: { name: 'Amazon SNS', requiredRates: [] }, // Selected topic/endpoint determine the exact rate keys.
  ses: { name: 'Amazon SES', requiredRates: [] }
};

export const RATE_DEFINITIONS = {
  lambdaRequest: {
    serviceCode: 'AWSLambda',
    usageTypeCandidates: ['APS3-Request', 'APS3-Request-ARM'],
    expectedProductFamily: null,
    title: 'Lambda requests'
  },
  lambdaCompute: {
    serviceCode: 'AWSLambda',
    usageTypeCandidates: ['APS3-Lambda-GB-Second', 'APS3-Lambda-GB-Second-ARM'],
    expectedProductFamily: null,
    title: 'Lambda compute duration'
  },
  apiGatewayHttpRequest: {
    serviceCode: 'AmazonApiGateway',
    usageTypeCandidates: ['APS3-ApiGatewayHttpRequest'],
    expectedProductFamily: 'API Calls',
    title: 'API Gateway HTTP API requests'
  },
  dynamoRead: {
    serviceCode: 'AmazonDynamoDB',
    usageTypeCandidates: ['APS3-ReadRequestUnits'],
    expectedProductFamily: 'Amazon DynamoDB PayPerRequest Throughput',
    title: 'DynamoDB read request units'
  },
  dynamoWrite: {
    serviceCode: 'AmazonDynamoDB',
    usageTypeCandidates: ['APS3-WriteRequestUnits'],
    expectedProductFamily: 'Amazon DynamoDB PayPerRequest Throughput',
    title: 'DynamoDB write request units'
  },
  dynamoStorage: {
    serviceCode: 'AmazonDynamoDB',
    usageTypeCandidates: ['APS3-TimedStorage-ByteHrs'],
    expectedProductFamily: 'Database Storage',
    title: 'DynamoDB table storage'
  },
  s3Storage: {
    serviceCode: 'AmazonS3',
    usageTypeCandidates: ['APS3-TimedStorage-ByteHrs'],
    expectedProductFamily: 'Storage',
    title: 'S3 Standard storage'
  },
  cognitoUserPoolMau: {
    serviceCode: 'AmazonCognito',
    usageTypeCandidates: ['APS3-CognitoUserPoolsMAU'],
    expectedProductFamily: 'User Pool MAU',
    requiredAttributes: { operation: 'CognitoUserPoolsOperation' },
    title: 'Cognito User Pool monthly active users'
  },
  snsApiRequest: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-Requests-Tier1'],
    expectedProductFamily: 'API Request',
    requiredAttributes: { group: 'SNS-Requests-Tier1' },
    title: 'SNS Standard API requests'
  },
  snsFifoApiRequest: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-F-Request-Tier1'],
    expectedProductFamily: null,
    requiredAttributes: { group: 'SNS-FIFO-Requests' },
    title: 'SNS FIFO API requests'
  },
  snsDeliveryLambda: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-DeliveryAttempts-LAMBDA'],
    expectedProductFamily: 'Message Delivery',
    requiredAttributes: { endpointType: 'AWS Lambda' },
    title: 'SNS delivery to Lambda'
  },
  snsDeliveryHttp: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-DeliveryAttempts-HTTP'],
    expectedProductFamily: 'Message Delivery',
    requiredAttributes: { endpointType: 'HTTP' },
    title: 'SNS HTTP/HTTPS notification deliveries'
  },
  snsDeliverySqs: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-DeliveryAttempts-SQS'],
    expectedProductFamily: 'Message Delivery',
    requiredAttributes: { endpointType: 'Amazon SQS' },
    title: 'SNS delivery to SQS'
  },
  snsDeliveryApns: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-DeliveryAttempts-APNS'],
    expectedProductFamily: 'Message Delivery',
    requiredAttributes: { endpointType: 'Apple Push Notification Service (APNS) - iOS' },
    title: 'SNS Apple push notifications'
  },
  snsDeliveryGcm: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-DeliveryAttempts-GCM'],
    expectedProductFamily: 'Message Delivery',
    requiredAttributes: { endpointType: 'Google Cloud Messaging for Android (GCM)' },
    title: 'SNS Android push notifications'
  },
  snsDeliverySmtp: {
    serviceCode: 'AmazonSNS',
    usageTypeCandidates: ['APS3-DeliveryAttempts-SMTP'],
    expectedProductFamily: 'Message Delivery',
    requiredAttributes: { endpointType: 'SMTP' },
    title: 'SNS email/SMTP notification deliveries'
  },
  cloudfrontHttpsRequest: {
    serviceCode: 'AmazonCloudFront',
    usageTypeCandidates: ['AP-Requests-Tier2-HTTPS'],
    expectedProductFamily: 'Request',
    expectedLocation: 'Asia Pacific',
    regionFilter: false,
    requiredAttributes: { locationType: 'AWS Edge Location', requestType: 'CloudFront-Request-Tier2' },
    title: 'CloudFront HTTPS requests'
  },
  cloudfrontOutboundData: {
    serviceCode: 'AmazonCloudFront',
    usageTypeCandidates: ['AP-DataTransfer-Out-Bytes'],
    expectedProductFamily: 'Data Transfer',
    expectedLocation: null,
    regionFilter: false,
    requiredAttributes: { transferType: 'CloudFront Outbound', fromLocation: 'Asia Pacific', toLocation: 'External' },
    title: 'CloudFront Asia Pacific data transfer out'
  },
  sesEssentialsOutbound: {
    serviceCode: 'AmazonSES',
    usageTypeCandidates: ['APS3-Essentials-Outbound-Email'],
    expectedLocation: PRICING_LOCATION,
    requiredAttributes: { pricingPlans: 'Essentials', feature: 'Outbound-Email', operation: 'Send' },
    title: 'SES Essentials outbound email'
  },
  sesProOutbound: {
    serviceCode: 'AmazonSES',
    usageTypeCandidates: ['APS3-Pro-Outbound-Email'],
    expectedLocation: PRICING_LOCATION,
    requiredAttributes: { pricingPlans: 'Pro', feature: 'Outbound-Email', operation: 'Send' },
    title: 'SES Pro outbound email'
  },
  sesEnterpriseOutbound: {
    serviceCode: 'AmazonSES',
    usageTypeCandidates: ['APS3-Enterprise-Outbound-Email'],
    expectedLocation: PRICING_LOCATION,
    requiredAttributes: { pricingPlans: 'Enterprise', feature: 'Outbound-Email', operation: 'Send' },
    title: 'SES Enterprise outbound email'
  }
};


// AWS SES pricing page fixed account/Region plan fees. Essentials has no
// monthly plan fee; Pro and Enterprise add these fixed charges to per-email
// usage. Verified 2026-12-04; outbound email rates still come from Price List.
export const SES_PLAN_MONTHLY_FEES_USD = Object.freeze({
  Essentials: 0,
  Pro: 105,
  Enterprise: 500
});

const SERVICE_NAMES = {
  cloudfront: 'Amazon CloudFront',
  cognito: 'Amazon Cognito',
  bedrock: 'Amazon Bedrock',
  scheduler: 'EventBridge Scheduler',
  eventbridge: 'Amazon EventBridge',
  sns: 'Amazon SNS',
  ses: 'Amazon SES',
  sqs: 'Amazon SQS',
  rds: 'Amazon RDS',
  stepfunctions: 'AWS Step Functions',
  ecs: 'Amazon ECS on AWS Fargate',
  ecr: 'Amazon Elastic Container Registry',
  elasticache: 'Amazon ElastiCache',
  opensearch: 'Amazon OpenSearch Service'
};

const roundCurrency = value => Math.round((value + Number.EPSILON) * 1e12) / 1e12;
const finiteNumber = value => Number.isFinite(Number(value)) ? Number(value) : 0;

export function parsePriceListProduct(raw) {
  let document;
  try {
    // AWS SDK for JavaScript's Pricing protocol can deserialize PriceList
    // entries as boxed String objects (with deserializeJSON/toJSON helpers),
    // rather than primitive strings. Normalize both forms before parsing.
    const isBoxedString = raw instanceof String || Object.prototype.toString.call(raw) === '[object String]';
    const normalized = isBoxedString ? String(raw) : raw;
    document = typeof normalized === 'string' ? JSON.parse(normalized) : normalized;
  } catch {
    return null;
  }
  if (!document || typeof document !== 'object') return null;
  const product = document.product || document;
  const attributes = product.attributes || {};
  const sku = product.sku || document.sku;
  const onDemandTerms = document.terms?.OnDemand;
  if (!sku || !onDemandTerms) return null;

  const terms = Object.values(onDemandTerms);
  const tiers = [];
  let effectiveDate = null;
  for (const term of terms) {
    effectiveDate ||= term.effectiveDate || null;
    for (const dimension of Object.values(term.priceDimensions || {})) {
      const rate = Number(dimension.pricePerUnit?.USD);
      if (!Number.isFinite(rate)) continue;
      tiers.push({
        beginRange: dimension.beginRange ?? '0',
        endRange: dimension.endRange ?? 'Inf',
        unit: dimension.unit || '',
        rateUsd: rate,
        // Preserve AWS's original decimal string for accurate display and audit.
        rateUsdText: String(dimension.pricePerUnit?.USD ?? rate),
        description: dimension.description || ''
      });
    }
  }
  if (!tiers.length) return null;
  tiers.sort((a, b) => finiteNumber(a.beginRange) - finiteNumber(b.beginRange));
  return {
    sku,
    serviceCode: document.serviceCode || attributes.servicecode || '',
    productFamily: product.productFamily || '',
    attributes,
    usageType: attributes.usagetype || '',
    location: attributes.location || '',
    currency: 'USD',
    effectiveDate,
    publicationDate: document.publicationDate || null,
    tiers,
    source: 'AWS Price List Query API'
  };
}

export function selectPriceRate(rawProducts, definition, expectedLocation) {
  const desiredLocation = expectedLocation !== undefined
    ? expectedLocation
    : Object.hasOwn(definition, 'expectedLocation') ? definition.expectedLocation : PRICING_LOCATION;
  const parsed = (rawProducts || []).map(parsePriceListProduct).filter(Boolean);
  const candidates = parsed.filter(rate => {
    if (desiredLocation && rate.location && rate.location !== desiredLocation) return false;
    if (definition.expectedProductFamily && rate.productFamily !== definition.expectedProductFamily) return false;
    for (const [key, expected] of Object.entries(definition.requiredAttributes || {})) {
      if (String(rate.attributes?.[key] ?? '') !== String(expected)) return false;
    }
    return true;
  });
  if (!candidates.length) return null;

  const score = rate => {
    let value = 0;
    const attrs = rate.attributes || {};
    if (desiredLocation && attrs.location === desiredLocation) value += 20;
    if (definition.expectedProductFamily && rate.productFamily === definition.expectedProductFamily) value += 20;
    const architecture = String(attrs.architecture || '').toLowerCase();
    if (architecture.includes('arm')) value -= 3;
    if (architecture.includes('x86')) value += 3;
    const operatingSystem = String(attrs.operatingSystem || '').toLowerCase();
    if (operatingSystem && !operatingSystem.includes('linux')) value -= 10;
    const preinstalled = String(attrs.preInstalledSw || '').toLowerCase();
    if (preinstalled && preinstalled !== 'na' && preinstalled !== 'none') value -= 10;
    return value;
  };
  candidates.sort((a, b) => score(b) - score(a));
  const chosen = candidates[0];
  return {
    ...chosen,
    unit: chosen.tiers[0]?.unit || '',
    ratePerUnit: chosen.tiers[0]?.rateUsd ?? null,
    ratePerUnitText: chosen.tiers[0]?.rateUsdText ?? String(chosen.tiers[0]?.rateUsd ?? ''),
    description: chosen.tiers[0]?.description || ''
  };
}

export function unitMultiplier(unit = '') {
  const normalized = String(unit).toLowerCase().replace(/,/g, ' ');
  if (/\b(?:1\s*m|million)\b/.test(normalized)) return 1_000_000;
  if (/\b(?:1\s*k|1000)\b/.test(normalized)) return 1_000;
  return 1;
}

export function quantityForPriceUnit(quantity, measure, unit = '') {
  const safeQuantity = Math.max(0, finiteNumber(quantity));
  const normalized = String(unit).toLowerCase();
  let converted = safeQuantity;
  if (measure === 'GB_MONTH' && /gb\s*[- ]?hours?|gb-hrs?/.test(normalized)) converted *= 730;
  if (measure === 'GB_MONTH' && /byte\s*[- ]?hours?|bytehrs?/.test(normalized)) converted *= 1024 ** 3 * 730;
  return converted / unitMultiplier(unit);
}

export function calculateTieredCost(rate, quantityInRateUnits) {
  if (!rate || !Array.isArray(rate.tiers) || !rate.tiers.length) return null;
  const quantity = Math.max(0, finiteNumber(quantityInRateUnits));
  if (quantity === 0) return 0;
  const tiers = [...rate.tiers].sort((a, b) => finiteNumber(a.beginRange) - finiteNumber(b.beginRange));
  let total = 0;
  for (const tier of tiers) {
    const start = Math.max(0, finiteNumber(tier.beginRange));
    const end = String(tier.endRange).toLowerCase() === 'inf' ? Number.POSITIVE_INFINITY : finiteNumber(tier.endRange);
    const unitsInTier = Math.max(0, Math.min(quantity, end) - start);
    if (unitsInTier > 0) total += unitsInTier * finiteNumber(tier.rateUsd);
    if (quantity <= end) break;
  }
  return roundCurrency(total);
}

function hasService(plan, service) {
  return (plan?.nodes || []).some(node => node.service === service);
}

function nodeText(node) {
  return `${node.id || ''} ${node.name || ''} ${node.displayName || ''} ${node.role || ''} ${node.detail || ''} ${node.description || ''}`.toLowerCase();
}

function lineItem({ title, service, rate, quantity, measure, displayUnit }) {
  if (!rate) return null;
  const quantityInRateUnits = quantityForPriceUnit(quantity, measure, rate.unit);
  const amount = calculateTieredCost(rate, quantityInRateUnits);
  if (amount === null) return null;
  return {
    title,
    service,
    quantity: roundCurrency(quantity),
    quantityUnit: displayUnit,
    rateUnit: rate.unit,
    ratePerUnit: rate.ratePerUnit,
    ratePerUnitText: rate.ratePerUnitText ?? String(rate.ratePerUnit ?? ''),
    rateTiers: (rate.tiers || []).map(tier => ({
      beginRange: tier.beginRange,
      endRange: tier.endRange,
      rateUsd: tier.rateUsd,
      rateUsdText: tier.rateUsdText ?? String(tier.rateUsd),
      unit: tier.unit
    })),
    amountUsd: amount,
    sku: rate.sku,
    usageType: rate.usageType,
    productFamily: rate.productFamily,
    effectiveDate: rate.effectiveDate,
    publicationDate: rate.publicationDate || null,
    source: rate.source,
    description: rate.description
  };
}

function serviceDisplay(service) {
  return SERVICE_NAMES[service] || service;
}

const SNS_ENDPOINT_RATE_KEYS = {
  lambda: 'snsDeliveryLambda',
  http: 'snsDeliveryHttp',
  sqs: 'snsDeliverySqs',
  apns: 'snsDeliveryApns',
  gcm: 'snsDeliveryGcm',
  smtp: 'snsDeliverySmtp'
};

export function resolveSnsEndpoint(plan = {}) {
  const raw = plan.snsEndpoint
    || plan.pricingAssumptions?.snsEndpoint
    || '';
  const value = String(raw).trim().toLowerCase();
  if (!value) return '';
  if (value.includes('sms')) return 'sms';
  if (value.includes('lambda')) return 'lambda';
  if (value.includes('http')) return 'http';
  if (value.includes('sqs')) return 'sqs';
  if (value.includes('apns') || value.includes('apple')) return 'apns';
  if (value.includes('gcm') || value.includes('android')) return 'gcm';
  if (value.includes('smtp') || value.includes('email')) return 'smtp';
  return '';
}


export function resolveSnsTopicType(plan = {}) {
  const raw = plan.snsTopicType || plan.pricingAssumptions?.snsTopicType || '';
  const value = String(raw).trim().toLowerCase();
  if (value === 'standard' || value === 'fifo') return value;
  return '';
}

export function resolveSesPlan(plan = {}) {
  const raw = plan.sesPricingPlan
    || plan.pricingAssumptions?.sesPricingPlan
    || '';
  const value = String(raw).trim().toLowerCase();
  if (value === 'essentials' || value === 'pro' || value === 'enterprise') {
    return value[0].toUpperCase() + value.slice(1);
  }
  return '';
}

export function getRequiredPricingRateKeys(plan = {}) {
  const services = new Set((plan.nodes || []).map(node => node.service).filter(Boolean));
  const keys = new Set();
  if (services.has('apigateway')) keys.add('apiGatewayHttpRequest');
  if (services.has('lambda')) { keys.add('lambdaRequest'); keys.add('lambdaCompute'); }
  if (services.has('dynamodb')) { keys.add('dynamoRead'); keys.add('dynamoWrite'); keys.add('dynamoStorage'); }
  if (services.has('s3')) keys.add('s3Storage');
  if (services.has('cloudfront')) { keys.add('cloudfrontHttpsRequest'); keys.add('cloudfrontOutboundData'); }
  // Cognito is intentionally not fetched into the estimate yet: the inspected
  // generic User Pool MAU SKU does not uniquely encode the current Lite,
  // Essentials or Plus plan and its account-wide free-tier treatment.
  if (services.has('sns')) {
    const topicType = resolveSnsTopicType(plan);
    if (topicType === 'standard') keys.add('snsApiRequest');
    if (topicType === 'fifo') keys.add('snsFifoApiRequest');
    const endpoint = resolveSnsEndpoint(plan);
    if (topicType === 'standard' && endpoint && SNS_ENDPOINT_RATE_KEYS[endpoint]) {
      keys.add(SNS_ENDPOINT_RATE_KEYS[endpoint]);
    }
  }
  if (services.has('ses')) {
    const sesPlan = resolveSesPlan(plan);
    if (sesPlan) keys.add(`ses${sesPlan}Outbound`);
  }
  return [...keys];
}

export function calculateStandardSnsBillableChunks(messageCount, averagePayloadKb = 1) {
  const count = Math.max(0, finiteNumber(messageCount));
  const payloadKb = Math.max(0, finiteNumber(averagePayloadKb));
  const chunksPerMessage = Math.max(1, Math.ceil(payloadKb / 64));
  return count * chunksPerMessage;
}

function fixedMonthlyCharge({ title, service, amountUsd, source, description }) {
  const amount = roundCurrency(amountUsd);
  return {
    title,
    service,
    quantity: 1,
    quantityUnit: 'account / Region / month',
    rateUnit: 'account / Region / month',
    ratePerUnit: amount,
    ratePerUnitText: String(amountUsd),
    rateTiers: [],
    amountUsd: amount,
    sku: null,
    usageType: null,
    productFamily: 'Fixed monthly plan fee',
    effectiveDate: null,
    source,
    description
  };
}

function buildScenarioEstimate(plan, scenarioKey, rateBook, region, retrievedAt) {
  const profile = COST_SCENARIOS[scenarioKey];
  const nodes = plan.nodes || [];
  const services = [...new Set(nodes.map(node => node.service).filter(Boolean))];
  const rows = [];
  const missingComponents = [];
  const addMissing = (title, reason) => missingComponents.push({ title, reason });
  const apiRequests = profile.monthlyApiRequests;

  if (services.includes('apigateway')) {
    const row = lineItem({
      title: 'API Gateway HTTP API requests', service: 'apigateway', rate: rateBook.apiGatewayHttpRequest,
      quantity: apiRequests, measure: 'COUNT', displayUnit: 'requests / month'
    });
    if (row) rows.push(row); else addMissing('API Gateway HTTP API requests', 'The Price List Query API did not return a matching Mumbai HTTP API request SKU.');
  }

  if (services.includes('lambda')) {
    const lambdaNodes = nodes.filter(node => node.service === 'lambda');
    const nodeById = new Map(nodes.map(node => [node.id, node]));
    const targetsFrom = sourceService => new Set((plan.edges || [])
      .filter(edge => nodeById.get(edge.source)?.service === sourceService && nodeById.get(edge.target)?.service === 'lambda')
      .map(edge => edge.target));
    const apiLambdaIds = targetsFrom('apigateway');
    const scheduledLambdaIds = targetsFrom('scheduler');
    const knownTriggeredIds = new Set([...apiLambdaIds, ...scheduledLambdaIds]);
    const unmatchedLambdaNodes = lambdaNodes.filter(node => !knownTriggeredIds.has(node.id));
    const apiInvocations = apiRequests * apiLambdaIds.size;
    const scheduledInvocations = profile.scheduledInvocationsPerMonth * scheduledLambdaIds.size;
    const invocations = apiInvocations + scheduledInvocations;

    if (services.includes('apigateway') && apiLambdaIds.size === 0) {
      addMissing('API-triggered Lambda volume', 'No direct API Gateway → Lambda connection was found, so API-triggered Lambda invocation volume is not estimated.');
    }
    if (services.includes('scheduler') && scheduledLambdaIds.size === 0) {
      addMissing('Scheduled Lambda volume', 'No direct EventBridge Scheduler → Lambda connection was found, so scheduled Lambda invocation volume is not estimated.');
    }
    if (unmatchedLambdaNodes.length) {
      addMissing('Other Lambda triggers', `${unmatchedLambdaNodes.length} Lambda function(s) are not directly connected from API Gateway or EventBridge Scheduler. Queue, storage, event and other trigger volumes are outside this release.`);
    }

    if (invocations > 0) {
      const requestRow = lineItem({
        title: 'AWS Lambda invocations', service: 'lambda', rate: rateBook.lambdaRequest,
        quantity: invocations, measure: 'COUNT', displayUnit: 'invocations / month'
      });
      if (requestRow) rows.push(requestRow); else addMissing('AWS Lambda invocations', 'No matching Mumbai Lambda request SKU was returned.');
      const memoryGb = profile.lambdaMemoryMb / 1024;
      const durationSeconds = profile.lambdaDurationMs / 1000;
      const gbSeconds = invocations * memoryGb * durationSeconds;
      const computeRow = lineItem({
        title: 'AWS Lambda compute duration', service: 'lambda', rate: rateBook.lambdaCompute,
        quantity: gbSeconds, measure: 'GB_SECOND', displayUnit: 'GB-seconds / month'
      });
      if (computeRow) rows.push(computeRow); else addMissing('AWS Lambda compute duration', 'No matching Mumbai Lambda GB-second SKU was returned.');
    } else if (!missingComponents.some(item => item.title.includes('Lambda'))) {
      addMissing('AWS Lambda invocations', 'No supported direct API or schedule trigger was identified, so invocation volume is not estimated.');
    }
  }

  if (services.includes('dynamodb')) {
    const reads = apiRequests * profile.databaseReadsPerRequest;
    const writes = apiRequests * profile.databaseWritesPerRequest;
    const readRow = lineItem({ title: 'DynamoDB read request units', service: 'dynamodb', rate: rateBook.dynamoRead, quantity: reads, measure: 'COUNT', displayUnit: 'read request units / month' });
    const writeRow = lineItem({ title: 'DynamoDB write request units', service: 'dynamodb', rate: rateBook.dynamoWrite, quantity: writes, measure: 'COUNT', displayUnit: 'write request units / month' });
    const storageRow = lineItem({ title: 'DynamoDB table storage', service: 'dynamodb', rate: rateBook.dynamoStorage, quantity: profile.databaseStorageGb, measure: 'GB_MONTH', displayUnit: 'GB-month' });
    if (readRow) rows.push(readRow); else addMissing('DynamoDB reads', 'No matching Mumbai on-demand read request-unit SKU was returned.');
    if (writeRow) rows.push(writeRow); else addMissing('DynamoDB writes', 'No matching Mumbai on-demand write request-unit SKU was returned.');
    if (storageRow) rows.push(storageRow); else addMissing('DynamoDB storage', 'No matching Mumbai table-storage SKU was returned.');
  }

  if (services.includes('s3')) {
    const s3Nodes = nodes.filter(node => node.service === 's3');
    const storageGb = s3Nodes.reduce((sum, node) => {
      const text = nodeText(node);
      const isStatic = /static|front.?end|website|asset/i.test(text);
      return sum + (isStatic ? profile.frontendStorageGb : profile.uploadStorageGb);
    }, 0);
    const storageRow = lineItem({ title: 'Amazon S3 Standard storage', service: 's3', rate: rateBook.s3Storage, quantity: storageGb, measure: 'GB_MONTH', displayUnit: 'GB-month' });
    if (storageRow) rows.push(storageRow); else addMissing('Amazon S3 Standard storage', 'No matching Mumbai S3 Standard storage SKU was returned.');
  }

  if (services.includes('cloudfront')) {
    const requestRow = lineItem({
      title: 'CloudFront HTTPS requests', service: 'cloudfront', rate: rateBook.cloudfrontHttpsRequest,
      quantity: profile.cloudFrontHttpsRequests, measure: 'COUNT', displayUnit: 'HTTPS requests / month'
    });
    const transferRow = lineItem({
      title: 'CloudFront Asia Pacific data transfer out', service: 'cloudfront', rate: rateBook.cloudfrontOutboundData,
      quantity: profile.cloudFrontOutboundGb, measure: 'GB', displayUnit: 'GB delivered / month'
    });
    if (requestRow) rows.push(requestRow); else addMissing('CloudFront HTTPS requests', 'No matching Asia Pacific edge HTTPS request SKU was returned.');
    if (transferRow) rows.push(transferRow); else addMissing('CloudFront outbound data transfer', 'No matching Asia Pacific → external CloudFront data-transfer SKU was returned.');
  }

  // Cognito is intentionally not added to the subtotal yet. The generic User
  // Pool MAU catalogue result does not uniquely encode Lite/Essentials/Plus,
  // direct/social versus SAML/OIDC sign-in, or account-wide allowance usage.

  if (services.includes('sns')) {
    const notificationVolume = profile.notificationPublishesPerMonth;
    const topicType = resolveSnsTopicType(plan);
    if (!topicType) {
      addMissing('SNS topic type', 'Choose Standard or FIFO before pricing SNS API requests. Standard and FIFO topics use different pricing dimensions.');
    } else {
      const billableRequests = topicType === 'standard'
        ? calculateStandardSnsBillableChunks(notificationVolume, profile.snsAveragePayloadKb)
        : notificationVolume;
      const apiRateKey = topicType === 'standard' ? 'snsApiRequest' : 'snsFifoApiRequest';
      const apiTitle = topicType === 'standard' ? 'SNS Standard API requests' : 'SNS FIFO publish API requests';
      const apiRow = lineItem({
        title: apiTitle, service: 'sns', rate: rateBook[apiRateKey],
        quantity: billableRequests, measure: 'COUNT', displayUnit: 'billable publish requests / month'
      });
      if (apiRow) rows.push(apiRow);
      else addMissing(apiTitle, `No matching Mumbai SNS ${topicType.toUpperCase()} API request SKU was returned.`);

      if (topicType === 'fifo') {
        addMissing('SNS FIFO subscription messages', 'FIFO pricing also depends on published/subscribed message counts and payload size. The matching subscription-message SKU has not yet been inspected, so it is excluded.');
      } else {
        const endpoint = resolveSnsEndpoint(plan);
        const deliveryRateKey = SNS_ENDPOINT_RATE_KEYS[endpoint];
        if (endpoint === 'sms') {
          addMissing('SNS SMS delivery', 'The inspected SNS SMS SKU only describes dispatch attempts. SMS carrier/country charges and message segmentation are separate and are not included in this release.');
        } else if (!endpoint) {
          addMissing('SNS notification delivery', 'SNS delivery pricing depends on the subscription endpoint. Choose Lambda, HTTP/HTTPS, SQS, APNS, GCM or SMTP in Cost Outlook to include the matching delivery SKU.');
        } else {
          const rate = deliveryRateKey ? rateBook[deliveryRateKey] : null;
          const labels = {
            lambda: 'SNS notifications delivered to Lambda',
            http: 'SNS HTTP/HTTPS notification deliveries',
            sqs: 'SNS notifications delivered to SQS',
            apns: 'SNS Apple push notification deliveries',
            gcm: 'SNS Android push notification deliveries',
            smtp: 'SNS email/SMTP notification deliveries'
          };
          const deliveryMessages = notificationVolume * Math.max(1, finiteNumber(profile.snsSubscriptionsPerPublish || 1));
          const deliveryUnits = calculateStandardSnsBillableChunks(deliveryMessages, profile.snsAveragePayloadKb);
          const deliveryRow = lineItem({
            title: labels[endpoint] || 'SNS notification deliveries', service: 'sns', rate,
            quantity: deliveryUnits, measure: 'COUNT', displayUnit: 'billable notifications / month'
          });
          if (deliveryRow) rows.push(deliveryRow);
          else addMissing('SNS notification delivery', `No matching Mumbai SNS delivery SKU was returned for the selected ${endpoint.toUpperCase()} endpoint.`);
        }
      }
    }
  }

  if (services.includes('ses')) {
    const sesPlan = resolveSesPlan(plan);
    if (!sesPlan) {
      addMissing('Amazon SES outbound email', 'Select the account/Region SES pricing plan (Essentials, Pro or Enterprise) before estimating plan-specific outbound email. CloudWise will not guess the plan.');
    } else {
      const rateKey = `ses${sesPlan}Outbound`;
      const row = lineItem({
        title: `Amazon SES ${sesPlan} outbound email`, service: 'ses', rate: rateBook[rateKey],
        quantity: profile.monthlyEmailRecipients, measure: 'COUNT', displayUnit: 'single-recipient emails / month'
      });
      if (row) rows.push(row);
      else addMissing('Amazon SES outbound email', `No matching Mumbai SES ${sesPlan} outbound-email SKU was returned.`);

      const monthlyFee = SES_PLAN_MONTHLY_FEES_USD[sesPlan] || 0;
      if (monthlyFee > 0) {
        rows.push(fixedMonthlyCharge({
          title: `Amazon SES ${sesPlan} plan fee`,
          service: 'ses',
          amountUsd: monthlyFee,
          source: 'AWS SES pricing page (verified 2026-12-04)',
          description: `Fixed ${sesPlan} fee per AWS account per Region per month.`
        }));
      }
    }
  }

  const supportedServices = new Set(Object.keys(PRICED_COMPONENTS));
  const unpricedServices = services.filter(service => !supportedServices.has(service)).map(service => ({
    service,
    name: serviceDisplay(service),
    reason: service === 'scheduler'
      ? 'EventBridge Scheduler is not yet matched to a verified Price List SKU. AWS currently documents 14 million Scheduler invocations per month as a shared Free Tier allowance; this is shown only as a planning note, not included in the subtotal.'
      : service === 'cognito'
        ? 'Cognito is excluded: the generic User Pool MAU SKU does not uniquely resolve Lite, Essentials or Plus plan pricing, sign-in method, or shared account/organization Free Tier usage.'
        : service === 'sns'
          ? 'SNS requires an explicit Standard/FIFO topic selection; Standard delivery also requires an explicit endpoint. FIFO subscription-message and payload charges and SMS carrier fees are not fully modelled.'
          : service === 'ses'
            ? 'SES requires an explicit account/Region plan selection. Attachment data, dedicated IP and other add-ons are excluded.'
            : 'Pricing for this service is not included in this release.'
  }));
  const knownSubtotalUsd = roundCurrency(rows.reduce((sum, row) => sum + row.amountUsd, 0));
  const anyMeasured = rows.length > 0;

  return {
    scenario: scenarioKey,
    label: profile.label,
    region,
    currency: 'USD',
    status: anyMeasured ? 'partial' : 'no-rates',
    knownSubtotalUsd: anyMeasured ? knownSubtotalUsd : null,
    pricedLineItemCount: rows.length,
    lineItems: rows,
    unpricedServices,
    missingComponents,
    assumptions: [
      `${profile.monthlyApiRequests.toLocaleString('en-US')} API requests per month.`,
      ...(services.includes('lambda') ? [`Lambda average duration ${profile.lambdaDurationMs} ms at ${profile.lambdaMemoryMb} MB; the same average is applied to Lambda functions directly connected from API Gateway or EventBridge Scheduler. Each direct API Gateway → Lambda path is assumed to receive one invocation per API request.`] : []),
      ...(services.includes('dynamodb') ? [`DynamoDB assumes the Standard table class with on-demand capacity, ${profile.databaseReadsPerRequest} read request units and ${profile.databaseWritesPerRequest} write request units per API request; item size, transaction type and read consistency can change actual units.`, `DynamoDB stored data: ${profile.databaseStorageGb} GB.`] : []),
      ...(services.includes('s3') ? [`S3 Standard stored data: ${profile.uploadStorageGb} GB per upload bucket and ${profile.frontendStorageGb} GB per static-asset bucket.`] : []),
      ...(services.includes('cognito') ? [`Cognito assumes ${profile.monthlyActiveUsers.toLocaleString('en-US')} MAUs for workload sizing, but its cost is excluded until the current Lite/Essentials/Plus plan, sign-in method and account/organization free-tier eligibility can be matched to a verified rate.`] : []),
      ...(services.includes('cloudfront') ? [`CloudFront assumes ${profile.cloudFrontHttpsRequests.toLocaleString('en-US')} HTTPS edge requests (${(profile.cloudFrontHttpsRequests / profile.monthlyApiRequests).toFixed(1)} per API request), an average ${profile.cloudFrontAverageResponseKb} KB viewer response, and ${profile.cloudFrontOutboundGb} decimal GB delivered to viewers. Asia Pacific viewer/edge geography is assumed. Actual costs depend on viewer geography, cache behaviour and traffic mix.`] : []),
      ...(services.includes('sns') ? [`SNS assumes ${profile.notificationPublishesPerMonth.toLocaleString('en-US')} publish events/month, an average ${profile.snsAveragePayloadKb} KB payload, and ${profile.snsSubscriptionsPerPublish} subscription delivery per publish. Standard publish requests and non-SMS deliveries are billed per 64 KB chunk (SMS delivery is excluded); FIFO publish requests assume one message per publish no larger than 256 KB, while FIFO subscription-message and payload-data charges are excluded. The topic type and (for Standard) delivery endpoint must be explicitly selected.`] : []),
      ...(services.includes('ses') ? [`SES assumes one recipient per outbound email and ${profile.monthlyEmailRecipients.toLocaleString('en-US')} emails/month after the Essentials, Pro or Enterprise plan is explicitly selected. Pro and Enterprise fixed monthly account/Region fees are added separately from the AWS SES pricing page; attachment data charges and other SES add-ons are excluded.`] : []),
      ...(services.includes('apigateway') ? ['API Gateway is modelled as an HTTP API, not REST API or WebSocket API.'] : []),
      'AWS Price List tier dimensions are applied exactly as returned, including any zero-priced tiers present in the published SKU. A zero-priced catalogue tier is distinct from individual Free Tier eligibility and account-specific credits or promotional benefits.',
      'Account-specific Free Tier benefits not represented in the returned SKU, promotional credits, private discounts, Savings Plans, taxes and support charges are not applied.'
    ],
    notIncluded: [
      'EventBridge Scheduler invocation charges are not in the Price List subtotal; AWS currently documents a shared allowance of 14 million invocations/month, which may be consumed by other schedules in any Region.',
      'CloudFront origin fetch/transfer, invalidations, Functions, Origin Shield and non-Asia-Pacific viewer traffic.',
      'S3 PUT/GET request charges, retrieval charges, replication and S3 data transfer.',
      'SNS SMS carrier/country charges and message segmentation; SNS FIFO subscription-message and payload-data charges; delivery endpoints other than the selected endpoint; and API operations beyond the assumed publish requests.',
      'Cognito Lite/Essentials/Plus plan-specific pricing and sign-in-method/account-wide Free Tier treatment; Advanced Security Features, MFA SMS and verification email.',
      'SES attachment data transfer, dedicated IP, validation, deliverability, receive-mail and other plan-specific add-ons. Essentials/Pro/Enterprise monthly plan fees are included only when the plan is explicitly selected; Pro/Enterprise fixed fees are sourced from the AWS SES pricing page.',
      'Bedrock token usage, SQS, EventBridge event buses, RDS, CloudWatch logs/metrics, backups, Account-specific Free Tier eligibility and promotional credits, discounts, taxes and support.'
    ],
    retrievedAt
  };
}

export function buildPricingEstimate({ plan, rateBook, region = PRICING_REGION, retrievedAt = new Date().toISOString() }) {
  if (!plan || !Array.isArray(plan.nodes) || !plan.nodes.length) {
    throw new Error('A generated architecture with at least one service is required for pricing.');
  }
  const services = [...new Set(plan.nodes.map(node => node.service).filter(Boolean))];
  const requiredRateKeys = new Set(getRequiredPricingRateKeys(plan));

  const pricedRateCount = [...requiredRateKeys].filter(key => rateBook?.[key]).length;
  const estimates = Object.fromEntries(Object.keys(COST_SCENARIOS).map(key => [
    key,
    buildScenarioEstimate(plan, key, rateBook || {}, region, retrievedAt)
  ]));
  const allLineItems = Object.values(estimates).flatMap(estimate => estimate.lineItems || []);
  const pricingSources = [...new Set(allLineItems.map(item => item.source).filter(Boolean))];
  return {
    pricingSource: 'AWS Price List Query API',
    pricingSources,
    pricingLocation: PRICING_LOCATION,
    region,
    currency: 'USD',
    retrievedAt,
    rateCacheTtlHours: 6,
    status: pricedRateCount > 0 ? 'partial' : 'no-rates',
    pricedRateCount,
    requestedRateCount: requiredRateKeys.size,
    servicesInArchitecture: services,
    estimates,
    rateDetails: Object.fromEntries([...requiredRateKeys].map(key => [key, rateBook?.[key] || null]))
  };
}
