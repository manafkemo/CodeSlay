import {
  BillingServiceError,
  chargeCreditsAndCreateSnapshot,
  ensureSufficientCredits,
  InsufficientCreditsError,
  listProjectSnapshots,
  rollbackProjectToSnapshot,
} from './billingService.ts';
import {
  buildAuthRequiredResponse,
  buildPaymentRequiredResponse,
  resolvePromptCreditCost,
  type PromptExecutionKind,
} from './creditsPolicy.ts';
import type { DatabaseHandle } from './db.ts';
import { getSessionUserId } from './session.ts';

interface HandlerContext {
  env?: Record<string, string | undefined>;
  dbHandle?: DatabaseHandle;
  promptText?: string;
}

function handleBillingError(error: unknown): Response {
  if (error instanceof InsufficientCreditsError) {
    return buildPaymentRequiredResponse(error.creditsBalance, error.requiredCredits, error.plan);
  }

  if (error instanceof BillingServiceError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  return Response.json(
    { error: error instanceof Error ? error.message : 'Unexpected billing error' },
    { status: 500 },
  );
}

/** Pre-flight paid-access & credit check for `/api/chat` (`401` unauthenticated, `402` unpaid/out of credits). */
export async function enforceChatCreditsIfAuthenticated(
  request: Request,
  ctx: HandlerContext = {},
): Promise<Response | null> {
  try {
    const editTypeHeader = request.headers.get('x-codeslay-edit-type') as PromptExecutionKind | null;
    const cost = resolvePromptCreditCost({
      kind: editTypeHeader ?? undefined,
      promptText: ctx.promptText,
    });

    if (cost.credits <= 0) {
      return null;
    }

    const userId = await getSessionUserId(request, ctx.env);

    if (!userId) {
      return buildAuthRequiredResponse();
    }

    await ensureSufficientCredits(userId, cost.credits, ctx.dbHandle);

    return null;
  } catch (error) {
    return handleBillingError(error);
  }
}

export async function handleCreditsCharge(request: Request, ctx: HandlerContext = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const userId = await getSessionUserId(request, ctx.env);

    if (!userId) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      projectId?: string;
      title?: string;
      label?: string;
      files?: Record<string, unknown>;
      kind?: PromptExecutionKind;
      promptText?: string;
    };

    const decision = resolvePromptCreditCost({ kind: body.kind, promptText: body.promptText });
    const result = await chargeCreditsAndCreateSnapshot(
      {
        userId,
        projectId: body.projectId,
        title: body.title,
        label: body.label || (decision.kind === 'visual_llm_batch' ? 'Visual LLM Batch' : 'AI Generation'),
        files: body.files || {},
        creditsSpent: decision.credits,
        reason: decision.reason,
      },
      ctx.dbHandle,
    );

    return Response.json(result, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return handleBillingError(error);
  }
}

export async function handleProjectSnapshots(
  request: Request,
  projectId: string,
  ctx: HandlerContext = {},
): Promise<Response> {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const userId = await getSessionUserId(request, ctx.env);

    if (!userId) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const snapshots = await listProjectSnapshots(userId, projectId, ctx.dbHandle);

    return Response.json({ snapshots }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return handleBillingError(error);
  }
}

export async function handleProjectRollback(
  request: Request,
  projectId: string,
  ctx: HandlerContext = {},
): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const userId = await getSessionUserId(request, ctx.env);

    if (!userId) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as { snapshotId?: string };

    if (!body.snapshotId) {
      return Response.json({ error: 'snapshotId is required.' }, { status: 400 });
    }

    const result = await rollbackProjectToSnapshot(userId, projectId, body.snapshotId, ctx.dbHandle);

    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return handleBillingError(error);
  }
}
