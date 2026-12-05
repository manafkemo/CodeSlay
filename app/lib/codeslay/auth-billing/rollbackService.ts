import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { BillingServiceError, type SnapshotSummary } from './billingService.ts';
import { decompressFilesSnapshot } from './compression.ts';
import { getDatabase, type DatabaseHandle } from './db.ts';
import { creditLedger, projects, projectSnapshots, users, type CloudProjectDetail } from './schema.ts';

/** List version snapshots for a cloud project owned by `userId`, newest first. */
export async function listProjectSnapshots(
  userId: string,
  projectId: string,
  handle?: DatabaseHandle,
): Promise<SnapshotSummary[]> {
  const { db } = handle ?? (await getDatabase());

  return db
    .select({
      id: projectSnapshots.id,
      projectId: projectSnapshots.projectId,
      label: projectSnapshots.label,
      creditsSpent: projectSnapshots.creditsSpent,
      refunded: projectSnapshots.refunded,
      createdAt: projectSnapshots.createdAt,
    })
    .from(projectSnapshots)
    .where(and(eq(projectSnapshots.projectId, projectId), eq(projectSnapshots.userId, userId)))
    .orderBy(desc(projectSnapshots.createdAt))
    .all();
}

/** Roll back project files to `snapshotId` and refund un-refunded subsequent snapshots atomically. */
export async function rollbackProjectToSnapshot(
  userId: string,
  projectId: string,
  snapshotId: string,
  handle?: DatabaseHandle,
): Promise<{
  project: CloudProjectDetail;
  restoredSnapshotId: string;
  refundedCredits: number;
  refundedSnapshotCount: number;
  creditsBalance: number;
}> {
  const { db } = handle ?? (await getDatabase());

  const result = db.transaction((tx) => {
    const projectRow = tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .get();

    if (!projectRow) {
      throw new BillingServiceError('Project not found.', 404);
    }

    const orderedSnapshots = tx
      .select()
      .from(projectSnapshots)
      .where(and(eq(projectSnapshots.projectId, projectId), eq(projectSnapshots.userId, userId)))
      .orderBy(asc(projectSnapshots.createdAt))
      .all();

    const targetIndex = orderedSnapshots.findIndex((item) => item.id === snapshotId);

    if (targetIndex === -1) {
      throw new BillingServiceError('Snapshot not found.', 404);
    }

    const targetSnapshot = orderedSnapshots[targetIndex];
    const refundable = orderedSnapshots
      .slice(targetIndex + 1)
      .filter((item) => !item.refunded && item.creditsSpent > 0);
    const refundedCredits = refundable.reduce((sum, item) => sum + item.creditsSpent, 0);
    const now = new Date().toISOString();

    if (refundable.length > 0) {
      tx.update(projectSnapshots)
        .set({ refunded: true })
        .where(inArray(projectSnapshots.id, refundable.map((item) => item.id)))
        .run();
    }

    const userRow = tx.select().from(users).where(eq(users.id, userId)).get();

    if (!userRow) {
      throw new BillingServiceError('User account not found.', 404);
    }

    const nextBalance = userRow.creditsBalance + refundedCredits;

    if (refundedCredits > 0) {
      tx.update(users).set({ creditsBalance: nextBalance }).where(eq(users.id, userId)).run();
      tx.insert(creditLedger)
        .values({
          id: crypto.randomUUID(),
          userId,
          projectId,
          delta: refundedCredits,
          reason: 'rollback_refund',
          createdAt: now,
        })
        .run();
    }

    tx.update(projects)
      .set({ filesJson: targetSnapshot.filesJson, updatedAt: now })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .run();

    return {
      projectRow: { ...projectRow, filesJson: targetSnapshot.filesJson, updatedAt: now },
      refundedCredits,
      refundedSnapshotCount: refundable.length,
      creditsBalance: nextBalance,
    };
  });

  const files = await decompressFilesSnapshot(result.projectRow.filesJson);

  return {
    project: {
      id: result.projectRow.id,
      title: result.projectRow.title,
      files,
      updatedAt: result.projectRow.updatedAt,
      createdAt: result.projectRow.createdAt,
    },
    restoredSnapshotId: snapshotId,
    refundedCredits: result.refundedCredits,
    refundedSnapshotCount: result.refundedSnapshotCount,
    creditsBalance: result.creditsBalance,
  };
}
