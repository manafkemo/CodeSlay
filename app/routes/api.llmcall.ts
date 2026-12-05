import { generateText, type UIMessage } from 'ai';
import type { ActionFunctionArgs } from 'react-router';
import {
  ApiError,
  isTokenLimitFailure,
  toApiErrorResponse,
  toMissingCredentialError,
  toSafeTextStream,
  toTokenLimitError,
} from '~/lib/.server/api/errors';
import { readJsonBody } from '~/lib/.server/api/read-body';
import { REQUEST_LIMITS, llmCallRequestSchema, parseBody } from '~/lib/.server/api/schemas';
import { MAX_TOKENS, PROVIDER_COMPLETION_LIMITS, isReasoningModel } from '~/lib/.server/llm/constants';
import { toLlmCallResponse } from '~/lib/.server/llm/llmcall-response';
import { streamText } from '~/lib/.server/llm/stream-text';
import {
  buildServerManagedModelInfo,
  executeWithAiFallback,
  readServerAiEnv,
  resolveServerAiProviderConfig,
} from '~/lib/codeslay/ai-provider-config.server';
import { LLMManager } from '~/lib/modules/llm/manager';
import type { ModelInfo } from '~/lib/modules/llm/types';
import { createMessage } from '~/lib/persistence/messageMigration';
import { withSecurity } from '~/lib/security';
import type { IProviderSetting } from '~/types/model';
import { createScopedLogger } from '~/utils/logger';

export const action = withSecurity(llmCallAction, {
  allowedMethods: ['POST'],
});

async function getModelList(options: {
  apiKeys?: Record<string, string>;
  providerSettings?: Record<string, IProviderSetting>;
  serverEnv?: Record<string, string>;
}) {
  const llmManager = LLMManager.getInstance(import.meta.env);
  return llmManager.updateModelList(options);
}

const logger = createScopedLogger('api.llmcall');

function getCompletionTokenLimit(modelDetails: ModelInfo): number {
  // 1. If model specifies completion tokens, use that
  if (modelDetails.maxCompletionTokens && modelDetails.maxCompletionTokens > 0) {
    return modelDetails.maxCompletionTokens;
  }

  // 2. Use provider-specific default
  const providerDefault = PROVIDER_COMPLETION_LIMITS[modelDetails.provider];

  if (providerDefault) {
    return providerDefault;
  }

  // 3. Final fallback to MAX_TOKENS, but cap at reasonable limit for safety
  return Math.min(MAX_TOKENS, 16384);
}

function validateTokenLimits(modelDetails: ModelInfo, requestedTokens: number): { valid: boolean; error?: string } {
  const modelMaxTokens = modelDetails.maxTokenAllowed || 128000;
  const maxCompletionTokens = getCompletionTokenLimit(modelDetails);

  // Check against model's context window
  if (requestedTokens > modelMaxTokens) {
    return {
      valid: false,
      error: `Requested tokens (${requestedTokens}) exceed model's context window (${modelMaxTokens}). Please reduce your request size.`,
    };
  }

  // Check against completion token limits
  if (requestedTokens > maxCompletionTokens) {
    return {
      valid: false,
      error: `Requested tokens (${requestedTokens}) exceed model's completion limit (${maxCompletionTokens}). Consider using a model with higher token limits.`,
    };
  }

  return { valid: true };
}

async function llmCallAction({ context, request }: ActionFunctionArgs) {
  /*
   * Bounded read + schema check before any provider call. The previous
   * `request.json<T>()` was a compile-time assertion only: `message` and
   * `system` were unbounded strings and `provider` was destructured before any
   * validation, so `{ provider: {} }` threw a TypeError on `.name` deep inside
   * the handler and surfaced as a 500.
   */
  let body;

  try {
    const rawBody = await readJsonBody(request, { maxBytes: REQUEST_LIMITS.MAX_LLMCALL_BODY_BYTES });

    body = parseBody(llmCallRequestSchema, rawBody, 'llmcall');
  } catch (error) {
    return toApiErrorResponse(error);
  }

  const { system, message, streamOutput } = body;
  const serverEnv = readServerAiEnv(context.cloudflare?.env);
  const aiConfig = resolveServerAiProviderConfig(serverEnv);
  const apiKeys: Record<string, string> = {};
  const providerSettings: Record<string, IProviderSetting> = {};

  if (streamOutput) {
    try {
      const result = await executeWithAiFallback(
        aiConfig,
        (target) =>
          streamText({
            options: {
              system,
            },
            messages: [
              /*
               * Cast: createMessage returns the SDK-independent AnyMessage so the
               * migration module survives the version bump, but the object it
               * builds is a valid UIMessage.
               */
              createMessage({ role: 'user', text: `${message}` }) as unknown as Omit<UIMessage, 'id'>,
            ],
            env: context.cloudflare?.env as any,
            apiKeys,
            providerSettings,
            model: target.model,
            provider: target.provider,
          }),
        (_err, fallbackTarget) => {
          logger.warn(`Primary AI provider failed on /api/llmcall stream; falling back to ${fallbackTarget.provider}`);
        },
      );

      return new Response(toSafeTextStream(result.textStream), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    } catch (error: unknown) {
      const providerName = aiConfig.primary.provider;

      if (isTokenLimitFailure(error)) {
        return toApiErrorResponse(toTokenLimitError(providerName));
      }

      if (error instanceof Error && error.message?.includes('API key')) {
        return toApiErrorResponse(toMissingCredentialError(providerName, error.message));
      }

      return toApiErrorResponse(error, providerName);
    }
  } else {
    let activeProviderName = aiConfig.primary.provider;

    try {
      const result = await executeWithAiFallback(
        aiConfig,
        async (target) => {
          activeProviderName = target.provider;

          const providerInfo = LLMManager.getInstance(serverEnv).getProvider(target.provider);

          if (!providerInfo) {
            throw new ApiError(`Provider "${target.provider}" is not a supported provider.`, {
              status: 400,
              code: 'unknown_provider',
              isRetryable: false,
              provider: target.provider,
            });
          }

          const staticMatch = providerInfo.staticModels?.find((m) => m.name === target.model);
          const dynamicModels = staticMatch
            ? []
            : await getModelList({ apiKeys, providerSettings, serverEnv }).catch(() => []);
          const modelDetails =
            staticMatch ??
            dynamicModels.find((m: ModelInfo) => m.name === target.model && m.provider === target.provider) ??
            buildServerManagedModelInfo(target);

          const dynamicMaxTokens = getCompletionTokenLimit(modelDetails);
          const validation = validateTokenLimits(modelDetails, dynamicMaxTokens);

          if (!validation.valid) {
            throw new ApiError(validation.error!, {
              status: 400,
              code: 'token_limit_exceeded',
              isRetryable: false,
              provider: target.provider,
            });
          }

          logger.info(`Generating response Provider: ${target.provider}, Model: ${modelDetails.name}`);

          const isReasoning = isReasoningModel(modelDetails.name);
          const baseParams = {
            system,
            messages: [
              {
                role: 'user' as const,
                content: `${message}`,
              },
            ],
            model: providerInfo.getModelInstance({
              model: modelDetails.name,
              serverEnv: serverEnv as any,
              apiKeys,
              providerSettings,
            }),
            maxOutputTokens: dynamicMaxTokens,
            toolChoice: 'none' as const,
          };

          const finalParams = isReasoning ? { ...baseParams, temperature: 1 } : { ...baseParams, temperature: 0 };
          return generateText(finalParams);
        },
        (_err, fallbackTarget) => {
          logger.warn(`Primary AI provider failed on /api/llmcall; falling back to ${fallbackTarget.provider}`);
        },
      );

      logger.info(`Generated response`);

      return new Response(JSON.stringify(toLlmCallResponse(result)), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
        },
      });
    } catch (error: unknown) {
      /*
       * Token-limit failures are the user's call to make, not a server fault, so
       * they get an actionable 400 rather than falling through to a 500 whose
       * message says only "An unexpected error occurred".
       */
      if (isTokenLimitFailure(error)) {
        return toApiErrorResponse(toTokenLimitError(activeProviderName));
      }

      if (error instanceof Error && error.message.includes('API key')) {
        return toApiErrorResponse(toMissingCredentialError(activeProviderName, error.message));
      }

      return toApiErrorResponse(error, activeProviderName);
    }
  }
}
