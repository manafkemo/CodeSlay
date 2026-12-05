import { useStore } from '@nanostores/react';
import React from 'react';
import { openAuthModal } from '~/lib/codeslay/auth-billing/auth-store';
import {
  clearInsufficientCredits,
  insufficientCreditsAtom,
  openVersionHistory,
} from '~/lib/codeslay/auth-billing/credits-client';

export const OutOfCreditsBanner: React.FC = () => {
  const alert = useStore(insufficientCreditsAtom);

  if (!alert) {
    return null;
  }

  return (
    <div
      role="alert"
      className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs"
      style={{
        backgroundColor: 'var(--cs-bg-surface, #FFFFFF)',
        borderColor: 'var(--cs-brand-accent, #EC5D3D)',
        color: 'var(--cs-text-primary, #141615)',
      }}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span className="i-ph:warning-circle text-lg shrink-0 mt-0.5" style={{ color: 'var(--cs-brand-accent, #EC5D3D)' }} />
        <div className="min-w-0">
          <div className="font-semibold" style={{ color: 'var(--cs-text-primary, #141615)' }}>
            Paid Plan &amp; Credits Required ({alert.creditsBalance} remaining / {alert.requiredCredits} required)
          </div>
          <div style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
            {alert.message} Purchase credits or upgrade to Pro or Agency (or roll back a snapshot to refund unused credits).
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => openVersionHistory()}
          className="cs-green-pill rounded-md px-2.5 py-1 text-xs font-medium"
        >
          History / Rollback
        </button>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="cs-cta-button rounded-md px-2.5 py-1 text-xs font-semibold"
        >
          Upgrade to Pro / Agency
        </button>
        <button
          type="button"
          onClick={() => clearInsufficientCredits()}
          aria-label="Dismiss credits warning"
          className="rounded p-1 hover:opacity-75"
          style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}
        >
          ×
        </button>
      </div>
    </div>
  );
};
