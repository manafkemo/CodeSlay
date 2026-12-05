import type { ActionFunctionArgs } from 'react-router';
import { handleAuthRegister } from '~/lib/codeslay/auth-billing/http-handlers';

export async function action({ request, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleAuthRegister(request, { env });
}
