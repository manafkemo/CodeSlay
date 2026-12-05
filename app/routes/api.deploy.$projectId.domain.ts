import type { ActionFunctionArgs } from 'react-router';
import { handleConnectCustomDomain } from '~/lib/codeslay/deploy/deploy-handlers';

export async function action({ request, params, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleConnectCustomDomain(request, env, params.projectId || '');
}
