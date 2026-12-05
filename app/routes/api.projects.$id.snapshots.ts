import type { LoaderFunctionArgs } from 'react-router';
import { handleProjectSnapshots } from '~/lib/codeslay/auth-billing/snapshot-handlers';

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleProjectSnapshots(request, params.id || '', { env });
}
