import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { handleProjectItem } from '~/lib/codeslay/auth-billing/project-handlers';

export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleProjectItem(request, params.id || '', { env });
}

export async function action({ request, params, context }: ActionFunctionArgs) {
  const env = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })?.cloudflare?.env;
  return handleProjectItem(request, params.id || '', { env });
}
