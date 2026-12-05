import type { ActionFunctionArgs } from 'react-router';
import { handlePortalFeedbackPost } from '~/lib/codeslay/agency/agency-handlers';

export async function action({ request, params }: ActionFunctionArgs) {
  return handlePortalFeedbackPost(request, params.token || '');
}
