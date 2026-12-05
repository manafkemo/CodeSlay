import { and, eq, ne } from 'drizzle-orm';
import { getDatabase, type CodeslayDb } from '../auth-billing/db.ts';
import { users } from '../auth-billing/schema.ts';
import { normalizeCustomDomain } from '../deploy/domain-dns.ts';
import { agencies, type AgencyRow } from './agency-schema.ts';

export class AgencyServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'AgencyServiceError';
    this.statusCode = statusCode;
  }
}

export function generateInviteToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizeAgencySlug(rawSlug: string | undefined, agencyName: string): string {
  const clean = (rawSlug || agencyName)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  if (clean.length >= 2) return clean;
  return `agency-${Math.random().toString(36).slice(2, 6)}`;
}

export async function requirePaidOwner(db: CodeslayDb, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new AgencyServiceError('Account not found.', 404);
  if (user.plan === 'none' && user.creditsBalance <= 0) {
    throw new AgencyServiceError('Active paid plan or credits required to use the Agency Portal.', 402);
  }
  return user;
}

export async function getAgencyProfile(userId: string, dbPath?: string): Promise<AgencyRow | null> {
  const { db } = await getDatabase(dbPath);
  await requirePaidOwner(db, userId);
  const [row] = await db.select().from(agencies).where(eq(agencies.ownerUserId, userId)).limit(1);
  return row ?? null;
}

export interface UpsertAgencyInput {
  userId: string;
  agencyName: string;
  slug?: string;
  logoUrl?: string | null;
  supportEmail?: string | null;
  customPortalDomain?: string | null;
  brandColor?: string | null;
  dbPath?: string;
}

export async function upsertAgencyProfile(input: UpsertAgencyInput): Promise<AgencyRow> {
  const { db } = await getDatabase(input.dbPath);
  await requirePaidOwner(db, input.userId);

  const agencyName = (input.agencyName || '').trim();
  if (!agencyName) throw new AgencyServiceError('Agency name is required.', 400);

  const logoUrl = input.logoUrl?.trim() || null;
  if (logoUrl && !/^(https?:\/\/|data:image\/)/i.test(logoUrl)) {
    throw new AgencyServiceError('Logo URL must start with https://, http://, or data:image/.', 400);
  }

  const supportEmail = input.supportEmail?.trim() || null;
  const rawColor = input.brandColor?.trim() || null;
  if (rawColor && !/^#[0-9a-fA-F]{6}$/.test(rawColor)) {
    throw new AgencyServiceError('Brand color must be a 6-digit hex color like #235451.', 400);
  }
  const brandColor = rawColor;
  let customPortalDomain: string | null = null;
  if (input.customPortalDomain?.trim()) {
    try {
      customPortalDomain = normalizeCustomDomain(input.customPortalDomain);
    } catch (err) {
      throw new AgencyServiceError(err instanceof Error ? err.message : 'Invalid custom domain.', 400);
    }
  }

  const [existing] = await db.select().from(agencies).where(eq(agencies.ownerUserId, input.userId)).limit(1);
  const slug = normalizeAgencySlug(input.slug, agencyName);

  const [slugTaken] = await db
    .select({ id: agencies.id })
    .from(agencies)
    .where(and(eq(agencies.slug, slug), existing ? ne(agencies.id, existing.id) : ne(agencies.id, '')))
    .limit(1);
  if (slugTaken) throw new AgencyServiceError(`Agency slug "${slug}" is already in use.`, 409);

  if (customPortalDomain) {
    const [domainTaken] = await db
      .select({ id: agencies.id })
      .from(agencies)
      .where(and(eq(agencies.customPortalDomain, customPortalDomain), existing ? ne(agencies.id, existing.id) : ne(agencies.id, '')))
      .limit(1);
    if (domainTaken) throw new AgencyServiceError(`Custom domain "${customPortalDomain}" is already claimed.`, 409);
  }

  const now = new Date().toISOString();
  if (existing) {
    await db
      .update(agencies)
      .set({ agencyName, slug, logoUrl, supportEmail, customPortalDomain, brandColor, updatedAt: now })
      .where(eq(agencies.id, existing.id));
    const [updated] = await db.select().from(agencies).where(eq(agencies.id, existing.id)).limit(1);
    return updated;
  }

  const row: AgencyRow = {
    id: crypto.randomUUID(),
    ownerUserId: input.userId,
    agencyName,
    slug,
    logoUrl,
    supportEmail,
    customPortalDomain,
    brandColor,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(agencies).values(row);
  return row;
}

export { createClientInvite, listAgencyInvitesAndFeedback, revokeClientInvite } from './invites.service.ts';
