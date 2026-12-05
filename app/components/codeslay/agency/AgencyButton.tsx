import React from 'react';
import { openAgencyModal } from '~/lib/codeslay/agency/agency-client';

export const AgencyButton: React.FC = () => {
  return (
    <button
      type="button"
      onClick={() => openAgencyModal()}
      title="Configure white-label agency branding and client portals"
      className="cs-green-pill mr-2 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
    >
      <span className="i-ph:buildings text-sm" style={{ color: 'var(--cs-brand-green, #235451)' }} />
      <span>Agency Portal</span>
    </button>
  );
};
