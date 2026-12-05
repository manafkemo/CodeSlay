import { useStore } from '@nanostores/react';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { authUserAtom, openAuthModal } from '~/lib/codeslay/auth-billing/auth-store';
import { getMappedCloudProjectId } from '~/lib/codeslay/auth-billing/cloud-sync';
import {
  clearInsufficientCredits,
  closeVersionHistory,
  fetchProjectSnapshots,
  projectSnapshotsAtom,
  rollbackProjectVersion,
  versionHistoryOpenAtom,
} from '~/lib/codeslay/auth-billing/credits-client';

interface VersionHistoryDrawerProps {
  localKey: string;
}

function formatSnapshotTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const VersionHistoryDrawer: React.FC<VersionHistoryDrawerProps> = ({ localKey }) => {
  const isOpen = useStore(versionHistoryOpenAtom);
  const user = useStore(authUserAtom);
  const snapshots = useStore(projectSnapshotsAtom);
  const [loading, setLoading] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !user) {
      return;
    }

    setLoading(true);
    void fetchProjectSnapshots(localKey).finally(() => setLoading(false));
  }, [isOpen, user, localKey]);

  const calculateExpectedRefund = (targetIndex: number): number => {
    // Snapshots are sorted newest-first; indices 0..targetIndex-1 are subsequent versions
    return snapshots
      .slice(0, targetIndex)
      .filter((item) => !item.refunded && item.creditsSpent > 0)
      .reduce((sum, item) => sum + item.creditsSpent, 0);
  };

  const handleRollback = async (snapshotId: string, label: string) => {
    setRollingBackId(snapshotId);

    try {
      const result = await rollbackProjectVersion({ localKey, snapshotId });
      clearInsufficientCredits();

      if (result.refundedCredits > 0) {
        toast.success(`Restored version & refunded +${result.refundedCredits} credits`);
      } else {
        toast.success(`Restored version "${label}"`);
      }

      closeVersionHistory();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Rollback failed.');
    } finally {
      setRollingBackId(null);
    }
  };

  const projectId = getMappedCloudProjectId(localKey);

  return (
    <DialogRoot
      open={isOpen}
      onOpenChange={(open) => (!open ? closeVersionHistory() : versionHistoryOpenAtom.set(true))}
    >
      <Dialog onClose={closeVersionHistory} onBackdrop={closeVersionHistory} className="cs-modal-surface w-[480px] max-w-[94vw] rounded-xl shadow-2xl">
        <div className="p-5">
          <DialogTitle>
            <span className="i-ph:clock-counter-clockwise text-lg text-[#235451]" />
            <span>Version History & Rollback</span>
          </DialogTitle>
          <DialogDescription className="cs-text-muted mt-1 text-xs">
            Restore an earlier snapshot. Rolling back automatically refunds credits spent on rolled-back AI steps.
          </DialogDescription>

          {!user ? (
            <div className="cs-card-warm mt-4 rounded-lg p-4 text-center text-xs">
              <p className="cs-text-muted">
                Sign in to save cloud snapshots and unlock automatic credit refunds on rollback.
              </p>
              <button
                type="button"
                onClick={() => {
                  closeVersionHistory();
                  openAuthModal('register');
                }}
                className="cs-cta-button mt-3 rounded-lg px-3 py-1.5 font-semibold"
              >
                Sign In / Get Started
              </button>
            </div>
          ) : loading ? (
            <div className="cs-text-muted mt-4 py-6 text-center text-xs">Loading saved versions...</div>
          ) : !projectId || snapshots.length === 0 ? (
            <div className="cs-card-warm cs-text-muted mt-4 rounded-lg p-4 text-center text-xs">
              No saved snapshots for this project yet. Complete an AI prompt while signed in to create your first
              checkpoint.
            </div>
          ) : (
            <div className="mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
              {snapshots.map((snapshot, index) => {
                const refundable = calculateExpectedRefund(index);
                const isLatest = index === 0;

                return (
                  <div key={snapshot.id} className="cs-card-warm flex items-center justify-between gap-3 rounded-lg px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-medium">{snapshot.label}</span>
                        {isLatest && (
                          <span className="cs-badge-green rounded px-1.5 py-0.5 text-[10px] font-semibold">Current</span>
                        )}
                      </div>
                      <div className="cs-text-muted mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                        <span>{formatSnapshotTime(snapshot.createdAt)}</span>
                        <span className="font-mono text-[#141615]">
                          {snapshot.creditsSpent > 0 ? `-${snapshot.creditsSpent} credits` : '0 credits'}
                        </span>
                        {snapshot.refunded && (
                          <span className="cs-badge-green rounded px-1.5 py-0.5 text-[10px] font-medium">Refunded</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isLatest || rollingBackId === snapshot.id}
                      onClick={() => void handleRollback(snapshot.id, snapshot.label)}
                      className="cs-green-pill shrink-0 rounded-md px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {rollingBackId === snapshot.id
                        ? 'Restoring...'
                        : refundable > 0
                          ? `Rollback (+${refundable})`
                          : 'Rollback'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Dialog>
    </DialogRoot>
  );
};
