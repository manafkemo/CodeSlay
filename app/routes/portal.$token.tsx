import { useParams, type MetaFunction } from 'react-router';
import { ClientOnly } from 'remix-utils/client-only';
import { WhiteLabelPortalView } from '~/components/codeslay/agency/WhiteLabelPortalView';

export const meta: MetaFunction = () => {
  return [{ title: 'Client Review Portal' }];
};

export default function WhiteLabelClientPortalRoute() {
  const { token = '' } = useParams();

  return (
    <ClientOnly fallback={<div className="min-h-screen bg-slate-950" />}>
      {() => <WhiteLabelPortalView token={token} />}
    </ClientOnly>
  );
}
