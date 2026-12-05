import type { ActionFunctionArgs } from 'react-router';
import { handleCreditsCharge } from '~/lib/codeslay/auth-billing/snapshot-handlers';

export async function action({ request, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleCreditsCharge(request, { env });
}
