import { and, eq, ne } from 'drizzle-orm';
import { compressFilesSnapshot, decompressFilesSnapshot } from '../auth-billing/compression.ts';
import { getDatabase } from '../auth-billing/db.ts';
import { projects, users } from '../auth-billing/schema.ts';
import { extractStaticBundle, normalizeDeploymentSlug, writePublishedBundleToDisk } from './bundle-writer.ts';
import { deployments, type DeploymentPublicDto, type DeploymentRow } from './deploy-schema.ts';
import {
  getSiteBaseDomain,
  normalizeCustomDomain,
  verifyDomainDns,
  type DnsLookupFns,
  type DnsVerificationResult,
} from './domain-dns.ts';

export class DeployServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'DeployServiceError';
    this.statusCode = statusCode;
  }
}

export function formatDeploymentDto(row: DeploymentRow): DeploymentPublicDto {
  const baseDomain = getSiteBaseDomain();
  return {
    id: row.id,
    projectId: row.projectId,
    slug: row.slug,
    title: row.title,
    customDomain: row.customDomain ?? null,
    domainVerified: Boolean(row.domainVerified),
    version: row.version,
    liveUrl: `https://${row.slug}.${baseDomain}`,
    previewUrl: `/sites/${row.slug}/`,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

export interface PublishInput {
  userId: string;
  projectId: string;
  slug?: string;
  title?: string;
  files?: Record<string, unknown>;
  dbPath?: string;
}

export async function publishProjectBundle(
  input: PublishInput,
): Promise<{ deployment: DeploymentPublicDto; filesCount: number }> {
  const { db } = await getDatabase(input.dbPath);
  const [user] = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);

  if (!user) throw new DeployServiceError('Account not found.', 404);
  if (user.plan === 'none' && user.creditsBalance <= 0) {
    throw new DeployServiceError('Active paid plan or credits required to publish sites.', 402);
  }

  const now = new Date().toISOString();
  const [existingProject] = await db.select().from(projects).where(eq(projects.id, input.projectId)).limit(1);
  if (existingProject && existingProject.userId !== input.userId) {
    throw new DeployServiceError('You do not have permission to publish this project.', 403);
  }

  let effectiveTitle = (input.title || existingProject?.title || 'CodeSlay App').trim() || 'CodeSlay App';
  let effectiveFiles = input.files;

  if ((!effectiveFiles || Object.keys(effectiveFiles).length === 0) && existingProject) {
    effectiveFiles = await decompressFilesSnapshot(existingProject.filesJson);
  }

  if (!effectiveFiles || Object.keys(effectiveFiles).length === 0) {
    throw new DeployServiceError('No project files found to publish.', 400);
  }

  if (!existingProject) {
    await db.insert(projects).values({
      id: input.projectId,
      userId: input.userId,
      title: effectiveTitle,
      filesJson: await compressFilesSnapshot(effectiveFiles),
      updatedAt: now,
      createdAt: now,
    });
  }

  const [existingDeployment] = await db
    .select()
    .from(deployments)
    .where(eq(deployments.projectId, input.projectId))
    .limit(1);

  const requestedSlug = input.slug?.trim() || existingDeployment?.slug;
  const slug = normalizeDeploymentSlug(requestedSlug, effectiveTitle);
  const [slugCollision] = await db
    .select({ id: deployments.id })
    .from(deployments)
    .where(and(eq(deployments.slug, slug), ne(deployments.projectId, input.projectId)))
    .limit(1);

  if (slugCollision) {
    throw new DeployServiceError(`Subdomain "${slug}" is already claimed by another site.`, 409);
  }

  const bundle = extractStaticBundle(effectiveTitle, effectiveFiles);
  writePublishedBundleToDisk(slug, bundle);

  if (existingDeployment) {
    const nextVersion = existingDeployment.version + 1;
    await db
      .update(deployments)
      .set({ slug, title: effectiveTitle, version: nextVersion, updatedAt: now })
      .where(eq(deployments.id, existingDeployment.id));
    const [updated] = await db.select().from(deployments).where(eq(deployments.id, existingDeployment.id)).limit(1);
    return { deployment: formatDeploymentDto(updated), filesCount: bundle.length };
  }

  const row: DeploymentRow = {
    id: crypto.randomUUID(),
    projectId: input.projectId,
    userId: input.userId,
    slug,
    title: effectiveTitle,
    customDomain: null,
    domainVerified: false,
    version: 1,
    publishedAt: now,
    updatedAt: now,
  };
  await db.insert(deployments).values(row);
  return { deployment: formatDeploymentDto(row), filesCount: bundle.length };
}

export async function getDeploymentByProjectId(
  userId: string,
  projectId: string,
  dbPath?: string,
): Promise<DeploymentPublicDto | null> {
  const { db } = await getDatabase(dbPath);
  const [row] = await db.select().from(deployments).where(eq(deployments.projectId, projectId)).limit(1);
  if (!row) return null;
  if (row.userId !== userId) throw new DeployServiceError('Forbidden', 403);
  return formatDeploymentDto(row);
}

export async function connectAndVerifyCustomDomain(input: {
  userId: string;
  projectId: string;
  customDomain: string;
  resolver?: DnsLookupFns;
  dbPath?: string;
}): Promise<{ deployment: DeploymentPublicDto; dns: DnsVerificationResult }> {
  const { db } = await getDatabase(input.dbPath);
  const [row] = await db.select().from(deployments).where(eq(deployments.projectId, input.projectId)).limit(1);
  if (!row) throw new DeployServiceError('Publish the project before connecting a custom domain.', 404);
  if (row.userId !== input.userId) throw new DeployServiceError('Forbidden', 403);

  let normalizedDomain: string;
  try {
    normalizedDomain = normalizeCustomDomain(input.customDomain);
  } catch (err) {
    throw new DeployServiceError(err instanceof Error ? err.message : 'Invalid domain.', 400);
  }

  const [conflict] = await db
    .select({ id: deployments.id })
    .from(deployments)
    .where(and(eq(deployments.customDomain, normalizedDomain), ne(deployments.id, row.id)))
    .limit(1);
  if (conflict) {
    throw new DeployServiceError(`Domain "${normalizedDomain}" is already connected to another site.`, 409);
  }

  const dns = await verifyDomainDns(normalizedDomain, input.resolver);
  await db
    .update(deployments)
    .set({ customDomain: normalizedDomain, domainVerified: dns.verified, updatedAt: new Date().toISOString() })
    .where(eq(deployments.id, row.id));
  const [updated] = await db.select().from(deployments).where(eq(deployments.id, row.id)).limit(1);
  return { deployment: formatDeploymentDto(updated), dns };
}
