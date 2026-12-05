import { useStore } from '@nanostores/react';
import React, { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { authUserAtom, openAuthModal } from '~/lib/codeslay/auth-billing/auth-store';
import {
  AgencyClientError,
  agencyModalOpenAtom,
  closeAgencyModal,
  fetchAgencyDashboard,
  type AgencyDashboardData,
} from '~/lib/codeslay/agency/agency-client';
import { AgencyInvitesTab } from './AgencyInvitesTab';
import { AgencyProfileTab } from './AgencyProfileTab';

export const AgencyPortalModal: React.FC = () => {
  const isOpen = useStore(agencyModalOpenAtom);
  const user = useStore(authUserAtom);

  const [tab, setTab] = useState<'profile' | 'invites'>('profile');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AgencyDashboardData>({
    agency: null,
    projects: [],
    invites: [],
    feedback: [],
  });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAgencyDashboard();
      setData(result);
    } catch (err) {
      if (err instanceof AgencyClientError && err.statusCode === 402) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load agency dashboard.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && user) {
      void loadDashboard();
    }
  }, [isOpen, user, loadDashboard]);

  return (
    <DialogRoot open={isOpen} onOpenChange={(open) => (!open ? closeAgencyModal() : undefined)}>
      <Dialog className="cs-modal-surface w-[94vw] max-w-2xl rounded-xl border p-5 shadow-2xl">
        <DialogTitle>
          <span style={{ color: 'var(--cs-text-primary, #141615)' }}>White-Label Agency Portal</span>
        </DialogTitle>
        <DialogDescription style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
          Brand client review portals with your studio identity and manage project invites.
        </DialogDescription>

        {!user ? (
          <div
            className="mt-4 space-y-3 rounded-lg border p-4 text-xs"
            style={{
              backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
              borderColor: 'var(--cs-border-subtle, #E5DFD7)',
            }}
          >
            <p style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
              Sign in to configure agency branding and invite clients to private review portals.
            </p>
            <button
              type="button"
              onClick={() => {
                closeAgencyModal();
                openAuthModal('login');
              }}
              className="cs-cta-button rounded-md px-3 py-1.5 font-medium"
            >
              Sign In
            </button>
          </div>
        ) : error ? (
          <div
            className="mt-4 rounded-lg border p-4 text-xs"
            style={{
              backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
              borderColor: 'var(--cs-brand-accent, #EC5D3D)',
              color: 'var(--cs-brand-accent, #EC5D3D)',
            }}
          >
            {error}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex gap-2 border-b pb-2 text-xs" style={{ borderColor: 'var(--cs-border-subtle, #E5DFD7)' }}>
              <button
                type="button"
                onClick={() => setTab('profile')}
                className={tab === 'profile' ? 'rounded-md px-3 py-1.5 font-medium text-white' : 'px-3 py-1.5 font-medium'}
                style={
                  tab === 'profile'
                    ? { backgroundColor: 'var(--cs-brand-green, #235451)' }
                    : { color: 'var(--cs-text-muted, #5C5E5C)' }
                }
              >
                Branding Profile
              </button>
              <button
                type="button"
                onClick={() => setTab('invites')}
                className={tab === 'invites' ? 'rounded-md px-3 py-1.5 font-medium text-white' : 'px-3 py-1.5 font-medium'}
                style={
                  tab === 'invites'
                    ? { backgroundColor: 'var(--cs-brand-green, #235451)' }
                    : { color: 'var(--cs-text-muted, #5C5E5C)' }
                }
              >
                Client Invites ({data.invites.length})
              </button>
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
                Loading portal settings...
              </div>
            ) : tab === 'profile' ? (
              <AgencyProfileTab
                agency={data.agency}
                onSaved={(agency) => setData((prev) => ({ ...prev, agency }))}
              />
            ) : (
              <AgencyInvitesTab data={data} onRefresh={() => void loadDashboard()} />
            )}
          </div>
        )}
      </Dialog>
    </DialogRoot>
  );
};
