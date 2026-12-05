import { getSessionUserId } from '../auth-billing/session.ts';
import type { InvitePermission } from './agency-schema.ts';
import {
  AgencyServiceError,
  createClientInvite,
  getAgencyProfile,
  listAgencyInvitesAndFeedback,
  revokeClientInvite,
  upsertAgencyProfile,
} from './agency.service.ts';
import { getClientPortalByToken, PortalServiceError, submitClientFeedback } from './portal.service.ts';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function handleError(error: unknown): Response {
  if (error instanceof AgencyServiceError || error instanceof PortalServiceError) {
    return json({ error: error.message }, error.statusCode);
  }
  return json({ error: error instanceof Error ? error.message : 'Request failed.' }, 500);
}

export async function handleAgencyProfile(
  request: Request,
  env?: Record<string, string | undefined>,
  dbPath?: string,
): Promise<Response> {
  const userId = await getSessionUserId(request, env);
  if (!userId) return json({ error: 'Authentication required.' }, 401);

  try {
    if (request.method.toUpperCase() === 'GET') {
      const agency = await getAgencyProfile(userId, dbPath);
      return json({ agency }, 200);
    }

    if (request.method.toUpperCase() === 'POST') {
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body) return json({ error: 'Invalid JSON request body.' }, 400);

      const agency = await upsertAgencyProfile({
        userId,
        agencyName: typeof body.agencyName === 'string' ? body.agencyName : '',
        slug: typeof body.slug === 'string' ? body.slug : undefined,
        logoUrl: typeof body.logoUrl === 'string' ? body.logoUrl : null,
        supportEmail: typeof body.supportEmail === 'string' ? body.supportEmail : null,
        customPortalDomain: typeof body.customPortalDomain === 'string' ? body.customPortalDomain : null,
        brandColor: typeof body.brandColor === 'string' ? body.brandColor : null,
        dbPath,
      });

      return json({ agency }, 200);
    }

    return json({ error: 'Method not allowed' }, 405);
  } catch (error) {
    return handleError(error);
  }
}

export async function handleAgencyInvites(
  request: Request,
  env?: Record<string, string | undefined>,
  dbPath?: string,
): Promise<Response> {
  const userId = await getSessionUserId(request, env);
  if (!userId) return json({ error: 'Authentication required.' }, 401);

  try {
    if (request.method.toUpperCase() === 'GET') {
      const data = await listAgencyInvitesAndFeedback(userId, dbPath);
      return json(data, 200);
    }

    if (request.method.toUpperCase() === 'POST') {
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body) return json({ error: 'Invalid JSON request body.' }, 400);

      const invite = await createClientInvite({
        userId,
        projectId: typeof body.projectId === 'string' ? body.projectId : '',
        clientName: typeof body.clientName === 'string' ? body.clientName : '',
        clientEmail: typeof body.clientEmail === 'string' ? body.clientEmail : null,
        permission: (typeof body.permission === 'string' ? body.permission : 'comment') as InvitePermission,
        expiresAt: typeof body.expiresAt === 'string' ? body.expiresAt : null,
        dbPath,
      });

      return json({ invite }, 201);
    }

    return json({ error: 'Method not allowed' }, 405);
  } catch (error) {
    return handleError(error);
  }
}

export async function handleAgencyInviteDelete(
  request: Request,
  env: Record<string, string | undefined> | undefined,
  inviteId: string,
  dbPath?: string,
): Promise<Response> {
  const userId = await getSessionUserId(request, env);
  if (!userId) return json({ error: 'Authentication required.' }, 401);

  if (request.method.toUpperCase() !== 'DELETE') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    await revokeClientInvite(userId, inviteId, dbPath);
    return json({ ok: true }, 200);
  } catch (error) {
    return handleError(error);
  }
}

export async function handlePortalGet(token: string, dbPath?: string): Promise<Response> {
  try {
    const portal = await getClientPortalByToken(token, dbPath);
    return json(portal, 200);
  } catch (error) {
    return handleError(error);
  }
}

export async function handlePortalFeedbackPost(
  request: Request,
  token: string,
  dbPath?: string,
): Promise<Response> {
  if (request.method.toUpperCase() !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: 'Invalid JSON request body.' }, 400);

  try {
    const result = await submitClientFeedback({
      token,
      targetOid: typeof body.targetOid === 'string' ? body.targetOid : null,
      message: typeof body.message === 'string' ? body.message : '',
      dbPath,
    });
    return json(result, 201);
  } catch (error) {
    return handleError(error);
  }
}

export async function dispatchAgencyRequest(
  request: Request,
  env?: Record<string, string | undefined>,
  dbPath?: string,
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const method = request.method.toUpperCase();

  if (pathname === '/api/agency/profile') {
    return handleAgencyProfile(request, env, dbPath);
  }
  if (pathname === '/api/agency/invites') {
    return handleAgencyInvites(request, env, dbPath);
  }
  const inviteMatch = pathname.match(/^\/api\/agency\/invites\/([^/]+)$/);
  if (inviteMatch && method === 'DELETE') {
    return handleAgencyInviteDelete(request, env, decodeURIComponent(inviteMatch[1]), dbPath);
  }
  const feedbackMatch = pathname.match(/^\/api\/portal\/([^/]+)\/feedback$/);
  if (feedbackMatch && method === 'POST') {
    return handlePortalFeedbackPost(request, decodeURIComponent(feedbackMatch[1]), dbPath);
  }
  const portalMatch = pathname.match(/^\/api\/portal\/([^/]+)$/);
  if (portalMatch && method === 'GET') {
    return handlePortalGet(decodeURIComponent(portalMatch[1]), dbPath);
  }

  return null;
}
