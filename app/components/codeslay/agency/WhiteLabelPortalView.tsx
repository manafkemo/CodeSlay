import React, { useEffect, useRef, useState } from 'react';
import { fetchClientPortal, submitPortalFeedbackRequest } from '~/lib/codeslay/agency/agency-client';
import type { WhiteLabelPortalDto } from '~/lib/codeslay/agency/agency-schema';
import { PortalFeedbackSidebar } from './PortalFeedbackSidebar';

interface WhiteLabelPortalViewProps {
  token: string;
  initialPortal?: WhiteLabelPortalDto | null;
}

const PERM_BADGE: Record<string, string> = {
  view: 'View Only',
  comment: 'Comment & Pin',
  visual_edit: 'Visual Review',
};

export const WhiteLabelPortalView: React.FC<WhiteLabelPortalViewProps> = ({ token, initialPortal = null }) => {
  const [portal, setPortal] = useState<WhiteLabelPortalDto | null>(initialPortal);
  const [loading, setLoading] = useState(!initialPortal);
  const [error, setError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(true);
  const [pinMode, setPinMode] = useState(false);
  const [targetOid, setTargetOid] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (initialPortal) return;
    setLoading(true);
    setError(null);
    void fetchClientPortal(token)
      .then((res) => setPortal(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load portal.'))
      .finally(() => setLoading(false));
  }, [token, initialPortal]);

  useEffect(() => {
    if (portal && typeof document !== 'undefined') {
      document.title = `${portal.agency.name} — ${portal.project.title}`;
      const iconLinks = document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"]');
      iconLinks.forEach((link) => {
        link.href = portal.agency.logoUrl || 'data:,';
      });
    }
  }, [portal]);

  useEffect(() => {
    const frame = iframeRef.current;
    if (!frame || !pinMode) return;
    try {
      const doc = frame.contentDocument;
      if (!doc) return;
      const onClick = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
        const el = ev.target as HTMLElement | null;
        const oid = el?.closest?.('[data-cs-oid]')?.getAttribute('data-cs-oid') || el?.tagName?.toLowerCase() || '';
        if (oid) {
          setTargetOid(oid);
          setPinMode(false);
        }
      };
      doc.addEventListener('click', onClick, true);
      return () => doc.removeEventListener('click', onClick, true);
    } catch {
      return undefined;
    }
  }, [pinMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || !portal) return;
    setSubmitting(true);
    try {
      const created = await submitPortalFeedbackRequest(token, {
        targetOid: targetOid.trim() || null,
        message: message.trim(),
      });
      setPortal((prev) => (prev ? { ...prev, feedback: [created, ...prev.feedback] } : prev));
      setMessage('');
      setTargetOid('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading client portal...
      </div>
    );
  }

  if (error || !portal) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-semibold">Portal Unavailable</h1>
          <p className="mt-2 text-xs text-slate-500">{error || 'This review link is no longer active.'}</p>
        </div>
      </div>
    );
  }

  const accentColor = portal.agency.brandColor || '#235451';

  return (
    <div className="flex h-screen flex-col bg-slate-50 text-slate-900">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-3 min-w-0">
          {portal.agency.logoUrl && (
            <img src={portal.agency.logoUrl} alt={portal.agency.name} className="h-7 w-auto rounded object-contain" />
          )}
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-slate-900">{portal.agency.name}</div>
            <div className="truncate text-xs text-slate-500">{portal.project.title}</div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700 sm:inline-block">
            {portal.invite.clientName} · {PERM_BADGE[portal.invite.permission] || portal.invite.permission}
          </span>
          {portal.agency.supportEmail && (
            <a
              href={`mailto:${portal.agency.supportEmail}`}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50"
            >
              Support
            </a>
          )}
          <button
            type="button"
            onClick={() => setReviewOpen((prev) => !prev)}
            className="rounded-md px-3 py-1.5 font-medium text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: accentColor }}
          >
            {reviewOpen ? 'Hide Feedback' : `Feedback (${portal.feedback.length})`}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="relative flex-1 bg-slate-100">
          {portal.project.liveSiteUrl ? (
            <iframe
              ref={iframeRef}
              title={portal.project.title}
              src={portal.project.liveSiteUrl}
              className="h-full w-full border-0 bg-white"
            />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-xs text-slate-500">
              No live build has been published for this project yet.
            </div>
          )}
        </main>

        {reviewOpen && (
          <PortalFeedbackSidebar
            brandColor={accentColor}
            canComment={portal.invite.permission !== 'view'}
            pinMode={pinMode}
            targetOid={targetOid}
            message={message}
            submitting={submitting}
            feedback={portal.feedback}
            onTogglePinMode={() => setPinMode((prev) => !prev)}
            onChangeMessage={setMessage}
            onSubmit={handleSubmit}
          />
        )}
      </div>
    </div>
  );
};
