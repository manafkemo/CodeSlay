import { eq } from 'drizzle-orm';
import { agencies } from '../agency/agency-schema.ts';
import { getDatabase } from '../auth-billing/db.ts';
import { deployments } from './deploy-schema.ts';
import { extractWildcardSlug, stripHostPort } from './domain-dns.ts';

export async function isTlsDomainAllowed(
  rawDomain: string,
  dbPath?: string,
): Promise<{ allowed: boolean; slug?: string }> {
  const host = stripHostPort(rawDomain);

  if (!host) {
    return { allowed: false };
  }

  const { db } = await getDatabase(dbPath);
  const wildcardSlug = extractWildcardSlug(host);

  if (wildcardSlug) {
    const [row] = await db
      .select({ slug: deployments.slug })
      .from(deployments)
      .where(eq(deployments.slug, wildcardSlug))
      .limit(1);

    return row ? { allowed: true, slug: row.slug } : { allowed: false };
  }

  const [customRow] = await db
    .select({ slug: deployments.slug, domainVerified: deployments.domainVerified })
    .from(deployments)
    .where(eq(deployments.customDomain, host))
    .limit(1);

  if (customRow && customRow.domainVerified) {
    return { allowed: true, slug: customRow.slug };
  }

  const [agencyRow] = await db
    .select({ slug: agencies.slug })
    .from(agencies)
    .where(eq(agencies.customPortalDomain, host))
    .limit(1);

  if (agencyRow) {
    return { allowed: true, slug: agencyRow.slug };
  }

  return { allowed: false };
}

export async function resolveAgencyPortalByHost(rawHost: string, dbPath?: string) {
  const host = stripHostPort(rawHost);

  if (!host) {
    return null;
  }

  const { db } = await getDatabase(dbPath);
  const [agencyRow] = await db
    .select({
      id: agencies.id,
      agencyName: agencies.agencyName,
      slug: agencies.slug,
      logoUrl: agencies.logoUrl,
      supportEmail: agencies.supportEmail,
      customPortalDomain: agencies.customPortalDomain,
    })
    .from(agencies)
    .where(eq(agencies.customPortalDomain, host))
    .limit(1);

  return agencyRow ?? null;
}

export async function resolveDeploymentSlugByHost(rawHost: string, dbPath?: string): Promise<string | null> {
  const host = stripHostPort(rawHost);

  if (!host) {
    return null;
  }

  const { db } = await getDatabase(dbPath);
  const wildcardSlug = extractWildcardSlug(host);

  if (wildcardSlug) {
    const [row] = await db
      .select({ slug: deployments.slug })
      .from(deployments)
      .where(eq(deployments.slug, wildcardSlug))
      .limit(1);

    return row?.slug ?? null;
  }

  const [customRow] = await db
    .select({ slug: deployments.slug, domainVerified: deployments.domainVerified })
    .from(deployments)
    .where(eq(deployments.customDomain, host))
    .limit(1);

  return customRow && customRow.domainVerified ? customRow.slug : null;
}
