import type { LoaderFunctionArgs } from 'react-router';
import { handleGetProjectDeployment } from '~/lib/codeslay/deploy/deploy-handlers';

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleGetProjectDeployment(request, env, params.projectId || '');
}
