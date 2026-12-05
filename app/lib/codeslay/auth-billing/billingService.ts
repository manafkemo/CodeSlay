import { and, eq } from 'drizzle-orm';
import { toPublicUser } from './auth.service.ts';
import { compressFilesSnapshot } from './compression.ts';
import { hasPaidCreditAccess } from './creditsPolicy.ts';
import { getDatabase, type DatabaseHandle } from './db.ts';
import { creditLedger, projects, projectSnapshots, users, type CreditReason, type PublicUser, type UserPlan } from './schema.ts';

export class InsufficientCreditsError extends Error {
  status = 402;
  creditsBalance: number;
  requiredCredits: number;
  plan: UserPlan;

  constructor(creditsBalance: number, requiredCredits: number, plan: UserPlan = 'none') {
    const message =
      plan === 'none'
        ? 'A Pro or Agency plan with credits is required to run AI code generation.'
        : `Insufficient credits: ${requiredCredits} credits required, ${creditsBalance} remaining.`;
    super(message);
    this.name = 'InsufficientCreditsError';
    this.creditsBalance = creditsBalance;
    this.requiredCredits = requiredCredits;
    this.plan = plan;
  }
}

export class BillingServiceError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'BillingServiceError';
    this.status = status;
  }
}

export interface SnapshotSummary {
  id: string;
  projectId: string;
  label: string;
  creditsSpent: number;
  refunded: boolean;
  createdAt: string;
}

/** Verify the user has enough credits before running an AI request. */
export async function ensureSufficientCredits(
  userId: string,
  requiredCredits: number,
  handle?: DatabaseHandle,
): Promise<PublicUser> {
  const { db } = handle ?? (await getDatabase());
  const userRow = db.select().from(users).where(eq(users.id, userId)).get();

  if (!userRow) {
    throw new BillingServiceError('User account not found.', 404);
  }

  if (!hasPaidCreditAccess(userRow, requiredCredits)) {
    throw new InsufficientCreditsError(userRow.creditsBalance, requiredCredits, userRow.plan);
  }

  return toPublicUser(userRow);
}

/** Atomically deduct credits, log `creditLedger`, sync project, and create a `projectSnapshots` row. */
export async function chargeCreditsAndCreateSnapshot(
  input: {
    userId: string;
    projectId?: string;
    title?: string;
    label: string;
    files: Record<string, unknown>;
    creditsSpent: number;
    reason: CreditReason;
  },
  handle?: DatabaseHandle,
): Promise<{ user: PublicUser; projectId: string; snapshot: SnapshotSummary }> {
  const { db } = handle ?? (await getDatabase());
  const compressed = await compressFilesSnapshot(input.files ?? {});
  const now = new Date().toISOString();
  const title = (input.title || 'CodeSlay Project').trim().slice(0, 140) || 'CodeSlay Project';
  const label = (input.label || 'AI Update').trim().slice(0, 160) || 'AI Update';
  const creditsSpent = Math.max(0, Math.trunc(input.creditsSpent));

  return db.transaction((tx) => {
    const userRow = tx.select().from(users).where(eq(users.id, input.userId)).get();

    if (!userRow) {
      throw new BillingServiceError('User account not found.', 404);
    }

    if (creditsSpent > 0 && !hasPaidCreditAccess(userRow, creditsSpent)) {
      throw new InsufficientCreditsError(userRow.creditsBalance, creditsSpent, userRow.plan);
    }

    let resolvedProjectId = input.projectId?.trim() || '';
    const existingProject = resolvedProjectId
      ? tx.select().from(projects).where(eq(projects.id, resolvedProjectId)).get()
      : undefined;

    if (existingProject) {
      if (existingProject.userId !== input.userId) {
        throw new BillingServiceError('You do not have access to this project.', 403);
      }

      tx.update(projects)
        .set({ title, filesJson: compressed, updatedAt: now })
        .where(and(eq(projects.id, existingProject.id), eq(projects.userId, input.userId)))
        .run();
    } else {
      resolvedProjectId = resolvedProjectId || crypto.randomUUID();
      tx.insert(projects)
        .values({
          id: resolvedProjectId,
          userId: input.userId,
          title,
          filesJson: compressed,
          updatedAt: now,
          createdAt: now,
        })
        .run();
    }

    const nextBalance = userRow.creditsBalance - creditsSpent;

    if (creditsSpent > 0) {
      tx.update(users).set({ creditsBalance: nextBalance }).where(eq(users.id, input.userId)).run();
      tx.insert(creditLedger)
        .values({
          id: crypto.randomUUID(),
          userId: input.userId,
          projectId: resolvedProjectId,
          delta: -creditsSpent,
          reason: input.reason,
          createdAt: now,
        })
        .run();
    }

    const snapshotId = crypto.randomUUID();
    tx.insert(projectSnapshots)
      .values({
        id: snapshotId,
        projectId: resolvedProjectId,
        userId: input.userId,
        label,
        filesJson: compressed,
        creditsSpent,
        refunded: false,
        createdAt: now,
      })
      .run();

    const updatedUser = toPublicUser({ ...userRow, creditsBalance: nextBalance });

    return {
      user: updatedUser,
      projectId: resolvedProjectId,
      snapshot: { id: snapshotId, projectId: resolvedProjectId, label, creditsSpent, refunded: false, createdAt: now },
    };
  });
}

export { listProjectSnapshots, rollbackProjectToSnapshot } from './rollbackService.ts';
