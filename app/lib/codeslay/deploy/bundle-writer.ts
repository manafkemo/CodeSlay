import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_PUBLISHED_SITES_DIR = './data/published-sites';

export interface StaticBundleEntry {
  relativePath: string;
  content: string | Uint8Array;
}

interface RawFileEntry {
  type?: string;
  content?: string;
  isBinary?: boolean;
}

export function resolvePublishedSitesRoot(): string {
  const configured =
    typeof process !== 'undefined' ? process.env?.CODESLAY_SITES_DIR || DEFAULT_PUBLISHED_SITES_DIR : DEFAULT_PUBLISHED_SITES_DIR;

  return path.resolve(process.cwd(), configured);
}

/** Normalize a user-provided subdomain slug into a safe `[a-z0-9-]` hostname label. */
export function normalizeDeploymentSlug(rawSlug: string | undefined, fallbackTitle: string): string {
  const cleaned = (rawSlug || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);

  if (cleaned.length >= 3) {
    return cleaned;
  }

  const base = (fallbackTitle || 'codeslay-app')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'app';
  const suffix = Math.random().toString(36).slice(2, 6);

  return `${base}-${suffix}`;
}

function normalizeContainerPath(filePath: string): string {
  return filePath.replace(/^\/home\/project\/?/, '').replace(/^\/+/, '');
}

function buildFallbackHtml(title: string, files: Record<string, RawFileEntry>): string {
  const styles: string[] = [];
  const fileNames: string[] = [];

  for (const [rawPath, entry] of Object.entries(files)) {
    if (!entry || entry.type !== 'file') {
      continue;
    }

    const rel = normalizeContainerPath(rawPath);
    fileNames.push(rel);

    if (rel.endsWith('.css') && typeof entry.content === 'string') {
      styles.push(entry.content);
    }
  }

  const escapedTitle = title.replace(/[<>&"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[ch]!);
  const items = fileNames.slice(0, 24).map((name) => `<li><code>${name}</code></li>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedTitle}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 2rem; background: #0f172a; color: #f8fafc; }
    main { max-width: 720px; margin: 0 auto; background: #1e293b; border-radius: 12px; padding: 1.5rem 2rem; }
    ${styles.join('\n')}
  </style>
</head>
<body>
  <main>
    <h1>${escapedTitle}</h1>
    <p>Published with CodeSlay Static Hosting.</p>
    <ul>${items}</ul>
  </main>
</body>
</html>`;
}

/** Extract built static assets (`dist/` or `build/client/`) or build a static `index.html` fallback. */
export function extractStaticBundle(
  title: string,
  files: Record<string, unknown>,
): StaticBundleEntry[] {
  const fileMap = (files || {}) as Record<string, RawFileEntry>;
  const buildPrefixes = ['dist/', 'build/client/', 'out/', 'public/'];
  const entries: StaticBundleEntry[] = [];

  for (const prefix of buildPrefixes) {
    const matched = Object.entries(fileMap)
      .map(([rawPath, entry]) => ({ rel: normalizeContainerPath(rawPath), entry }))
      .filter((item) => item.entry?.type === 'file' && item.rel.startsWith(prefix));

    if (matched.some((item) => item.rel === `${prefix}index.html`)) {
      for (const item of matched) {
        const outRel = item.rel.slice(prefix.length);
        const rawContent = item.entry.content ?? '';
        const content = item.entry.isBinary ? Uint8Array.from(Buffer.from(rawContent, 'base64')) : rawContent;
        entries.push({ relativePath: outRel, content });
      }

      return entries;
    }
  }

  const rootIndex = Object.entries(fileMap)
    .map(([rawPath, entry]) => ({ rel: normalizeContainerPath(rawPath), entry }))
    .find((item) => item.entry?.type === 'file' && item.rel === 'index.html');

  const isDevViteHtml = rootIndex?.entry.content?.includes('/src/main.');

  if (rootIndex && !isDevViteHtml) {
    for (const [rawPath, entry] of Object.entries(fileMap)) {
      const rel = normalizeContainerPath(rawPath);

      if (!entry || entry.type !== 'file' || rel.startsWith('node_modules/') || rel.startsWith('.')) {
        continue;
      }

      const content = entry.isBinary ? Uint8Array.from(Buffer.from(entry.content ?? '', 'base64')) : entry.content ?? '';
      entries.push({ relativePath: rel, content });
    }

    return entries;
  }

  return [{ relativePath: 'index.html', content: buildFallbackHtml(title, fileMap) }];
}

/** Persist static bundle files safely inside `./data/published-sites/<slug>/`. */
export function writePublishedBundleToDisk(slug: string, bundle: StaticBundleEntry[]): string {
  const siteRoot = path.resolve(resolvePublishedSitesRoot(), slug);
  fs.rmSync(siteRoot, { recursive: true, force: true });
  fs.mkdirSync(siteRoot, { recursive: true });

  for (const item of bundle) {
    const safeRel = item.relativePath.replace(/^\/+/, '');
    const targetPath = path.resolve(siteRoot, safeRel);

    if (!targetPath.startsWith(`${siteRoot}${path.sep}`)) {
      continue;
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, item.content);
  }

  return siteRoot;
}
