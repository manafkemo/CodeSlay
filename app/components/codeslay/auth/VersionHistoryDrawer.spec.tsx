import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'react-toastify';
import { VersionHistoryDrawer } from './VersionHistoryDrawer';
import { authUserAtom } from '~/lib/codeslay/auth-billing/auth-store';
import { setMappedCloudProjectId } from '~/lib/codeslay/auth-billing/cloud-sync';
import { projectSnapshotsAtom, versionHistoryOpenAtom } from '~/lib/codeslay/auth-billing/credits-client';

vi.mock('~/lib/stores/previews', () => ({
  usePreviewStore: () => ({ refreshAllPreviews: vi.fn() }),
}));

vi.mock('~/lib/codeslay/auth-billing/cloud-sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/lib/codeslay/auth-billing/cloud-sync')>();
  return {
    ...actual,
    restoreCloudProjectToWorkbench: vi.fn(async () => undefined),
  };
});

describe('VersionHistoryDrawer rollback & refund UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    authUserAtom.set(null);
    projectSnapshotsAtom.set([]);
    versionHistoryOpenAtom.set(false);
    localStorage.clear();
  });

  it('lists snapshots, executes rollback, updates balance, and displays refund toast', async () => {
    authUserAtom.set({
      id: 'user-1',
      email: 'dev@codeslay.dev',
      name: 'Manaf',
      plan: 'pro',
      creditsBalance: 40,
      createdAt: '2026-12-03T00:00:00Z',
    });
    setMappedCloudProjectId('chat-1', 'proj-1');
    versionHistoryOpenAtom.set(true);

    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 1 as never);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('/snapshots')) {
        return Response.json({
          snapshots: [
            { id: 'snap-2', projectId: 'proj-1', label: 'Hero section', creditsSpent: 5, refunded: false, createdAt: '2026-12-03T10:05:00Z' },
            { id: 'snap-1', projectId: 'proj-1', label: 'Initial build', creditsSpent: 5, refunded: false, createdAt: '2026-12-03T10:00:00Z' },
          ],
        });
      }

      if (url.includes('/rollback')) {
        return Response.json({
          project: { id: 'proj-1', title: 'App', files: {}, updatedAt: '2026-12-03T10:06:00Z', createdAt: '2026-12-03T10:00:00Z' },
          restoredSnapshotId: 'snap-1',
          refundedCredits: 5,
          refundedSnapshotCount: 1,
          creditsBalance: 45,
        });
      }

      return Response.json({});
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<VersionHistoryDrawer localKey="chat-1" />);

    expect(await screen.findByText('Initial build')).toBeDefined();
    const rollbackBtn = screen.getByRole('button', { name: /Rollback \(\+5\)/i });
    fireEvent.click(rollbackBtn);

    await waitFor(() => {
      expect(authUserAtom.get()?.creditsBalance).toBe(45);
      expect(toastSpy).toHaveBeenCalledWith('Restored version & refunded +5 credits');
    });
  });
});
