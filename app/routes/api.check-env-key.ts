import type { LoaderFunction } from 'react-router';
import { isValidConfiguredSecret } from '~/lib/codeslay/ai-provider-config.server';
import { LLMManager } from '~/lib/modules/llm/manager';

export const loader: LoaderFunction = async ({ context, request }) => {
  const url = new URL(request.url);
  const provider = url.searchParams.get('provider');

  if (!provider) {
    return Response.json({ isSet: false });
  }

  const llmManager = LLMManager.getInstance(context?.cloudflare?.env as any);
  const providerInstance = llmManager.getProvider(provider);

  if (!providerInstance || !providerInstance.config.apiTokenKey) {
    return Response.json({ isSet: false });
  }

  const envVarName = providerInstance.config.apiTokenKey;

  /*
   * Enforce server-managed credentials strictly: never treat browser cookies as
   * deployment credentials.
   */
  const rawKey =
    (context?.cloudflare?.env as Record<string, any>)?.[envVarName] ||
    process.env[envVarName] ||
    llmManager.env[envVarName];

  return Response.json({ isSet: isValidConfiguredSecret(rawKey) });
};
