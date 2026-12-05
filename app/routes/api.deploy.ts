import type { ActionFunctionArgs } from 'react-router';
import { handleDeployPost } from '~/lib/codeslay/deploy/deploy-handlers';

export async function action({ request, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleDeployPost(request, env);
}
