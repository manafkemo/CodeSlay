import { getSessionUserId } from '../auth-billing/session.ts';
import {
  connectAndVerifyCustomDomain,
  DeployServiceError,
  getDeploymentByProjectId,
  publishProjectBundle,
} from './deploy.service.ts';
import type { DnsLookupFns } from './domain-dns.ts';
import { isTlsDomainAllowed } from './host-resolver.ts';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function handleDeployError(error: unknown): Response {
  if (error instanceof DeployServiceError) {
    return json({ error: error.message }, error.statusCode);
  }

  const message = error instanceof Error ? error.message : 'Deployment request failed.';
  return json({ error: message }, 500);
}

export async function handleDeployPost(
  request: Request,
  env?: Record<string, string | undefined>,
  dbPath?: string,
): Promise<Response> {
  const userId = await getSessionUserId(request, env);

  if (!userId) {
    return json({ error: 'Sign in required to publish projects.' }, 401);
  }

  let body: Record<string, unknown>;

  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Invalid JSON request body.' }, 400);
  }

  const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';

  if (!projectId) {
    return json({ error: 'projectId is required.' }, 400);
  }

  try {
    const result = await publishProjectBundle({
      userId,
      projectId,
      slug: typeof body.slug === 'string' ? body.slug : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
      files:
        body.files && typeof body.files === 'object' ? (body.files as Record<string, unknown>) : undefined,
      dbPath,
    });

    return json(result, 200);
  } catch (error) {
    return handleDeployError(error);
  }
}

export async function handleGetProjectDeployment(
  request: Request,
  env: Record<string, string | undefined> | undefined,
  projectId: string,
  dbPath?: string,
): Promise<Response> {
  const userId = await getSessionUserId(request, env);

  if (!userId) {
    return json({ error: 'Unauthorized' }, 401);
  }

  try {
    const deployment = await getDeploymentByProjectId(userId, projectId, dbPath);
    return json({ deployment }, 200);
  } catch (error) {
    return handleDeployError(error);
  }
}

export async function handleConnectCustomDomain(
  request: Request,
  env: Record<string, string | undefined> | undefined,
  projectId: string,
  dbPath?: string,
  resolver?: DnsLookupFns,
): Promise<Response> {
  const userId = await getSessionUserId(request, env);

  if (!userId) {
    return json({ error: 'Unauthorized' }, 401);
  }

  let body: Record<string, unknown>;

  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Invalid JSON request body.' }, 400);
  }

  const customDomain = typeof body.customDomain === 'string' ? body.customDomain : '';

  if (!customDomain.trim()) {
    return json({ error: 'customDomain is required.' }, 400);
  }

  try {
    const result = await connectAndVerifyCustomDomain({
      userId,
      projectId,
      customDomain,
      resolver,
      dbPath,
    });

    return json(result, 200);
  } catch (error) {
    return handleDeployError(error);
  }
}

export async function handleVerifyTls(request: Request, dbPath?: string): Promise<Response> {
  const url = new URL(request.url);
  const domain = url.searchParams.get('domain') || '';

  if (!domain.trim()) {
    return json({ allowed: false, error: 'domain query parameter is required.' }, 400);
  }

  const check = await isTlsDomainAllowed(domain, dbPath);

  if (!check.allowed) {
    return json({ allowed: false, error: 'Domain is not authorized for TLS certificate issuance.' }, 404);
  }

  return json({ allowed: true, domain, slug: check.slug }, 200);
}

export async function dispatchDeployRequest(
  request: Request,
  env?: Record<string, string | undefined>,
  dbPath?: string,
): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (pathname === '/api/deploy' && method === 'POST') {
    return handleDeployPost(request, env, dbPath);
  }

  if (pathname === '/api/deploy/verify-tls' && method === 'GET') {
    return handleVerifyTls(request, dbPath);
  }

  const domainMatch = pathname.match(/^\/api\/deploy\/([^/]+)\/domain$/);

  if (domainMatch && method === 'POST') {
    return handleConnectCustomDomain(request, env, decodeURIComponent(domainMatch[1]), dbPath);
  }

  const projectMatch = pathname.match(/^\/api\/deploy\/([^/]+)$/);

  if (projectMatch && method === 'GET' && projectMatch[1] !== 'verify-tls') {
    return handleGetProjectDeployment(request, env, decodeURIComponent(projectMatch[1]), dbPath);
  }

  return null;
}
