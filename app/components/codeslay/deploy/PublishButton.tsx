import React from 'react';
import { openPublishModal } from '~/lib/codeslay/deploy/deploy-client';

export const PublishButton: React.FC = () => {
  return (
    <button
      type="button"
      onClick={() => openPublishModal()}
      title="Publish your app to *.codeslay.site or connect a custom domain"
      className="cs-cta-button ml-1 flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium shadow-sm whitespace-nowrap"
    >
      <span className="i-ph:rocket-launch text-sm" />
      <span>Publish</span>
    </button>
  );
};
