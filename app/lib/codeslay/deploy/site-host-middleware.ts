import fs from 'node:fs';
import path from 'node:path';
import { resolvePublishedSitesRoot } from './bundle-writer.ts';
import { resolveAgencyPortalByHost, resolveDeploymentSlugByHost } from './host-resolver.ts';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

export function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function readSafeSiteFile(slugDir: string, requestedRel: string): { filePath: string; data: Buffer } | null {
  const normalizedRel = requestedRel.replace(/^\/+/, '');
  const candidate = path.resolve(slugDir, normalizedRel || 'index.html');

  if (candidate !== slugDir && !candidate.startsWith(slugDir + path.sep)) {
    return null;
  }

  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return { filePath: candidate, data: fs.readFileSync(candidate) };
  }

  // SPA fallback for extensionless client routes
  if (!path.extname(normalizedRel)) {
    const fallbackIndex = path.join(slugDir, 'index.html');

    if (fs.existsSync(fallbackIndex) && fs.statSync(fallbackIndex).isFile()) {
      return { filePath: fallbackIndex, data: fs.readFileSync(fallbackIndex) };
    }
  }

  return null;
}

export function servePublishedFile(slug: string, subPath: string, method = 'GET'): Response | null {
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return null;
  }

  const sitesRoot = resolvePublishedSitesRoot();
  const slugDir = path.resolve(sitesRoot, slug);

  if (!slugDir.startsWith(sitesRoot + path.sep) || !fs.existsSync(slugDir)) {
    return null;
  }

  const asset = readSafeSiteFile(slugDir, subPath);

  if (!asset) {
    return null;
  }

  const headers = new Headers({
    'Content-Type': getMimeType(asset.filePath),
    'Cache-Control': asset.filePath.endsWith('.html') ? 'no-cache' : 'public, max-age=300',
    'X-CodeSlay-Site': slug,
  });

  if (method.toUpperCase() === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return new Response(new Uint8Array(asset.data), { status: 200, headers });
}

export async function handlePublishedSiteRequest(request: Request, dbPath?: string): Promise<Response | null> {
  const method = request.method.toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    return null;
  }

  const url = new URL(request.url);

  if (url.pathname === '/sites' || url.pathname.startsWith('/sites/')) {
    const remainder = url.pathname.slice('/sites/'.length);
    const slashIdx = remainder.indexOf('/');
    const slug = (slashIdx === -1 ? remainder : remainder.slice(0, slashIdx)).toLowerCase();

    if (!slug) {
      return null;
    }

    if (slashIdx === -1) {
      return new Response(null, {
        status: 302,
        headers: { Location: `/sites/${slug}/${url.search}` },
      });
    }

    const subPath = remainder.slice(slashIdx + 1) || 'index.html';
    const served = servePublishedFile(slug, subPath, method);

    return (
      served ??
      new Response('Published site or asset not found.', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    );
  }

  const hostHeader = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';

  if (!hostHeader) {
    return null;
  }

  const slug = await resolveDeploymentSlugByHost(hostHeader, dbPath);

  if (slug) {
    const served = servePublishedFile(slug, url.pathname, method);

    return (
      served ??
      new Response('Published site or asset not found.', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    );
  }

  if (url.pathname === '/' || url.pathname === '/portal' || url.pathname === '/portal/') {
    const agency = await resolveAgencyPortalByHost(hostHeader, dbPath);

    if (agency) {
      return renderAgencyPortalLandingResponse(agency, method);
    }
  }

  return null;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

function renderAgencyPortalLandingResponse(
  agency: { agencyName: string; logoUrl: string | null; supportEmail: string | null },
  method: string,
): Response {
  const name = escapeHtml(agency.agencyName);
  const logoHtml = agency.logoUrl
    ? `<img src="${escapeHtml(agency.logoUrl)}" alt="${name}" style="height:40px;object-fit:contain;margin-bottom:16px;" />`
    : '';
  const supportHtml = agency.supportEmail
    ? `<p style="color:#64748b;font-size:13px;">Support: <a href="mailto:${escapeHtml(agency.supportEmail)}">${escapeHtml(agency.supportEmail)}</a></p>`
    : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${name} — Client Portal</title></head><body style="font-family:system-ui,sans-serif;background:#0b0f19;color:#f8fafc;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;"><main style="max-width:440px;padding:32px;border:1px solid #1e293b;border-radius:14px;background:#111827;text-align:center;">${logoHtml}<h1 style="margin:0 0 8px;font-size:20px;">${name} Client Portal</h1><p style="color:#94a3b8;font-size:14px;line-height:1.5;">Open the private invite link shared with you to review your project.</p>${supportHtml}</main></body></html>`;
  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  return method === 'HEAD' ? new Response(null, { status: 200, headers }) : new Response(html, { status: 200, headers });
}
