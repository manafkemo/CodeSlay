import React from 'react';
import type { WhiteLabelPortalDto } from '~/lib/codeslay/agency/agency-schema';

interface PortalFeedbackSidebarProps {
  brandColor: string;
  canComment: boolean;
  pinMode: boolean;
  targetOid: string;
  message: string;
  submitting: boolean;
  feedback: WhiteLabelPortalDto['feedback'];
  onTogglePinMode: () => void;
  onChangeMessage: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const PortalFeedbackSidebar: React.FC<PortalFeedbackSidebarProps> = ({
  brandColor,
  canComment,
  pinMode,
  targetOid,
  message,
  submitting,
  feedback,
  onTogglePinMode,
  onChangeMessage,
  onSubmit,
}) => {
  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white text-slate-900">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-900">
        Review Notes ({feedback.length})
      </div>

      {canComment && (
        <form onSubmit={onSubmit} className="space-y-2.5 border-b border-slate-200 p-4 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePinMode}
              className="rounded px-2.5 py-1 text-[11px] font-medium transition-colors"
              style={
                pinMode
                  ? { backgroundColor: brandColor, color: '#ffffff' }
                  : { backgroundColor: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1' }
              }
            >
              {pinMode ? 'Click element in preview...' : 'Pin Element'}
            </button>
            {targetOid && (
              <span
                className="truncate rounded px-2 py-0.5 font-mono text-[10px] font-medium"
                style={{ backgroundColor: '#f8fafc', color: brandColor, border: '1px solid #e2e8f0' }}
              >
                {targetOid}
              </span>
            )}
          </div>
          <textarea
            rows={3}
            required
            value={message}
            onChange={(e) => onChangeMessage(e.target.value)}
            placeholder="Write feedback or requested changes..."
            aria-label="Feedback message"
            className="w-full rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-900 outline-none focus:border-slate-400"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md py-1.5 font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: brandColor }}
          >
            {submitting ? 'Sending...' : 'Submit Feedback'}
          </button>
        </form>
      )}

      <div className="flex-1 space-y-2.5 overflow-y-auto bg-slate-50/50 p-4 text-xs">
        {feedback.length === 0 ? (
          <p className="text-slate-500">No review notes yet.</p>
        ) : (
          feedback.map((item) => (
            <div key={item.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-medium text-slate-900">{item.clientName}</span>
                <span>{item.status}</span>
              </div>
              {item.targetOid && (
                <p className="mt-1 font-mono text-[10px]" style={{ color: brandColor }}>
                  Target: {item.targetOid}
                </p>
              )}
              <p className="mt-1.5 text-slate-700">{item.message}</p>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
