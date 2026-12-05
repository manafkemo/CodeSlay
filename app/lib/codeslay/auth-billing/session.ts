import { createCookieSessionStorage } from 'react-router';

export const SESSION_COOKIE_NAME = 'codeslay_session';
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;
const FALLBACK_DEV_SECRET = 'codeslay-local-session-secret-change-in-prod';

interface SessionData {
  userId?: string;
}

function resolveSessionSecret(env?: Record<string, string | undefined>): string {
  const fromEnv =
    env?.CODESLAY_SESSION_SECRET ||
    env?.SESSION_SECRET ||
    (typeof process !== 'undefined' ? process.env?.CODESLAY_SESSION_SECRET || process.env?.SESSION_SECRET : undefined);

  return fromEnv?.trim() || FALLBACK_DEV_SECRET;
}

function getStorage(request: Request, env?: Record<string, string | undefined>) {
  const url = new URL(request.url);
  const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

  return createCookieSessionStorage<SessionData>({
    cookie: {
      name: SESSION_COOKIE_NAME,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: THIRTY_DAYS_SECONDS,
      secure: isHttps && process.env.NODE_ENV === 'production',
      secrets: [resolveSessionSecret(env)],
    },
  });
}

/** Extract the signed authenticated `userId` from the request cookie, if valid. */
export async function getSessionUserId(
  request: Request,
  env?: Record<string, string | undefined>,
): Promise<string | null> {
  const storage = getStorage(request, env);
  const session = await storage.getSession(request.headers.get('Cookie'));
  const userId = session.get('userId');

  return typeof userId === 'string' && userId.length > 0 ? userId : null;
}

/** Build a `Set-Cookie` header value storing the signed session cookie for `userId`. */
export async function commitUserSessionCookie(
  request: Request,
  userId: string,
  env?: Record<string, string | undefined>,
): Promise<string> {
  const storage = getStorage(request, env);
  const session = await storage.getSession(request.headers.get('Cookie'));
  session.set('userId', userId);

  return storage.commitSession(session);
}

/** Build a `Set-Cookie` header value clearing the signed session cookie. */
export async function destroyUserSessionCookie(
  request: Request,
  env?: Record<string, string | undefined>,
): Promise<string> {
  const storage = getStorage(request, env);
  const session = await storage.getSession(request.headers.get('Cookie'));

  return storage.destroySession(session);
}
