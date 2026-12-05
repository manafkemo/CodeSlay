import type { LoaderFunctionArgs } from 'react-router';
import { handleAuthMe } from '~/lib/codeslay/auth-billing/http-handlers';

export async function loader({ request, context }: LoaderFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleAuthMe(request, { env });
}
