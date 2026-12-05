import { atom } from 'nanostores';
import { authUserAtom, refreshCloudProjects } from './auth-store.ts';
import { getMappedCloudProjectId, restoreCloudProjectToWorkbench, setMappedCloudProjectId } from './cloud-sync.ts';
import type { PromptExecutionKind } from './creditsPolicy.ts';
import type { CloudProjectDetail, PublicUser } from './schema.ts';

export interface SnapshotItem {
  id: string;
  projectId: string;
  label: string;
  creditsSpent: number;
  refunded: boolean;
  createdAt: string;
}

export interface InsufficientCreditsState {
  creditsBalance: number;
  requiredCredits: number;
  message: string;
}

export const insufficientCreditsAtom = atom<InsufficientCreditsState | null>(null);
export const projectSnapshotsAtom = atom<SnapshotItem[]>([]);
export const versionHistoryOpenAtom = atom<boolean>(false);

export function clearInsufficientCredits(): void {
  insufficientCreditsAtom.set(null);
}

export function setInsufficientCredits(state: InsufficientCreditsState): void {
  insufficientCreditsAtom.set(state);
}

export function openVersionHistory(): void {
  versionHistoryOpenAtom.set(true);
}

export function closeVersionHistory(): void {
  versionHistoryOpenAtom.set(false);
}

export async function fetchProjectSnapshots(localKey: string): Promise<SnapshotItem[]> {
  const user = authUserAtom.get();
  const projectId = getMappedCloudProjectId(localKey);

  if (!user || !projectId) {
    projectSnapshotsAtom.set([]);
    return [];
  }

  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/snapshots`, {
      credentials: 'include',
    });

    if (!res.ok) {
      return projectSnapshotsAtom.get();
    }

    const data = (await res.json()) as { snapshots?: SnapshotItem[] };
    const list = Array.isArray(data.snapshots) ? data.snapshots : [];
    projectSnapshotsAtom.set(list);

    return list;
  } catch {
    return projectSnapshotsAtom.get();
  }
}

export async function chargeTurnCreditsAndSnapshot(options: {
  localKey: string;
  title?: string;
  label: string;
  files: Record<string, unknown>;
  kind: PromptExecutionKind;
  promptText?: string;
}): Promise<{ user: PublicUser; projectId: string; snapshot: SnapshotItem } | null> {
  const user = authUserAtom.get();

  if (!user) {
    return null;
  }

  const projectId = getMappedCloudProjectId(options.localKey);
  const res = await fetch('/api/credits/charge', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectId,
      title: options.title,
      label: options.label,
      files: options.files,
      kind: options.kind,
      promptText: options.promptText,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    user?: PublicUser;
    projectId?: string;
    snapshot?: SnapshotItem;
    error?: string;
    code?: string;
    creditsBalance?: number;
    requiredCredits?: number;
  };

  if (res.status === 402 || payload.code === 'insufficient_credits') {
    setInsufficientCredits({
      creditsBalance: payload.creditsBalance ?? user.creditsBalance,
      requiredCredits: payload.requiredCredits ?? 5,
      message: payload.error || 'Insufficient credits to continue.',
    });
    return null;
  }

  if (!res.ok || !payload.user || !payload.projectId || !payload.snapshot) {
    return null;
  }

  authUserAtom.set(payload.user);
  setMappedCloudProjectId(options.localKey, payload.projectId);
  projectSnapshotsAtom.set([payload.snapshot, ...projectSnapshotsAtom.get()]);
  void refreshCloudProjects();

  return { user: payload.user, projectId: payload.projectId, snapshot: payload.snapshot };
}

export async function rollbackProjectVersion(options: {
  localKey: string;
  snapshotId: string;
}): Promise<{
  project: CloudProjectDetail;
  refundedCredits: number;
  refundedSnapshotCount: number;
  creditsBalance: number;
}> {
  const projectId = getMappedCloudProjectId(options.localKey);

  if (!projectId) {
    throw new Error('No cloud project linked to this workspace yet.');
  }

  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/rollback`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshotId: options.snapshotId }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    project?: CloudProjectDetail;
    refundedCredits?: number;
    refundedSnapshotCount?: number;
    creditsBalance?: number;
    error?: string;
  };

  if (!res.ok || !data.project) {
    throw new Error(data.error || `Rollback failed (${res.status})`);
  }

  const currentUser = authUserAtom.get();

  if (currentUser && typeof data.creditsBalance === 'number') {
    authUserAtom.set({ ...currentUser, creditsBalance: data.creditsBalance });
  }

  await restoreCloudProjectToWorkbench(data.project);

  const { usePreviewStore } = await import('~/lib/stores/previews');
  usePreviewStore().refreshAllPreviews();

  await fetchProjectSnapshots(options.localKey);

  return {
    project: data.project,
    refundedCredits: data.refundedCredits ?? 0,
    refundedSnapshotCount: data.refundedSnapshotCount ?? 0,
    creditsBalance: data.creditsBalance ?? currentUser?.creditsBalance ?? 0,
  };
}
