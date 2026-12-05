import { atom } from 'nanostores';
import { getMappedCloudProjectId, setMappedCloudProjectId } from '../auth-billing/cloud-sync.ts';
import type { DeploymentPublicDto } from './deploy-schema.ts';

export const publishModalOpenAtom = atom<boolean>(false);
export const currentDeploymentAtom = atom<DeploymentPublicDto | null>(null);

export class DeployClientError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'DeployClientError';
    this.statusCode = statusCode;
  }
}

export function openPublishModal(): void {
  publishModalOpenAtom.set(true);
}

export function closePublishModal(): void {
  publishModalOpenAtom.set(false);
}

export function resolveDeployProjectId(localKey: string): string {
  const mapped = getMappedCloudProjectId(localKey);

  if (mapped) {
    return mapped;
  }

  return localKey && localKey !== 'default' ? localKey : `proj-${crypto.randomUUID()}`;
}

export function suggestSlugFromTitle(title: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  return clean || 'codeslay-app';
}

export async function fetchProjectDeployment(localKey: string): Promise<DeploymentPublicDto | null> {
  const projectId = getMappedCloudProjectId(localKey) || (localKey !== 'default' ? localKey : null);

  if (!projectId) {
    currentDeploymentAtom.set(null);
    return null;
  }

  try {
    const res = await fetch(`/api/deploy/${encodeURIComponent(projectId)}`, { credentials: 'include' });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as { deployment?: DeploymentPublicDto | null };
    currentDeploymentAtom.set(data.deployment ?? null);
    return data.deployment ?? null;
  } catch {
    return null;
  }
}

export async function publishProjectRequest(input: {
  localKey: string;
  title: string;
  slug?: string;
  files: Record<string, unknown>;
}): Promise<{ deployment: DeploymentPublicDto; filesCount: number }> {
  const projectId = resolveDeployProjectId(input.localKey);
  const res = await fetch('/api/deploy', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      projectId,
      title: input.title,
      slug: input.slug,
      files: input.files,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    deployment?: DeploymentPublicDto;
    filesCount?: number;
    error?: string;
  };

  if (!res.ok || !payload.deployment) {
    throw new DeployClientError(payload.error || `Publish failed (${res.status})`, res.status);
  }

  setMappedCloudProjectId(input.localKey, payload.deployment.projectId);
  currentDeploymentAtom.set(payload.deployment);

  return {
    deployment: payload.deployment,
    filesCount: payload.filesCount ?? 0,
  };
}

export interface ConnectDomainResponse {
  deployment: DeploymentPublicDto;
  dns: {
    verified: boolean;
    cnameTarget: string;
    resolvedCnames: string[];
    reason?: string;
  };
}

export async function connectCustomDomainRequest(
  projectId: string,
  customDomain: string,
): Promise<ConnectDomainResponse> {
  const res = await fetch(`/api/deploy/${encodeURIComponent(projectId)}/domain`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customDomain }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<ConnectDomainResponse> & { error?: string };

  if (!res.ok || !payload.deployment || !payload.dns) {
    throw new DeployClientError(payload.error || `Domain setup failed (${res.status})`, res.status);
  }

  currentDeploymentAtom.set(payload.deployment);
  return { deployment: payload.deployment, dns: payload.dns };
}
