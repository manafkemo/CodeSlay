import { atom } from 'nanostores';
import type { CloudProjectDetail, CloudProjectSummary, PublicUser } from './schema';

export const authUserAtom = atom<PublicUser | null>(null);
export const authLoadingAtom = atom<boolean>(false);
export const authModalOpenAtom = atom<boolean>(false);
export const authModalModeAtom = atom<'login' | 'register'>('register');
export const cloudProjectsAtom = atom<CloudProjectSummary[]>([]);

let initialFetchStarted = false;

export function openAuthModal(mode: 'login' | 'register' = 'register'): void {
  authModalModeAtom.set(mode);
  authModalOpenAtom.set(true);
}

export function closeAuthModal(): void {
  authModalOpenAtom.set(false);
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };

  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }

  return payload;
}

export async function refreshCloudProjects(): Promise<CloudProjectSummary[]> {
  if (!authUserAtom.get()) {
    cloudProjectsAtom.set([]);
    return [];
  }

  try {
    const res = await fetch('/api/projects', { credentials: 'include' });

    if (!res.ok) {
      return cloudProjectsAtom.get();
    }

    const data = (await res.json()) as { projects?: CloudProjectSummary[] };
    const list = Array.isArray(data.projects) ? data.projects : [];
    cloudProjectsAtom.set(list);

    return list;
  } catch {
    return cloudProjectsAtom.get();
  }
}

export async function fetchCurrentUser(force = false): Promise<PublicUser | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  if (initialFetchStarted && !force) {
    return authUserAtom.get();
  }

  initialFetchStarted = true;
  authLoadingAtom.set(true);

  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });

    if (!res.ok) {
      authUserAtom.set(null);
      return null;
    }

    const data = (await res.json()) as { user?: PublicUser | null };
    const user = data.user ?? null;
    authUserAtom.set(user);

    if (user) {
      void refreshCloudProjects();
    } else {
      cloudProjectsAtom.set([]);
    }

    return user;
  } catch {
    return null;
  } finally {
    authLoadingAtom.set(false);
  }
}

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<PublicUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ user: PublicUser }>(res);
  authUserAtom.set(data.user);
  closeAuthModal();
  void refreshCloudProjects();

  return data.user;
}

export async function loginAccount(input: { email: string; password: string }): Promise<PublicUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ user: PublicUser }>(res);
  authUserAtom.set(data.user);
  closeAuthModal();
  void refreshCloudProjects();

  return data.user;
}

export async function logoutAccount(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
  authUserAtom.set(null);
  cloudProjectsAtom.set([]);
}

export async function saveCloudProject(input: {
  id?: string;
  title: string;
  files: Record<string, unknown>;
}): Promise<CloudProjectSummary> {
  const endpoint = input.id ? `/api/projects/${encodeURIComponent(input.id)}` : '/api/projects';
  const res = await fetch(endpoint, {
    method: input.id ? 'PUT' : 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: input.title, files: input.files }),
  });
  const data = await parseJsonOrThrow<{ project: CloudProjectSummary }>(res);
  void refreshCloudProjects();

  return data.project;
}

export async function loadCloudProjectById(projectId: string): Promise<CloudProjectDetail> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    credentials: 'include',
  });
  const data = await parseJsonOrThrow<{ project: CloudProjectDetail }>(res);

  return data.project;
}
