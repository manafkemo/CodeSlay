import type { LoaderFunctionArgs } from 'react-router';
import { handleVerifyTls } from '~/lib/codeslay/deploy/deploy-handlers';

export async function loader({ request }: LoaderFunctionArgs) {
  return handleVerifyTls(request);
}
