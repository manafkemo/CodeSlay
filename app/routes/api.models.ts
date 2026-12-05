import {
  buildServerManagedModelInfo,
  resolveServerAiExecutionTargets,
  resolveServerAiProviderConfig,
} from '~/lib/codeslay/ai-provider-config.server';
import { LLMManager } from '~/lib/modules/llm/manager';
import type { ModelInfo } from '~/lib/modules/llm/types';
import type { ProviderInfo } from '~/types/model';

function toProviderInfo(llmManager: LLMManager, providerName: string): ProviderInfo {
  const provider = llmManager.getProvider(providerName) ?? llmManager.getDefaultProvider();

  return {
    name: provider.name,
    staticModels: provider.staticModels,
    getApiKeyLink: provider.getApiKeyLink,
    labelForGetApiKey: provider.labelForGetApiKey,
    icon: provider.icon,
  };
}

export async function loader({
  params,
  context,
}: {
  request: Request;
  params: { provider?: string };
  context: {
    cloudflare?: {
      env: Record<string, string>;
    };
  };
}): Promise<Response> {
  const llmManager = LLMManager.getInstance(context.cloudflare?.env);
  const aiConfig = resolveServerAiProviderConfig(context.cloudflare?.env);
  const targets = resolveServerAiExecutionTargets(context.cloudflare?.env);

  const defaultProvider = toProviderInfo(llmManager, aiConfig.primary.provider);
  const allowedProviderNames = Array.from(new Set(targets.map((target) => target.provider)));
  const providers = allowedProviderNames.map((name) => toProviderInfo(llmManager, name));

  const filteredTargets = params.provider
    ? targets.filter((target) => target.provider.toLowerCase() === params.provider?.toLowerCase())
    : targets;

  const modelList: ModelInfo[] = filteredTargets.map((target) => buildServerManagedModelInfo(target));

  return Response.json({
    modelList,
    providers,
    defaultProvider,
  });
}
