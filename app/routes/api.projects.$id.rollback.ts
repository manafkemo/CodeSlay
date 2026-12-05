import type { ActionFunctionArgs } from 'react-router';
import { handleProjectRollback } from '~/lib/codeslay/auth-billing/snapshot-handlers';

export async function action({ request, params, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleProjectRollback(request, params.id || '', { env });
}
