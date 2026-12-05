import type { LoaderFunctionArgs } from 'react-router';
import { handlePortalGet } from '~/lib/codeslay/agency/agency-handlers';

export async function loader({ params }: LoaderFunctionArgs) {
  return handlePortalGet(params.token || '');
}
