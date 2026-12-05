import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { registerUser } from './auth.service';
import {
  chargeCreditsAndCreateSnapshot,
  listProjectSnapshots,
  rollbackProjectToSnapshot,
} from './billingService';
import { CREDIT_COSTS, resolvePromptCreditCost, VISUAL_EDITS_PROMPT_PREFIX } from './creditsPolicy';
import { closeAllDatabases, getDatabase } from './db';
import { creditLedger, projectSnapshots } from './schema';
import { enforceChatCreditsIfAuthenticated } from './snapshot-handlers';
import { commitUserSessionCookie } from './session';

const tempDirs: string[] = [];

function createTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeslay-billing-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'data', 'codeslay.db');
}

afterEach(() => {
  closeAllDatabases();
  delete process.env.CODESLAY_DB_PATH;

  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Phase 2 Credit Policy, Snapshots & Atomic Rollback Refund', () => {
  it('applies exact credit cost policy (-5 full AI, 0 AST patch, -2 visual LLM batch)', () => {
    expect(resolvePromptCreditCost({ promptText: 'Build a SaaS landing page' }).credits).toBe(
      CREDIT_COSTS.FULL_AI_GENERATION,
    );
    expect(resolvePromptCreditCost({ kind: 'visual_ast_patch' }).credits).toBe(CREDIT_COSTS.VISUAL_DIRECT_AST_PATCH);
    expect(resolvePromptCreditCost({ promptText: `${VISUAL_EDITS_PROMPT_PREFIX}: make hero 2 cols` }).credits).toBe(
      CREDIT_COSTS.VISUAL_LLM_BATCH,
    );
  });

  it('blocks anonymous with 401 and blocks plan=none or creditsBalance<=0 with HTTP 402', async () => {
    const dbPath = createTempDbPath();
    process.env.CODESLAY_DB_PATH = dbPath;

    const anonBlocked = await enforceChatCreditsIfAuthenticated(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'x-codeslay-edit-type': 'ai_generation' },
      }),
    );
    expect(anonBlocked).not.toBeNull();
    expect(anonBlocked!.status).toBe(401);

    const user = await registerUser({ email: 'low@codeslay.dev', password: 'password123', name: 'Low' });
    const req = new Request('http://localhost/api/chat', { method: 'POST' });
    const cookie = (await commitUserSessionCookie(req, user.id)).split(';')[0];

    // New user starts with plan = 'none' and creditsBalance = 0 -> blocked with 402
    const unpaidBlocked = await enforceChatCreditsIfAuthenticated(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { Cookie: cookie, 'x-codeslay-edit-type': 'ai_generation' },
      }),
    );
    expect(unpaidBlocked).not.toBeNull();
    expect(unpaidBlocked!.status).toBe(402);

    const { db } = await getDatabase(dbPath);
    const { users } = await import('./schema');
    db.update(users).set({ plan: 'pro', creditsBalance: 3 }).where(eq(users.id, user.id)).run();

    const blockedLowCredits = await enforceChatCreditsIfAuthenticated(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { Cookie: cookie, 'x-codeslay-edit-type': 'ai_generation' },
      }),
    );
    expect(blockedLowCredits).not.toBeNull();
    expect(blockedLowCredits!.status).toBe(402);

    const visualBatchAllowed = await enforceChatCreditsIfAuthenticated(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: { Cookie: cookie, 'x-codeslay-edit-type': 'visual_llm_batch' },
      }),
    );
    expect(visualBatchAllowed).toBeNull();
  });

  it('creates atomic snapshots, refunds un-refunded credits on rollback, and prevents double-refunds', async () => {
    const dbPath = createTempDbPath();
    process.env.CODESLAY_DB_PATH = dbPath;

    const user = await registerUser({ email: 'dev@codeslay.dev', password: 'password123', name: 'Dev' });
    const { db } = await getDatabase(dbPath);
    const { users } = await import('./schema');
    db.update(users).set({ plan: 'pro', creditsBalance: 50 }).where(eq(users.id, user.id)).run();

    const snap1 = await chargeCreditsAndCreateSnapshot({
      userId: user.id,
      title: 'Shop App',
      label: 'Initial App',
      files: { '/home/project/App.tsx': { type: 'file', content: 'v1' } },
      creditsSpent: 5,
      reason: 'ai_generation',
    });
    expect(snap1.user.creditsBalance).toBe(45);

    const snap2 = await chargeCreditsAndCreateSnapshot({
      userId: user.id,
      projectId: snap1.projectId,
      title: 'Shop App',
      label: 'Visual Batch',
      files: { '/home/project/App.tsx': { type: 'file', content: 'v2' } },
      creditsSpent: 2,
      reason: 'visual_llm_batch',
    });
    expect(snap2.user.creditsBalance).toBe(43);

    const snap3 = await chargeCreditsAndCreateSnapshot({
      userId: user.id,
      projectId: snap1.projectId,
      title: 'Shop App',
      label: 'Feature v3',
      files: { '/home/project/App.tsx': { type: 'file', content: 'v3' } },
      creditsSpent: 5,
      reason: 'ai_generation',
    });
    expect(snap3.user.creditsBalance).toBe(38);

    const history = await listProjectSnapshots(user.id, snap1.projectId);
    expect(history).toHaveLength(3);

    const rollback = await rollbackProjectToSnapshot(user.id, snap1.projectId, snap1.snapshot.id);
    expect(rollback.refundedCredits).toBe(7);
    expect(rollback.refundedSnapshotCount).toBe(2);
    expect(rollback.creditsBalance).toBe(45);
    expect((rollback.project.files['/home/project/App.tsx'] as { content: string }).content).toBe('v1');

    // Second rollback to same snapshot must refund 0 credits (anti-double-refund)
    const secondRollback = await rollbackProjectToSnapshot(user.id, snap1.projectId, snap1.snapshot.id);
    expect(secondRollback.refundedCredits).toBe(0);
    expect(secondRollback.creditsBalance).toBe(45);

    const ledger = db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.userId, user.id))
      .orderBy(desc(creditLedger.createdAt))
      .all();
    expect(ledger.some((row) => row.reason === 'rollback_refund' && row.delta === 7)).toBe(true);

    const dbSnaps = db
      .select()
      .from(projectSnapshots)
      .where(eq(projectSnapshots.projectId, snap1.projectId))
      .all();
    expect(dbSnaps.find((s) => s.id === snap2.snapshot.id)?.refunded).toBe(true);
    expect(dbSnaps.find((s) => s.id === snap3.snapshot.id)?.refunded).toBe(true);
    expect(dbSnaps.find((s) => s.id === snap1.snapshot.id)?.refunded).toBe(false);
  });
});
