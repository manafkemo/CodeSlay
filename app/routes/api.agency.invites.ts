import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { handleAgencyInvites } from '~/lib/codeslay/agency/agency-handlers';

export async function loader({ request, context }: LoaderFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleAgencyInvites(request, env);
}

export async function action({ request, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleAgencyInvites(request, env);
}
