import { desc, eq } from 'drizzle-orm';
import { getDatabase } from '../auth-billing/db.ts';
import { projects } from '../auth-billing/schema.ts';
import { deployments } from '../deploy/deploy-schema.ts';
import {
  agencies,
  clientFeedback,
  clientInvites,
  type FeedbackStatus,
  type InvitePermission,
  type WhiteLabelPortalDto,
} from './agency-schema.ts';

export class PortalServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PortalServiceError';
    this.statusCode = statusCode;
  }
}

function sanitizeClientTitle(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || /codeslay/i.test(trimmed)) {
    return 'Client Preview';
  }
  return trimmed;
}

export async function getClientPortalByToken(rawToken: string, dbPath?: string): Promise<WhiteLabelPortalDto> {
  const token = (rawToken || '').trim();
  if (!token) {
    throw new PortalServiceError('Invalid portal link.', 404);
  }

  const { db } = await getDatabase(dbPath);
  const [invite] = await db.select().from(clientInvites).where(eq(clientInvites.inviteToken, token)).limit(1);
  if (!invite) {
    throw new PortalServiceError('Portal invite link was not found or has been revoked.', 404);
  }

  if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
    throw new PortalServiceError('This client portal link has expired.', 410);
  }

  const [agency] = await db.select().from(agencies).where(eq(agencies.id, invite.agencyId)).limit(1);
  const [project] = await db.select().from(projects).where(eq(projects.id, invite.projectId)).limit(1);
  if (!agency || !project) {
    throw new PortalServiceError('Portal workspace is unavailable.', 404);
  }

  const [deployment] = await db
    .select({ slug: deployments.slug })
    .from(deployments)
    .where(eq(deployments.projectId, project.id))
    .limit(1);

  const projectInvites = await db
    .select({ id: clientInvites.id, clientName: clientInvites.clientName })
    .from(clientInvites)
    .where(eq(clientInvites.projectId, project.id));
  const clientNameByInvite = new Map(projectInvites.map((i) => [i.id, i.clientName]));

  const feedbackRows = await db
    .select()
    .from(clientFeedback)
    .where(eq(clientFeedback.projectId, project.id))
    .orderBy(desc(clientFeedback.createdAt));

  return {
    agency: {
      name: agency.agencyName,
      logoUrl: agency.logoUrl ?? null,
      supportEmail: agency.supportEmail ?? null,
      customPortalDomain: agency.customPortalDomain ?? null,
      brandColor: agency.brandColor ?? null,
    },
    project: {
      id: project.id,
      title: sanitizeClientTitle(project.title),
      liveSiteUrl: deployment ? `/sites/${deployment.slug}/` : null,
    },
    invite: {
      id: invite.id,
      clientName: invite.clientName,
      permission: invite.permission as InvitePermission,
      expiresAt: invite.expiresAt ?? null,
    },
    feedback: feedbackRows.map((row) => ({
      id: row.id,
      targetOid: row.targetOid ?? null,
      message: row.message,
      status: row.status as FeedbackStatus,
      createdAt: row.createdAt,
      clientName: clientNameByInvite.get(row.inviteId) || invite.clientName,
    })),
  };
}

export async function submitClientFeedback(input: {
  token: string;
  targetOid?: string | null;
  message: string;
  dbPath?: string;
}) {
  const token = (input.token || '').trim();
  const message = (input.message || '').trim();
  if (!token) throw new PortalServiceError('Invalid portal link.', 404);
  if (!message) throw new PortalServiceError('Feedback message cannot be empty.', 400);
  if (message.length > 2000) throw new PortalServiceError('Feedback message is too long (max 2000 characters).', 400);

  const { db } = await getDatabase(input.dbPath);
  const [invite] = await db.select().from(clientInvites).where(eq(clientInvites.inviteToken, token)).limit(1);
  if (!invite) throw new PortalServiceError('Portal invite link was not found or has been revoked.', 404);
  if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
    throw new PortalServiceError('This client portal link has expired.', 410);
  }
  if (invite.permission === 'view') {
    throw new PortalServiceError('This invite link is view-only and cannot post feedback.', 403);
  }

  const row = {
    id: crypto.randomUUID(),
    inviteId: invite.id,
    projectId: invite.projectId,
    targetOid: input.targetOid?.trim() || null,
    message,
    status: 'open' as const,
    createdAt: new Date().toISOString(),
  };

  await db.insert(clientFeedback).values(row);
  return {
    feedback: {
      ...row,
      clientName: invite.clientName,
    },
  };
}
