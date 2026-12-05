import { DEFAULT_PROVIDER_NAME, PROVIDER_METADATA } from '~/lib/modules/llm/provider-metadata';
import type { ModelInfo } from '~/lib/modules/llm/types';
import { DEFAULT_MODEL } from '~/utils/constants';

export interface ServerAiRouteTarget {
  provider: string;
  model: string;
}

export interface ServerAiProviderConfig {
  primary: ServerAiRouteTarget;
  fallback: ServerAiRouteTarget | null;
  configuredProviders: string[];
}

const AUTO_DETECT_PROVIDERS = [
  'Anthropic',
  'OpenAI',
  'Google',
  'Groq',
  'OpenRouter',
  'Deepseek',
  'Mistral',
  'xAI',
  'Together',
  'Cerebras',
  'Fireworks',
  'Cohere',
  'Perplexity',
  'Hyperbolic',
  'Moonshot',
  'Z.ai',
  'Github',
  'HuggingFace',
  'AmazonBedrock',
] as const;

const PREFERRED_DEFAULT_MODELS: Record<string, string> = {
  Anthropic: 'claude-sonnet-4-6',
  OpenAI: 'gpt-4o',
  Google: 'gemini-2.5-pro',
  Groq: 'llama-3.3-70b-versatile',
  OpenRouter: 'anthropic/claude-3.5-sonnet',
  Deepseek: 'deepseek-chat',
  Mistral: 'mistral-large-latest',
  xAI: 'grok-4',
  Together: 'meta-llama/Llama-3.2-90B-Vision-Instruct-Turbo',
  Cerebras: 'qwen3-coder-480b',
  Fireworks: 'accounts/fireworks/models/qwen3-coder-480b-a35b-instruct',
  Cohere: 'command-r-plus-08-2024',
  Perplexity: 'sonar-pro',
  Hyperbolic: 'Qwen/Qwen2.5-Coder-32B-Instruct',
  Moonshot: 'kimi-latest',
  'Z.ai': 'glm-4.6',
  Github: 'openai/gpt-4o',
  HuggingFace: 'Qwen/Qwen2.5-Coder-32B-Instruct',
  AmazonBedrock: 'anthropic.claude-3-5-sonnet-20241022-v2:0',
};

const CANONICAL_PROVIDER_MAP = new Map(
  Object.keys(PROVIDER_METADATA).map((key) => [key.toLowerCase(), key]),
);

function assignStringValues(target: Record<string, string>, source?: Record<string, unknown>) {
  if (!source) {
    return;
  }

  for (const [key, value] of Object.entries(source)) {
    if (typeof value === 'string' && value.length > 0) {
      target[key] = value;
    }
  }
}

export function isValidConfiguredSecret(value?: string): boolean {
  const trimmed = value?.trim();

  if (!trimmed) {
    return false;
  }

  const lower = trimmed.toLowerCase();
  return !lower.startsWith('your_') && !lower.endsWith('_here') && !lower.includes('your_api_key');
}

export function readServerAiEnv(cloudflareEnv?: unknown): Record<string, string> {
  const merged: Record<string, string> = {};
  assignStringValues(merged, typeof process !== 'undefined' ? process.env : undefined);
  if (cloudflareEnv && typeof cloudflareEnv === 'object') {
    assignStringValues(merged, cloudflareEnv as Record<string, unknown>);
  }
  return merged;
}

export function normalizeProviderName(rawName: string): string {
  const trimmed = rawName.trim();
  return CANONICAL_PROVIDER_MAP.get(trimmed.toLowerCase()) ?? trimmed;
}

export function getDefaultModelForProvider(providerName: string): string {
  if (PREFERRED_DEFAULT_MODELS[providerName]) {
    return PREFERRED_DEFAULT_MODELS[providerName];
  }

  const meta = (PROVIDER_METADATA as Record<string, { staticModels?: Array<{ name: string }> }>)[providerName];
  return meta?.staticModels?.[0]?.name || DEFAULT_MODEL;
}

export function detectConfiguredServerProviders(serverEnv: Record<string, string>): string[] {
  const configured: string[] = [];

  for (const providerName of AUTO_DETECT_PROVIDERS) {
    const meta = (PROVIDER_METADATA as Record<string, { config?: { apiTokenKey?: string; baseUrlKey?: string } }>)[
      providerName
    ];
    const tokenKey = meta?.config?.apiTokenKey;

    if (tokenKey && isValidConfiguredSecret(serverEnv[tokenKey])) {
      configured.push(providerName);
    }
  }

  return configured;
}

export function resolveServerAiProviderConfig(cloudflareEnv?: unknown): ServerAiProviderConfig {
  const serverEnv = readServerAiEnv(cloudflareEnv);
  const configuredProviders = detectConfiguredServerProviders(serverEnv);

  const rawDefaultProvider = serverEnv.CODESLAY_DEFAULT_PROVIDER?.trim();
  const primaryProvider = rawDefaultProvider
    ? normalizeProviderName(rawDefaultProvider)
    : configuredProviders[0] || DEFAULT_PROVIDER_NAME;

  const rawDefaultModel = serverEnv.CODESLAY_DEFAULT_MODEL?.trim();
  const primaryModel = rawDefaultModel || getDefaultModelForProvider(primaryProvider);

  const rawFallbackProvider = serverEnv.CODESLAY_FALLBACK_PROVIDER?.trim();
  const rawFallbackModel = serverEnv.CODESLAY_FALLBACK_MODEL?.trim();

  let fallback: ServerAiRouteTarget | null = null;

  if (rawFallbackProvider || rawFallbackModel) {
    const fallbackProvider = rawFallbackProvider ? normalizeProviderName(rawFallbackProvider) : primaryProvider;
    const fallbackModel = rawFallbackModel || getDefaultModelForProvider(fallbackProvider);

    if (fallbackProvider !== primaryProvider || fallbackModel !== primaryModel) {
      fallback = { provider: fallbackProvider, model: fallbackModel };
    }
  }

  return {
    primary: { provider: primaryProvider, model: primaryModel },
    fallback,
    configuredProviders,
  };
}

export function resolveServerAiExecutionTargets(cloudflareEnv?: unknown): ServerAiRouteTarget[] {
  const config = resolveServerAiProviderConfig(cloudflareEnv);
  return config.fallback ? [config.primary, config.fallback] : [config.primary];
}

export function buildServerManagedModelInfo(target: ServerAiRouteTarget): ModelInfo {
  const meta = (PROVIDER_METADATA as Record<string, { staticModels?: ModelInfo[] }>)[target.provider];
  return (
    meta?.staticModels?.find((model) => model.name === target.model) ?? {
      name: target.model,
      label: target.model,
      provider: target.provider,
      maxTokenAllowed: 128000,
      maxCompletionTokens: 16384,
    }
  );
}

export async function executeWithAiFallback<T>(
  config: ServerAiProviderConfig,
  runner: (target: ServerAiRouteTarget) => Promise<T>,
  onFallback?: (error: unknown, fallbackTarget: ServerAiRouteTarget) => void,
): Promise<T> {
  try {
    return await runner(config.primary);
  } catch (primaryError) {
    if (!config.fallback) {
      throw primaryError;
    }

    onFallback?.(primaryError, config.fallback);
    return runner(config.fallback);
  }
}
