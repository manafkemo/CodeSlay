import { useStore } from '@nanostores/react';
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { AuthModal } from './AuthModal';
import {
  authLoadingAtom,
  authUserAtom,
  cloudProjectsAtom,
  fetchCurrentUser,
  loadCloudProjectById,
  logoutAccount,
  openAuthModal,
  refreshCloudProjects,
} from '~/lib/codeslay/auth-billing/auth-store';
import { restoreCloudProjectToWorkbench, syncCurrentProjectToCloud } from '~/lib/codeslay/auth-billing/cloud-sync';
import { chatId, description } from '~/lib/persistence/useChatHistory';
import { workbenchStore } from '~/lib/stores/workbench';

export const HeaderAuthPill: React.FC = () => {
  const user = useStore(authUserAtom);
  const loading = useStore(authLoadingAtom);
  const cloudProjects = useStore(cloudProjectsAtom);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void fetchCurrentUser();
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }

    const onOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', onOutsideClick);

    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [menuOpen]);

  const handleLoadProject = async (projectId: string) => {
    setBusyId(projectId);

    try {
      const detail = await loadCloudProjectById(projectId);
      await restoreCloudProjectToWorkbench(detail);
      setMenuOpen(false);
      toast.success(`Loaded "${detail.title}" from cloud.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load cloud project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCurrent = async () => {
    const files = workbenchStore.files.get();

    if (Object.keys(files).length === 0) {
      toast.info('Open or generate a project before syncing to cloud.');
      return;
    }

    setBusyId('saving');

    try {
      await syncCurrentProjectToCloud({
        localKey: chatId.get() || 'default',
        title: description.get() || 'CodeSlay Project',
        files,
      });
      toast.success('Project synced to cloud SQLite.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Cloud sync failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (!user) {
    return (
      <>
        <button
          type="button"
          disabled={loading}
          onClick={() => openAuthModal('register')}
          className="cs-green-pill ml-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
        >
          <span className="i-ph:user-circle text-sm" style={{ color: 'var(--cs-brand-green, #235451)' }} />
          <span>Sign In / Get Started</span>
        </button>
        <AuthModal />
      </>
    );
  }

  const initial = (user.name || user.email || 'U').charAt(0).toUpperCase();

  return (
    <div ref={containerRef} className="relative ml-auto flex items-center">
      <button
        type="button"
        onClick={() => {
          setMenuOpen((prev) => !prev);

          if (!menuOpen) {
            void refreshCloudProjects();
          }
        }}
        className="cs-green-pill flex items-center gap-2 rounded-full px-2.5 py-1 text-xs"
      >
        <span
          className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white"
          style={{ backgroundColor: 'var(--cs-brand-accent, #EC5D3D)' }}
        >
          {initial}
        </span>
        <span className="max-w-[110px] truncate font-medium" style={{ color: 'var(--cs-text-primary, #141615)' }}>
          {user.name}
        </span>
        <span
          className="rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold text-white"
          style={{ backgroundColor: 'var(--cs-brand-green, #235451)' }}
        >
          {user.creditsBalance} credits
        </span>
      </button>

      {menuOpen && (
        <div className="cs-modal-surface absolute right-0 top-10 z-50 w-72 rounded-xl p-3 shadow-2xl">
          <div className="cs-border-divider flex items-center justify-between border-b pb-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold">{user.name}</div>
              <div className="cs-text-muted truncate text-[11px]">{user.email}</div>
            </div>
            <span className="cs-badge-green rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase">
              {user.plan}
            </span>
          </div>

          <div className="mt-2.5">
            <div className="cs-text-muted mb-1.5 flex items-center justify-between text-[11px] font-medium">
              <span>Cloud Projects ({cloudProjects.length})</span>
              <button
                type="button"
                onClick={() => void handleSaveCurrent()}
                disabled={busyId === 'saving'}
                className="font-semibold text-[#235451] hover:underline disabled:opacity-50"
              >
                {busyId === 'saving' ? 'Saving...' : 'Sync Active'}
              </button>
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {cloudProjects.length === 0 ? (
                <p className="cs-card-warm cs-text-muted rounded-md border-0 px-2.5 py-2 text-[11px]">
                  No cloud projects yet. Generate an app while signed in to sync automatically.
                </p>
              ) : (
                cloudProjects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    disabled={busyId === project.id}
                    onClick={() => void handleLoadProject(project.id)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-[#FAF6F1] disabled:opacity-50"
                  >
                    <span className="truncate">{project.title}</span>
                    <span className="ml-2 shrink-0 text-[10px] text-[#235451]">
                      {busyId === project.id ? 'Loading...' : 'Open'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              void logoutAccount();
            }}
            className="cs-green-pill mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium"
          >
            <span className="i-ph:sign-out text-sm" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
      <AuthModal />
    </div>
  );
};
