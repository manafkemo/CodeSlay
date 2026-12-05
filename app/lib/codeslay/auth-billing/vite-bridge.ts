import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { dispatchAgencyRequest } from '../agency/agency-handlers.ts';
import { dispatchDeployRequest } from '../deploy/deploy-handlers.ts';
import { handlePublishedSiteRequest } from '../deploy/site-host-middleware.ts';
import { dispatchAuthBillingRequest } from './http-handlers.ts';
import { enforceChatCreditsIfAuthenticated } from './snapshot-handlers.ts';

async function readNodeRequestBody(req: IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return undefined;
  }

  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

function toWebRequest(req: IncomingMessage, body?: Buffer): Request {
  const protocol = 'encrypted' in req.socket && req.socket.encrypted ? 'https' : 'http';
  const host = req.headers.host || 'localhost';
  const url = new URL(req.url || '/', `${protocol}://${host}`);
  const headers = new Headers();

  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else if (typeof value === 'string') {
      headers.set(key, value);
    }
  }

  return new Request(url.toString(), {
    method: req.method || 'GET',
    headers,
    body: body ? new Uint8Array(body) : undefined,
  });
}

async function writeWebResponse(res: ServerResponse, webResponse: Response): Promise<void> {
  res.statusCode = webResponse.status;

  const setCookies =
    typeof webResponse.headers.getSetCookie === 'function' ? webResponse.headers.getSetCookie() : [];

  webResponse.headers.forEach((value, key) => {
    if (key.toLowerCase() !== 'set-cookie') {
      res.setHeader(key, value);
    }
  });

  if (setCookies.length > 0) {
    res.setHeader('set-cookie', setCookies);
  }

  const arrayBuffer = await webResponse.arrayBuffer();
  res.end(Buffer.from(arrayBuffer));
}

function attachMiddleware(server: ViteDevServer | PreviewServer): void {
  server.middlewares.use(async (req, res, next) => {
    const urlPath = (req.url || '').split('?')[0];
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    const isPlainLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(rawHost);

    if (
      urlPath === '/sites' ||
      urlPath.startsWith('/sites/') ||
      (!isPlainLocalHost &&
        !urlPath.startsWith('/api/') &&
        !urlPath.startsWith('/@') &&
        !urlPath.startsWith('/node_modules/'))
    ) {
      try {
        const siteRes = await handlePublishedSiteRequest(toWebRequest(req));

        if (siteRes) {
          await writeWebResponse(res, siteRes);
          return;
        }
      } catch (error) {
        next(error);
        return;
      }
    }

    if (urlPath === '/api/chat' && req.method === 'POST') {
      try {
        const creditBlock = await enforceChatCreditsIfAuthenticated(toWebRequest(req));

        if (creditBlock) {
          await writeWebResponse(res, creditBlock);
          return;
        }
      } catch {
        // Fall through on pre-flight error so chat route handles normally
      }

      next();
      return;
    }

    const isDeployRoute = urlPath === '/api/deploy' || urlPath.startsWith('/api/deploy/');
    const isAgencyRoute = urlPath.startsWith('/api/agency/') || urlPath.startsWith('/api/portal/');
    const isCodeslayRoute =
      isDeployRoute ||
      isAgencyRoute ||
      urlPath.startsWith('/api/auth/') ||
      urlPath === '/api/credits/charge' ||
      urlPath === '/api/projects' ||
      urlPath.startsWith('/api/projects/');

    if (!isCodeslayRoute) {
      next();
      return;
    }

    try {
      const body = await readNodeRequestBody(req);
      const webReq = toWebRequest(req, body);
      const webRes = isDeployRoute
        ? await dispatchDeployRequest(webReq)
        : isAgencyRoute
          ? await dispatchAgencyRequest(webReq)
          : await dispatchAuthBillingRequest(webReq);

      if (!webRes) {
        next();
        return;
      }

      await writeWebResponse(res, webRes);
    } catch (error) {
      next(error);
    }
  });
}

/**
 * Vite dev/preview Node middleware for CodeSlay Auth & Cloud Projects SQLite routes.
 * Ensures `better-sqlite3` runs directly inside the Node host process even when SSR uses `workerd`.
 */
export function codeslayAuthBridgePlugin(): Plugin {
  return {
    name: 'codeslay-auth-sqlite-bridge',
    configureServer(server) {
      attachMiddleware(server);
    },
    configurePreviewServer(server) {
      attachMiddleware(server);
    },
  };
}
