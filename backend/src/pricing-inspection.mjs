export const TARGETED_PRICE_QUERIES = [
  {
    id: 'cognito-user-pools-mau',
    label: 'Cognito User Pools MAU (all catalogue plan variants)',
    serviceCode: 'AmazonCognito',
    usageType: 'APS3-CognitoUserPoolsMAU',
    scope: 'regional',
    note: 'Inspect pricingPlans and productFamily. Do not assume a Lite, Essentials or Plus plan from the usage type alone.'
  },
  {
    id: 'sns-standard-api-requests',
    label: 'SNS Standard API requests',
    serviceCode: 'AmazonSNS',
    usageType: 'APS3-Requests-Tier1',
    scope: 'regional',
    note: 'API request pricing only; message delivery is a separate endpoint-specific dimension.'
  },
  {
    id: 'sns-fifo-api-requests',
    label: 'SNS FIFO API requests',
    serviceCode: 'AmazonSNS',
    usageType: 'APS3-F-Request-Tier1',
    scope: 'regional',
    note: 'Only use if the architecture explicitly selects an SNS FIFO topic.'
  },
  ...['LAMBDA', 'HTTP', 'SQS', 'SMS', 'APNS', 'GCM', 'SMTP'].map(endpoint => ({
    id: `sns-delivery-${endpoint.toLowerCase()}`,
    label: `SNS delivery attempts — ${endpoint}`,
    serviceCode: 'AmazonSNS',
    usageType: `APS3-DeliveryAttempts-${endpoint}`,
    scope: 'regional',
    note: `Only apply when the actual SNS subscription endpoint is ${endpoint}. SMS delivery may have separate carrier/country charges.`
  })),
  {
    id: 'ses-recipients-standard',
    label: 'SES standard recipients',
    serviceCode: 'AmazonSES',
    usageType: 'APS3-Recipients',
    scope: 'regional',
    note: 'Inspect feature, recipient, origin and productFamily before treating this as outbound email volume.'
  },
  ...['Essentials', 'Pro', 'Enterprise'].map(plan => ({
    id: `ses-${plan.toLowerCase()}-outbound-email`,
    label: `SES ${plan} outbound email`,
    serviceCode: 'AmazonSES',
    usageType: `APS3-${plan}-Outbound-Email`,
    scope: 'regional-plan',
    note: `Plan-specific product. Do not select ${plan} unless the account/user explicitly chooses that SES plan.`
  })),
  ...['AP-Requests-Tier1', 'AP-Requests-Tier2-HTTPS'].map(usageType => ({
    id: `cloudfront-${usageType.toLowerCase()}`,
    label: `CloudFront requests — ${usageType}`,
    serviceCode: 'AmazonCloudFront',
    usageType,
    scope: 'global-edge',
    note: 'Global edge pricing: inspect location, locationType and requestType. Do not filter by the workload Region.'
  })),
  ...['AP-DataTransfer-Out-Bytes', 'AP-DataTransfer-Out-OBytes'].map(usageType => ({
    id: `cloudfront-${usageType.toLowerCase()}`,
    label: `CloudFront data transfer — ${usageType}`,
    serviceCode: 'AmazonCloudFront',
    usageType,
    scope: 'global-edge',
    note: 'Requires traffic geography and data-transfer assumptions. Inspect fromLocation, toLocation, transferType and location.'
  }))
];

export function buildInspectionFilters(query, workloadRegion = 'ap-south-1') {
  const filters = [{ Type: 'TERM_MATCH', Field: 'usagetype', Value: query.usageType }];
  if (query.scope !== 'global-edge') {
    filters.unshift({ Type: 'TERM_MATCH', Field: 'regionCode', Value: workloadRegion });
  }
  return filters;
}

export function findEventBridgeServiceCandidates(services = []) {
  return (Array.isArray(services) ? services : [])
    .filter(item => /cloudwatch|eventbridge|scheduler/i.test(item.ServiceCode || ''))
    .map(item => ({
      serviceCode: item.ServiceCode,
      attributeNames: Array.isArray(item.AttributeNames) ? item.AttributeNames : []
    }))
    .sort((a, b) => a.serviceCode.localeCompare(b.serviceCode));
}

export function extractProductSummary(raw) {
  let document;
  try {
    const boxed = raw instanceof String || Object.prototype.toString.call(raw) === '[object String]';
    const normalized = boxed ? String(raw) : raw;
    document = typeof normalized === 'string' ? JSON.parse(normalized) : normalized;
  } catch {
    return null;
  }
  if (!document || typeof document !== 'object') return null;

  const product = document.product || {};
  const attributes = product.attributes || {};
  const tiers = [];
  for (const term of Object.values(document.terms?.OnDemand || {})) {
    for (const dimension of Object.values(term.priceDimensions || {})) {
      tiers.push({
        beginRange: dimension.beginRange ?? '0',
        endRange: dimension.endRange ?? 'Inf',
        unit: dimension.unit || '',
        usd: String(dimension.pricePerUnit?.USD ?? ''),
        description: dimension.description || ''
      });
    }
  }
  tiers.sort((a, b) => Number(a.beginRange) - Number(b.beginRange));

  return {
    sku: product.sku || '',
    productFamily: product.productFamily || '',
    serviceCode: document.serviceCode || attributes.servicecode || '',
    attributes,
    effectiveDates: [...new Set(Object.values(document.terms?.OnDemand || {}).map(term => term.effectiveDate).filter(Boolean))],
    publicationDate: document.publicationDate || null,
    tiers
  };
}
