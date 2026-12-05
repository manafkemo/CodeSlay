import type { ActionFunctionArgs } from 'react-router';
import { handleAgencyInviteDelete } from '~/lib/codeslay/agency/agency-handlers';

export async function action({ request, params, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleAgencyInviteDelete(request, env, params.id || '');
}
