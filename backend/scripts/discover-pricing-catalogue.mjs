import {
  DescribeServicesCommand,
  GetAttributeValuesCommand,
  PricingClient
} from '@aws-sdk/client-pricing';
import {
  PRICING_CATALOGUE_TARGETS,
  filterUsageTypeCandidates,
  resolveCatalogueTarget,
  selectInspectAttributes
} from '../src/pricing-catalogue.mjs';

const endpointRegion = process.env.AWS_PRICING_API_REGION || 'us-east-1';
const workloadRegion = process.env.AWS_REGION_CODE || 'ap-south-1';
const client = new PricingClient({ region: endpointRegion });

async function listServices() {
  const services = [];
  let nextToken;
  do {
    const result = await client.send(new DescribeServicesCommand({
      FormatVersion: 'aws_v1',
      MaxResults: 100,
      ...(nextToken ? { NextToken: nextToken } : {})
    }));
    services.push(...(result.Services || []));
    nextToken = result.NextToken;
  } while (nextToken);
  return services;
}

async function listValues(serviceCode, attributeName) {
  const values = [];
  let nextToken;
  do {
    const result = await client.send(new GetAttributeValuesCommand({
      ServiceCode: serviceCode,
      AttributeName: attributeName,
      MaxResults: 100,
      ...(nextToken ? { NextToken: nextToken } : {})
    }));
    values.push(...(result.AttributeValues || []).map(item => item.Value).filter(Boolean));
    nextToken = result.NextToken;
  } while (nextToken);
  return values;
}

try {
  console.log(`AWS Price List API endpoint: ${endpointRegion}`);
  console.log(`Target workload region: ${workloadRegion}`);
  console.log('Discovery only: this does not call Bedrock or create AWS resources.');
  console.log('DescribeServices returns ServiceCode and AttributeNames; it does not return a ServiceName field.\n');

  const services = await listServices();
  for (const target of PRICING_CATALOGUE_TARGETS) {
    console.log(`\n=== ${target.label} ===`);
    const resolved = resolveCatalogueTarget(services, target);

    if (!resolved.service) {
      console.log(`Service code not resolved (${resolved.match}).`);
      if (resolved.candidates.length) {
        console.log('Candidate service codes:');
        for (const item of resolved.candidates) console.log(`  ${item.ServiceCode}`);
      }
      continue;
    }

    const service = resolved.service;
    console.log(`Service code: ${service.ServiceCode} (${resolved.match} match)`);
    console.log(`Pricing scope: ${target.pricingScope}`);
    console.log(`Available attributes: ${(service.AttributeNames || []).join(', ')}`);

    const usageAttribute = (service.AttributeNames || []).find(name => name.toLowerCase() === 'usagetype');
    if (usageAttribute) {
      const usageTypes = await listValues(service.ServiceCode, usageAttribute);
      const result = filterUsageTypeCandidates(usageTypes, target, workloadRegion);
      console.log(`\nCandidate usage types (${result.regional.length} regional, ${result.globalOrOther.length} global/other):`);
      for (const value of result.regional.slice(0, 60)) console.log(`  [REGIONAL] ${value}`);
      for (const value of result.globalOrOther.slice(0, 60)) console.log(`  [GLOBAL/OTHER] ${value}`);
      if (!result.regional.length && !result.globalOrOther.length) console.log('  No matching usage-type candidates.');
      console.log(`Note: ${result.note}`);
    } else {
      console.log('No usagetype attribute is available for this service.');
    }

    const inspect = selectInspectAttributes(service.AttributeNames, target);
    for (const attributeName of inspect) {
      // Attribute values make the next GetProducts filters explicit. Limit output only,
      // not retrieval, so pagination remains complete.
      const values = await listValues(service.ServiceCode, attributeName);
      const useful = values.filter(value => {
        if (attributeName.toLowerCase() === 'location') return /mumbai|global|any/i.test(value);
        if (attributeName.toLowerCase() === 'pricingplans') return /essentials|pro|enterprise/i.test(value);
        if (attributeName.toLowerCase() === 'feature') return /outbound|email|recipient|message/i.test(value);
        if (attributeName.toLowerCase() === 'invocation') return /scheduled/i.test(value);
        return true;
      });
      const display = useful.slice(0, 30);
      if (display.length) {
        console.log(`\n${attributeName} values${useful.length > display.length ? ` (showing ${display.length} of ${useful.length})` : ''}:`);
        for (const value of display) console.log(`  ${value}`);
      }
    }
  }

  console.log('\nDiscovery complete. These are candidates only. Run targeted GetProducts queries and inspect SKU, unit, product attributes, price tiers, effective date and publication date before adding a cost formula.');
} catch (error) {
  console.error('\nPricing catalogue discovery failed.');
  console.error(`${error.name || 'Error'}: ${error.message || 'Unknown error'}`);
  if (error.$metadata?.httpStatusCode) console.error(`HTTP status: ${error.$metadata.httpStatusCode}`);
  process.exitCode = 1;
}
