import { AuthServiceError, getPublicUserById, loginUser, registerUser } from './auth.service.ts';
import type { DatabaseHandle } from './db.ts';
import { handleProjectItem, handleProjectsCollection } from './project-handlers.ts';
import { commitUserSessionCookie, destroyUserSessionCookie, getSessionUserId } from './session.ts';
import { handleCreditsCharge, handleProjectRollback, handleProjectSnapshots } from './snapshot-handlers.ts';

interface HandlerContext {
  env?: Record<string, string | undefined>;
  dbHandle?: DatabaseHandle;
}

async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return {} as T;
  }
}

function authErrorResponse(error: unknown): Response {
  if (error instanceof AuthServiceError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  return Response.json({ error: error instanceof Error ? error.message : 'Unexpected server error' }, { status: 500 });
}

export async function handleAuthRegister(request: Request, ctx: HandlerContext = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await readJsonBody<{ email?: string; password?: string; name?: string }>(request);
    const user = await registerUser(
      { email: body.email || '', password: body.password || '', name: body.name },
      ctx.dbHandle,
    );
    const setCookie = await commitUserSessionCookie(request, user.id, ctx.env);

    return Response.json({ user }, { status: 201, headers: { 'Set-Cookie': setCookie, 'Cache-Control': 'no-store' } });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function handleAuthLogin(request: Request, ctx: HandlerContext = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await readJsonBody<{ email?: string; password?: string }>(request);
    const user = await loginUser({ email: body.email || '', password: body.password || '' }, ctx.dbHandle);
    const setCookie = await commitUserSessionCookie(request, user.id, ctx.env);

    return Response.json({ user }, { status: 200, headers: { 'Set-Cookie': setCookie, 'Cache-Control': 'no-store' } });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function handleAuthLogout(request: Request, ctx: HandlerContext = {}): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const setCookie = await destroyUserSessionCookie(request, ctx.env);

  return Response.json({ ok: true }, { headers: { 'Set-Cookie': setCookie, 'Cache-Control': 'no-store' } });
}

export async function handleAuthMe(request: Request, ctx: HandlerContext = {}): Promise<Response> {
  try {
    const userId = await getSessionUserId(request, ctx.env);
    const user = userId ? await getPublicUserById(userId, ctx.dbHandle) : null;

    return Response.json({ user }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function dispatchAuthBillingRequest(request: Request, ctx: HandlerContext = {}): Promise<Response | null> {
  const { pathname } = new URL(request.url);

  if (pathname === '/api/auth/register') {
    return handleAuthRegister(request, ctx);
  }

  if (pathname === '/api/auth/login') {
    return handleAuthLogin(request, ctx);
  }

  if (pathname === '/api/auth/logout') {
    return handleAuthLogout(request, ctx);
  }

  if (pathname === '/api/auth/me') {
    return handleAuthMe(request, ctx);
  }

  if (pathname === '/api/credits/charge') {
    return handleCreditsCharge(request, ctx);
  }

  if (pathname === '/api/projects') {
    return handleProjectsCollection(request, ctx);
  }

  if (pathname.startsWith('/api/projects/')) {
    const rest = pathname.slice('/api/projects/'.length);

    if (rest.endsWith('/snapshots')) {
      return handleProjectSnapshots(request, decodeURIComponent(rest.slice(0, -'/snapshots'.length)), ctx);
    }

    if (rest.endsWith('/rollback')) {
      return handleProjectRollback(request, decodeURIComponent(rest.slice(0, -'/rollback'.length)), ctx);
    }

    return handleProjectItem(request, decodeURIComponent(rest), ctx);
  }

  return null;
}

export { handleProjectsCollection, handleProjectItem };
