import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import {
  createClientInviteRequest,
  revokeClientInviteRequest,
  type AgencyDashboardData,
} from '~/lib/codeslay/agency/agency-client';
import type { InvitePermission } from '~/lib/codeslay/agency/agency-schema';

interface AgencyInvitesTabProps {
  data: AgencyDashboardData;
  onRefresh: () => void;
}

const PERMISSION_LABELS: Record<InvitePermission, string> = {
  view: 'View Only',
  comment: 'Comment / Pin Feedback',
  visual_edit: 'Visual Edit',
};

export const AgencyInvitesTab: React.FC<AgencyInvitesTabProps> = ({ data, onRefresh }) => {
  const [projectId, setProjectId] = useState(data.projects[0]?.id || '');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [permission, setPermission] = useState<InvitePermission>('comment');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!projectId && data.projects[0]?.id) {
      setProjectId(data.projects[0].id);
    }
  }, [data.projects, projectId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !clientName.trim()) return;
    setSubmitting(true);
    try {
      const invite = await createClientInviteRequest({
        projectId,
        clientName: clientName.trim(),
        clientEmail: clientEmail.trim() || null,
        permission,
      });
      setClientName('');
      setClientEmail('');
      toast.success(`Invite created for ${invite.clientName}`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create client invite.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (portalUrl: string) => {
    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${portalUrl}` : portalUrl;
    await navigator.clipboard.writeText(fullUrl).catch(() => undefined);
    toast.success('Client portal link copied');
  };

  const handleRevoke = async (inviteId: string) => {
    try {
      await revokeClientInviteRequest(inviteId);
      toast.info('Invite link revoked');
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke invite.');
    }
  };

  if (!data.agency) {
    return (
      <div className="cs-card-warm cs-text-muted rounded-lg p-4 text-xs">
        Save your agency branding profile first before generating white-label client invite links.
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      <form onSubmit={handleCreate} className="cs-card-warm space-y-2.5 rounded-lg p-3">
        <p className="font-medium">Invite Client</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            aria-label="Project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="cs-input-surface rounded-md px-2.5 py-1.5 outline-none"
          >
            {data.projects.length === 0 ? (
              <option value="">No saved cloud projects yet</option>
            ) : (
              data.projects.map((proj) => (
                <option key={proj.id} value={proj.id}>{proj.title}</option>
              ))
            )}
          </select>
          <select
            aria-label="Permission"
            value={permission}
            onChange={(e) => setPermission(e.target.value as InvitePermission)}
            className="cs-input-surface rounded-md px-2.5 py-1.5 outline-none"
          >
            <option value="view">View Only</option>
            <option value="comment">Comment / Pin Feedback</option>
            <option value="visual_edit">Visual Edit</option>
          </select>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            required
            placeholder="Client Name *"
            aria-label="Client Name"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            className="cs-input-surface rounded-md px-2.5 py-1.5 outline-none"
          />
          <input
            type="email"
            placeholder="Client Email (optional)"
            aria-label="Client Email"
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
            className="cs-input-surface rounded-md px-2.5 py-1.5 outline-none"
          />
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={submitting || !projectId} className="cs-cta-button rounded-md px-3 py-1.5 font-medium disabled:opacity-50">
            {submitting ? 'Generating...' : 'Generate Invite Link'}
          </button>
        </div>
      </form>

      <div className="max-h-40 space-y-2 overflow-y-auto">
        {data.invites.map((inv) => (
          <div key={inv.id} className="cs-card-warm flex items-center justify-between gap-2 rounded px-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-medium">
                {inv.clientName} · <span className="cs-text-muted">{inv.projectTitle}</span>
              </p>
              <p className="cs-text-muted text-[11px]">{PERMISSION_LABELS[inv.permission]}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button type="button" onClick={() => void handleCopy(inv.portalUrl)} className="cs-green-pill rounded px-2 py-1 text-[11px]">
                Copy Link
              </button>
              <a href={inv.portalUrl} target="_blank" rel="noreferrer" className="cs-badge-green rounded px-2 py-1 text-[11px] font-medium">
                Open
              </a>
              <button type="button" onClick={() => void handleRevoke(inv.id)} className="rounded border border-red-500/30 px-2 py-1 text-[11px] text-red-600 hover:bg-red-50">
                Revoke
              </button>
            </div>
          </div>
        ))}
      </div>

      {data.feedback.length > 0 && (
        <div className="cs-border-divider space-y-1.5 border-t pt-3">
          <p className="font-medium">Client Feedback ({data.feedback.length})</p>
          <div className="max-h-32 space-y-1.5 overflow-y-auto">
            {data.feedback.map((item) => (
              <div key={item.id} className="cs-card-warm rounded p-2 text-[11px]">
                <div className="cs-text-muted flex items-center justify-between">
                  <span>{item.targetOid ? `Pinned: ${item.targetOid}` : 'General note'}</span>
                  <span>{item.status}</span>
                </div>
                <p className="mt-0.5">{item.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
