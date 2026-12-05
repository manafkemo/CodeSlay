const DEFAULT_CNAME_TARGET = 'cname.codeslay.site';
const DEFAULT_SITE_DOMAIN = 'codeslay.site';
const HOSTNAME_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export interface DnsLookupFns {
  resolveCname: (hostname: string) => Promise<string[]>;
  resolve4: (hostname: string) => Promise<string[]>;
}

export interface DnsVerificationResult {
  verified: boolean;
  cnameTarget: string;
  resolvedCnames: string[];
  resolvedAddresses: string[];
  reason?: string;
}

export function getCnameTarget(): string {
  return process.env.CODESLAY_CNAME_TARGET?.trim().toLowerCase() || DEFAULT_CNAME_TARGET;
}

export function getSiteBaseDomain(): string {
  return process.env.CODESLAY_SITE_BASE_DOMAIN?.trim().toLowerCase() || DEFAULT_SITE_DOMAIN;
}

export function stripHostPort(rawHost: string): string {
  return rawHost.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
}

export function normalizeCustomDomain(rawDomain: string): string {
  const cleaned = rawDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');

  const baseDomain = getSiteBaseDomain();

  if (!cleaned || !HOSTNAME_REGEX.test(cleaned)) {
    throw new Error('Enter a valid domain name such as app.example.com.');
  }

  if (cleaned === baseDomain || cleaned.endsWith(`.${baseDomain}`) || cleaned.endsWith('.localhost')) {
    throw new Error(`Custom domain cannot be under ${baseDomain} or localhost.`);
  }

  return cleaned;
}

export function extractWildcardSlug(rawHost: string): string | null {
  const host = stripHostPort(rawHost);
  const baseDomain = getSiteBaseDomain();

  for (const suffix of [`.${baseDomain}`, '.localhost']) {
    if (host.endsWith(suffix)) {
      const prefix = host.slice(0, -suffix.length);

      if (prefix && !prefix.includes('.') && /^[a-z0-9-]+$/.test(prefix)) {
        return prefix;
      }
    }
  }

  return null;
}

async function getDefaultResolver(): Promise<DnsLookupFns> {
  const dns = await import('node:dns/promises');
  return {
    resolveCname: (hostname) => dns.resolveCname(hostname),
    resolve4: (hostname) => dns.resolve4(hostname),
  };
}

export async function verifyDomainDns(domain: string, resolver?: DnsLookupFns): Promise<DnsVerificationResult> {
  const lookup = resolver || (await getDefaultResolver());
  const cnameTarget = getCnameTarget();
  let resolvedCnames: string[] = [];
  let resolvedAddresses: string[] = [];

  try {
    resolvedCnames = (await lookup.resolveCname(domain)).map((entry) => entry.trim().toLowerCase().replace(/\.$/, ''));
  } catch {
    resolvedCnames = [];
  }

  if (resolvedCnames.some((target) => target === cnameTarget || target.endsWith(`.${getSiteBaseDomain()}`))) {
    return { verified: true, cnameTarget, resolvedCnames, resolvedAddresses };
  }

  try {
    resolvedAddresses = await lookup.resolve4(domain);
    const configuredIp = process.env.CODESLAY_SERVER_IP?.trim();

    if (configuredIp && resolvedAddresses.includes(configuredIp)) {
      return { verified: true, cnameTarget, resolvedCnames, resolvedAddresses };
    }

    const targetIps = await lookup.resolve4(cnameTarget).catch(() => [] as string[]);

    if (targetIps.length > 0 && resolvedAddresses.some((ip) => targetIps.includes(ip))) {
      return { verified: true, cnameTarget, resolvedCnames, resolvedAddresses };
    }
  } catch {
    resolvedAddresses = [];
  }

  return {
    verified: false,
    cnameTarget,
    resolvedCnames,
    resolvedAddresses,
    reason: `No CNAME record pointing to ${cnameTarget} was detected yet.`,
  };
}
