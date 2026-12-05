import { useStore } from '@nanostores/react';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { authUserAtom, openAuthModal } from '~/lib/codeslay/auth-billing/auth-store';
import { setInsufficientCredits } from '~/lib/codeslay/auth-billing/credits-client';
import {
  closePublishModal,
  currentDeploymentAtom,
  DeployClientError,
  fetchProjectDeployment,
  publishModalOpenAtom,
  publishProjectRequest,
  suggestSlugFromTitle,
} from '~/lib/codeslay/deploy/deploy-client';
import { CustomDomainPanel } from './CustomDomainPanel';

interface PublishModalProps {
  localKey: string;
  title?: string;
  files: Record<string, unknown>;
}

export const PublishModal: React.FC<PublishModalProps> = ({ localKey, title, files }) => {
  const isOpen = useStore(publishModalOpenAtom);
  const user = useStore(authUserAtom);
  const deployment = useStore(currentDeploymentAtom);

  const [slugInput, setSlugInput] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setErrorMessage(null);

    if (user) {
      void fetchProjectDeployment(localKey).then((existing) => {
        setSlugInput(existing?.slug || suggestSlugFromTitle(title || 'codeslay-app'));
      });
    } else {
      setSlugInput(suggestSlugFromTitle(title || 'codeslay-app'));
    }
  }, [isOpen, user, localKey, title]);

  const handlePublish = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setPublishing(true);

    try {
      const result = await publishProjectRequest({ localKey, title: title || 'CodeSlay App', slug: slugInput.trim(), files });
      setSlugInput(result.deployment.slug);
      toast.success(`Published v${result.deployment.version} to ${result.deployment.liveUrl}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to publish site.';
      setErrorMessage(message);
      if (err instanceof DeployClientError && err.statusCode === 402 && user) {
        setInsufficientCredits({ creditsBalance: user.creditsBalance, requiredCredits: 1, message });
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Live URL copied to clipboard');
    } catch {
      toast.error('Unable to copy URL');
    }
  };

  return (
    <DialogRoot open={isOpen} onOpenChange={(open) => (!open ? closePublishModal() : undefined)}>
      <Dialog className="cs-modal-surface w-[92vw] max-w-lg rounded-xl p-5 shadow-2xl">
        <DialogTitle>Publish Site</DialogTitle>
        <DialogDescription className="cs-text-muted">
          Ship a static snapshot of your project to a dedicated <span className="font-mono">.codeslay.site</span>{' '}
          subdomain or connect your own custom domain.
        </DialogDescription>

        {!user ? (
          <div className="cs-card-warm mt-4 space-y-3 rounded-lg p-4 text-xs">
            <p className="cs-text-muted">
              Sign in with your paid CodeSlay account to publish live sites and manage custom domains.
            </p>
            <button
              type="button"
              onClick={() => {
                closePublishModal();
                openAuthModal('login');
              }}
              className="cs-cta-button rounded-md px-3 py-1.5 text-xs font-medium"
            >
              Sign In to Publish
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <form onSubmit={handlePublish} className="space-y-3">
              <div>
                <label className="cs-text-muted mb-1 block text-xs font-medium">Subdomain Address</label>
                <div className="cs-input-warm flex items-center overflow-hidden rounded-md">
                  <input
                    type="text"
                    value={slugInput}
                    onChange={(e) => setSlugInput(e.target.value)}
                    placeholder="my-app"
                    aria-label="Subdomain slug"
                    className="flex-1 bg-transparent px-3 py-2 text-xs outline-none"
                  />
                  <span className="cs-border-divider cs-text-muted border-l bg-[#F2ECE4] px-3 py-2 font-mono text-xs">
                    .codeslay.site
                  </span>
                </div>
              </div>

              {errorMessage && (
                <div className="rounded-md border border-red-500/30 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {errorMessage}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => closePublishModal()} className="cs-green-pill rounded-md px-3 py-1.5 text-xs font-medium">
                  Close
                </button>
                <button type="submit" disabled={publishing} className="cs-cta-button rounded-md px-3.5 py-1.5 text-xs font-medium disabled:opacity-50">
                  {publishing ? 'Publishing...' : deployment ? `Republish (v${deployment.version + 1})` : 'Publish Site'}
                </button>
              </div>
            </form>

            {deployment && (
              <div className="cs-border-divider space-y-3 border-t pt-4">
                <div className="cs-card-warm flex items-center justify-between gap-2 rounded-lg p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#235451]">
                      <span className="inline-block h-2 w-2 rounded-full bg-[#235451]" />
                      <span>Live (v{deployment.version})</span>
                    </div>
                    <p className="truncate font-mono text-xs">{deployment.liveUrl}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button type="button" onClick={() => void handleCopyUrl(deployment.liveUrl)} className="cs-green-pill rounded px-2 py-1 text-[11px]">
                      Copy URL
                    </button>
                    <a href={deployment.previewUrl} target="_blank" rel="noreferrer" className="cs-badge-green rounded px-2 py-1 text-[11px] font-medium">
                      Open
                    </a>
                  </div>
                </div>

                <CustomDomainPanel deployment={deployment} />
              </div>
            )}
          </div>
        )}
      </Dialog>
    </DialogRoot>
  );
};
