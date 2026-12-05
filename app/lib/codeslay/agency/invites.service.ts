import { desc, eq } from 'drizzle-orm';
import { getDatabase } from '../auth-billing/db.ts';
import { projects } from '../auth-billing/schema.ts';
import {
  agencies,
  clientFeedback,
  clientInvites,
  type ClientInviteRow,
  type InvitePermission,
} from './agency-schema.ts';
import { AgencyServiceError, generateInviteToken, requirePaidOwner } from './agency.service.ts';

export async function listAgencyInvitesAndFeedback(userId: string, dbPath?: string) {
  const { db } = await getDatabase(dbPath);
  await requirePaidOwner(db, userId);

  const [agency] = await db.select().from(agencies).where(eq(agencies.ownerUserId, userId)).limit(1);
  const ownedProjects = await db
    .select({ id: projects.id, title: projects.title })
    .from(projects)
    .where(eq(projects.userId, userId))
    .orderBy(desc(projects.updatedAt));

  if (!agency) {
    return { agency: null, projects: ownedProjects, invites: [], feedback: [] };
  }

  const invites = await db
    .select()
    .from(clientInvites)
    .where(eq(clientInvites.agencyId, agency.id))
    .orderBy(desc(clientInvites.createdAt));

  const titleByProject = new Map(ownedProjects.map((p) => [p.id, p.title]));
  const inviteIds = new Set(invites.map((i) => i.id));
  const allFeedback = await db.select().from(clientFeedback).orderBy(desc(clientFeedback.createdAt));

  return {
    agency,
    projects: ownedProjects,
    invites: invites.map((inv) => ({
      ...inv,
      projectTitle: titleByProject.get(inv.projectId) || 'Untitled Project',
      portalUrl: `/portal/${inv.inviteToken}`,
    })),
    feedback: allFeedback.filter((item) => inviteIds.has(item.inviteId)),
  };
}

export async function createClientInvite(input: {
  userId: string;
  projectId: string;
  clientName: string;
  clientEmail?: string | null;
  permission: InvitePermission;
  expiresAt?: string | null;
  dbPath?: string;
}) {
  const { db } = await getDatabase(input.dbPath);
  await requirePaidOwner(db, input.userId);

  const [agency] = await db.select().from(agencies).where(eq(agencies.ownerUserId, input.userId)).limit(1);
  if (!agency) throw new AgencyServiceError('Save your agency profile before inviting clients.', 400);

  const [project] = await db.select().from(projects).where(eq(projects.id, input.projectId)).limit(1);
  if (!project) throw new AgencyServiceError('Project not found.', 404);
  if (project.userId !== input.userId) throw new AgencyServiceError('Forbidden', 403);

  const clientName = (input.clientName || '').trim();
  if (!clientName) throw new AgencyServiceError('Client name is required.', 400);

  if (!['view', 'comment', 'visual_edit'].includes(input.permission)) {
    throw new AgencyServiceError('Invalid permission level.', 400);
  }

  const row: ClientInviteRow = {
    id: crypto.randomUUID(),
    agencyId: agency.id,
    projectId: project.id,
    clientName,
    clientEmail: input.clientEmail?.trim() || null,
    inviteToken: generateInviteToken(),
    permission: input.permission,
    expiresAt: input.expiresAt || null,
    createdAt: new Date().toISOString(),
  };

  await db.insert(clientInvites).values(row);
  return { ...row, projectTitle: project.title, portalUrl: `/portal/${row.inviteToken}` };
}

export async function revokeClientInvite(userId: string, inviteId: string, dbPath?: string): Promise<void> {
  const { db } = await getDatabase(dbPath);
  await requirePaidOwner(db, userId);

  const [agency] = await db.select().from(agencies).where(eq(agencies.ownerUserId, userId)).limit(1);
  if (!agency) throw new AgencyServiceError('Agency profile not found.', 404);

  const [invite] = await db.select().from(clientInvites).where(eq(clientInvites.id, inviteId)).limit(1);
  if (!invite || invite.agencyId !== agency.id) {
    throw new AgencyServiceError('Invite not found.', 404);
  }

  await db.delete(clientInvites).where(eq(clientInvites.id, invite.id));
}
