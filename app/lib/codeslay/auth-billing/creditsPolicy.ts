import type { CreditReason, UserPlan } from './schema.ts';

export const VISUAL_EDITS_PROMPT_PREFIX =
  'Apply these batched CodeSlay visual edits directly to the corresponding JSX/TSX elements in the project source';

export const CREDIT_COSTS = {
  FULL_AI_GENERATION: 5,
  VISUAL_DIRECT_AST_PATCH: 0,
  VISUAL_LLM_BATCH: 2,
} as const;

export type PromptExecutionKind = 'ai_generation' | 'visual_llm_batch' | 'visual_ast_patch';

export interface CreditCostDecision {
  kind: PromptExecutionKind;
  credits: number;
  reason: CreditReason;
}

/** Determine the exact credit cost for a chat prompt or visual edit execution. */
export function resolvePromptCreditCost(options: {
  kind?: PromptExecutionKind;
  promptText?: string;
}): CreditCostDecision {
  if (options.kind === 'visual_ast_patch') {
    return { kind: 'visual_ast_patch', credits: CREDIT_COSTS.VISUAL_DIRECT_AST_PATCH, reason: 'ai_generation' };
  }

  const trimmed = (options.promptText || '').trim();

  if (options.kind === 'visual_llm_batch' || trimmed.startsWith(VISUAL_EDITS_PROMPT_PREFIX)) {
    return { kind: 'visual_llm_batch', credits: CREDIT_COSTS.VISUAL_LLM_BATCH, reason: 'visual_llm_batch' };
  }

  return { kind: 'ai_generation', credits: CREDIT_COSTS.FULL_AI_GENERATION, reason: 'ai_generation' };
}

/** Paid AI generations require a paid plan (`pro` or `agency`) and sufficient positive credits. */
export function hasPaidCreditAccess(user: { plan: UserPlan; creditsBalance: number }, requiredCredits: number): boolean {
  return user.plan !== 'none' && user.creditsBalance > 0 && user.creditsBalance >= requiredCredits;
}

/** Build an HTTP 401 response prompting anonymous users to sign in before AI generation. */
export function buildAuthRequiredResponse(): Response {
  return Response.json(
    {
      error: 'Please sign in and upgrade to Pro or Agency to run AI generation.',
      code: 'auth_required',
    },
    { status: 401, headers: { 'Cache-Control': 'no-store' } },
  );
}

/** Build a standard HTTP 402 Payment Required response for unpaid/out-of-credits accounts. */
export function buildPaymentRequiredResponse(
  creditsBalance: number,
  requiredCredits: number,
  plan: UserPlan = 'none',
): Response {
  const message =
    plan === 'none'
      ? 'A Pro or Agency plan with credits is required to run AI code generation.'
      : `Insufficient credits: ${requiredCredits} credits required, ${creditsBalance} remaining.`;

  return Response.json(
    {
      error: message,
      code: 'insufficient_credits',
      creditsBalance,
      requiredCredits,
      plan,
    },
    { status: 402, headers: { 'Cache-Control': 'no-store' } },
  );
}
