import { useStore } from '@nanostores/react';
import { useEffect, useRef } from 'react';
import { authUserAtom, saveCloudProject } from './auth-store';
import type { CloudProjectDetail } from './schema';

const PROJECT_MAP_STORAGE_KEY = 'codeslay_cloud_project_map';

function readProjectMap(): Record<string, string> {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const raw = localStorage.getItem(PROJECT_MAP_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getMappedCloudProjectId(localKey: string): string | undefined {
  return readProjectMap()[localKey];
}

export function setMappedCloudProjectId(localKey: string, cloudId: string): void {
  if (typeof window === 'undefined' || !localKey || !cloudId) {
    return;
  }

  const next = { ...readProjectMap(), [localKey]: cloudId };
  localStorage.setItem(PROJECT_MAP_STORAGE_KEY, JSON.stringify(next));
}

/** Sync a snapshot of the active project's files to SQLite for the logged-in user. */
export async function syncCurrentProjectToCloud(options: {
  localKey: string;
  title?: string;
  files: Record<string, unknown>;
}): Promise<string | null> {
  const user = authUserAtom.get();

  if (!user) {
    return null;
  }

  const fileEntries = Object.keys(options.files || {});

  if (fileEntries.length === 0) {
    return null;
  }

  const mappedId = getMappedCloudProjectId(options.localKey);
  const title = (options.title || 'CodeSlay Project').trim() || 'CodeSlay Project';
  const saved = await saveCloudProject({
    id: mappedId,
    title,
    files: options.files,
  });
  setMappedCloudProjectId(options.localKey, saved.id);

  return saved.id;
}

/** Write a loaded cloud project's files into WebContainer & WorkbenchStore. */
export async function restoreCloudProjectToWorkbench(project: CloudProjectDetail): Promise<void> {
  const [{ workbenchStore }, { webcontainer }, { chatStore }, { chatId, description }] = await Promise.all([
    import('~/lib/stores/workbench'),
    import('~/lib/webcontainer'),
    import('~/lib/stores/chat'),
    import('~/lib/persistence/useChatHistory'),
  ]);

  await workbenchStore.resetWorkbench();

  const container = await webcontainer;
  const entries = Object.entries(project.files || {});
  const nextFileMap: Record<string, any> = {};

  for (const [rawPath, entry] of entries) {
    const item = entry as { type?: string; content?: string; isBinary?: boolean } | undefined;

    if (!item || item.type === 'folder') {
      continue;
    }

    const prefix = `${container.workdir}/`;
    const relPath = rawPath.startsWith(prefix) ? rawPath.slice(prefix.length) : rawPath.replace(/^\/+/, '');
    const parent = relPath.slice(0, Math.max(0, relPath.lastIndexOf('/')));

    if (parent) {
      await container.fs.mkdir(parent, { recursive: true });
    }

    if (item.isBinary && typeof item.content === 'string') {
      const bytes = Uint8Array.from(atob(item.content), (ch) => ch.charCodeAt(0));
      await container.fs.writeFile(relPath, bytes);
    } else {
      await container.fs.writeFile(relPath, String(item.content ?? ''), { encoding: 'utf8' });
    }

    nextFileMap[`${container.workdir}/${relPath}`] = item;
  }

  workbenchStore.files.set(nextFileMap);
  workbenchStore.showWorkbench.set(true);
  chatStore.setKey('started', true);
  description.set(project.title);

  const activeChatKey = chatId.get() || project.id;
  setMappedCloudProjectId(activeChatKey, project.id);
}

/** Auto-sync logged-in user's project files whenever generation completes or files change. */
export function useCloudProjectSync(options: {
  localKey?: string;
  title?: string;
  files: Record<string, unknown>;
  isStreaming: boolean;
}): void {
  const user = useStore(authUserAtom);
  const wasStreamingRef = useRef(options.isStreaming);
  const lastSignatureRef = useRef<string>('');

  useEffect(() => {
    const localKey = options.localKey || 'default';
    const keys = Object.keys(options.files || {});
    const finishedStreaming = wasStreamingRef.current && !options.isStreaming;
    wasStreamingRef.current = options.isStreaming;

    if (!user || keys.length === 0 || options.isStreaming) {
      return undefined;
    }

    const signature = `${localKey}:${options.title || ''}:${keys.length}:${JSON.stringify(options.files).length}`;

    if (!finishedStreaming && signature === lastSignatureRef.current) {
      return undefined;
    }

    const timer = setTimeout(
      () => {
        lastSignatureRef.current = signature;
        void syncCurrentProjectToCloud({
          localKey,
          title: options.title,
          files: options.files,
        }).catch(() => undefined);
      },
      finishedStreaming ? 300 : 1800,
    );

    return () => clearTimeout(timer);
  }, [user, options.localKey, options.title, options.files, options.isStreaming]);
}
