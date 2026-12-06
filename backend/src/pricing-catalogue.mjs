const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const PRICING_CATALOGUE_TARGETS = [
  {
    id: 'cloudfront',
    label: 'Amazon CloudFront',
    serviceCodeCandidates: ['AmazonCloudFront'],
    serviceCodePattern: /cloudfront/i,
    pricingScope: 'global-edge',
    usagePattern: /(request|data.?transfer|bytes|https?|origin.?shield|lambda.?edge)/i,
    excludeUsagePattern: null,
    attributesToInspect: ['productFamily', 'location', 'locationType', 'transferType', 'fromLocation', 'toLocation', 'group', 'groupDescription']
  },
  {
    id: 'cognito',
    label: 'Amazon Cognito User Pools',
    serviceCodeCandidates: ['AmazonCognito'],
    serviceCodePattern: /cognito(?!sync)/i,
    pricingScope: 'regional',
    usagePattern: /(CognitoUserPoolsMAU|CognitoASFMAU|CognitoEnterpriseMAU|Cognito.*M2M|Cognito.*Request)/i,
    excludeUsagePattern: /CognitoSync/i,
    attributesToInspect: ['productFamily', 'location', 'operation', 'pricingPlans', 'feature']
  },
  {
    id: 'eventbridgeScheduler',
    label: 'Amazon EventBridge Scheduler',
    // Scheduler invocation products are catalogued under Amazon CloudWatch Events.
    serviceCodeCandidates: ['AmazonCloudWatchEvents', 'AmazonEventBridge'],
    serviceCodePattern: /(cloudwatchevents|eventbridge)/i,
    pricingScope: 'regional',
    usagePattern: /(schedul|scheduled.?invocation|invocation)/i,
    excludeUsagePattern: /(event.?bus|archive|replay|schema|pipe)/i,
    attributesToInspect: ['productFamily', 'location', 'invocation', 'operation', 'group', 'groupDescription']
  },
  {
    id: 'sns',
    label: 'Amazon Simple Notification Service (SNS)',
    serviceCodeCandidates: ['AmazonSNS'],
    serviceCodePattern: /amazonsns|sns/i,
    pricingScope: 'regional-and-global-endpoints',
    usagePattern: /(request|publish|deliver|notification|message|sms|mobile.?push|http|email)/i,
    excludeUsagePattern: null,
    attributesToInspect: ['productFamily', 'location', 'endpointType', 'description', 'group', 'groupDescription', 'toLocation', 'toLocationType']
  },
  {
    id: 'ses',
    label: 'Amazon Simple Email Service (SES)',
    serviceCodeCandidates: ['AmazonSES'],
    serviceCodePattern: /amazonses|ses/i,
    pricingScope: 'regional-with-account-plan',
    usagePattern: /(recipient|outbound.?email|email|attachment|message|send)/i,
    excludeUsagePattern: /(mailbox.?sim|dedicated.?ip|inbox.?test|virtual.?deliverability)/i,
    attributesToInspect: ['productFamily', 'location', 'pricingPlans', 'feature', 'contentType', 'origin', 'recipient', 'operation', 'group', 'groupDescription']
  }
];

export function resolveCatalogueTarget(services, target) {
  const list = Array.isArray(services) ? services : [];
  const byCode = new Map(list.map(service => [normalize(service.ServiceCode), service]));

  for (const code of target.serviceCodeCandidates || []) {
    const exact = byCode.get(normalize(code));
    if (exact) return { service: exact, match: 'exact', candidates: [exact] };
  }

  const candidates = list.filter(service => target.serviceCodePattern?.test(service.ServiceCode || ''));
  if (candidates.length === 1) return { service: candidates[0], match: 'pattern', candidates };
  return { service: null, match: candidates.length > 1 ? 'ambiguous' : 'missing', candidates };
}

export function filterUsageTypeCandidates(values, target, workloadRegion = 'ap-south-1') {
  const all = [...new Set((values || []).map(value => String(value).trim()).filter(Boolean))]
    .filter(value => target.usagePattern?.test(value))
    .filter(value => !target.excludeUsagePattern?.test(value));

  if (target.pricingScope === 'global-edge') {
    // CloudFront request/transfer pricing is tied to edge/transfer geography,
    // not simply the workload's AWS Region. Do not force APS3-prefixed usage types.
    return {
      regional: [],
      globalOrOther: all,
      note: 'Global/edge pricing: inspect location, transferType, fromLocation and toLocation. Do not apply an ap-south-1 usage-prefix filter.'
    };
  }

  const regionPrefix = workloadRegion === 'ap-south-1' ? 'APS3-' : null;
  const regional = regionPrefix ? all.filter(value => value.toUpperCase().startsWith(regionPrefix)) : all;
  const globalOrOther = all.filter(value => !regional.includes(value));
  return {
    regional,
    globalOrOther,
    note: target.pricingScope === 'regional-with-account-plan'
      ? 'Regional products may also require a pricingPlans filter. Do not choose Essentials/Pro/Enterprise without an explicit account-plan assumption.'
      : 'Confirm the product location and endpoint/operation attributes before using a rate.'
  };
}

export function selectInspectAttributes(attributeNames, target) {
  const actual = new Map((attributeNames || []).map(name => [normalize(name), name]));
  return (target.attributesToInspect || [])
    .map(name => actual.get(normalize(name)))
    .filter(Boolean);
}
