import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerUser } from '../auth-billing/auth.service.ts';
import { closeAllDatabases, getDatabase } from '../auth-billing/db.ts';
import { users } from '../auth-billing/schema.ts';
import { handleVerifyTls } from './deploy-handlers.ts';
import {
  connectAndVerifyCustomDomain,
  DeployServiceError,
  publishProjectBundle,
} from './deploy.service.ts';
import { handlePublishedSiteRequest } from './site-host-middleware.ts';

describe('CodeSlay Instant Publishing & Custom Domain Service', () => {
  let tmpDir: string;
  let dbPath: string;
  let sitesDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeslay-deploy-test-'));
    dbPath = path.join(tmpDir, 'codeslay.db');
    sitesDir = path.join(tmpDir, 'published-sites');
    process.env.CODESLAY_SITES_DIR = sitesDir;
  });

  afterEach(() => {
    delete process.env.CODESLAY_SITES_DIR;
    closeAllDatabases();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function createUser(email: string, plan: 'none' | 'pro' = 'pro') {
    const handle = await getDatabase(dbPath);
    const user = await registerUser({ email, password: 'Password123!', name: 'Builder' }, handle);

    if (plan !== 'none') {
      await handle.db.update(users).set({ plan, creditsBalance: 50 }).where(eq(users.id, user.id));
    }

    return user;
  }

  it('enforces paid plan / credit gating before publishing', async () => {
    const unpaid = await createUser('free-user@example.com', 'none');

    await expect(
      publishProjectBundle({
        userId: unpaid.id,
        projectId: 'proj-1',
        slug: 'my-landing',
        title: 'Landing',
        files: { 'index.html': { type: 'file', content: '<h1>Hi</h1>' } },
        dbPath,
      }),
    ).rejects.toMatchObject({ statusCode: 402 } satisfies Partial<DeployServiceError>);
  });

  it('publishes static dist bundle, increments versions, and prevents slug collisions', async () => {
    const alice = await createUser('alice@example.com', 'pro');
    const bob = await createUser('bob@example.com', 'pro');

    const first = await publishProjectBundle({
      userId: alice.id,
      projectId: 'proj-alice',
      slug: 'cool-app',
      title: 'Cool App',
      files: {
        'dist/index.html': { type: 'file', content: '<!doctype html><html><body>Cool v1</body></html>' },
        'dist/assets/app.js': { type: 'file', content: 'console.log("v1");' },
      },
      dbPath,
    });

    expect(first.deployment.slug).toBe('cool-app');
    expect(first.deployment.version).toBe(1);
    expect(first.deployment.liveUrl).toBe('https://cool-app.codeslay.site');
    expect(fs.readFileSync(path.join(sitesDir, 'cool-app', 'index.html'), 'utf8')).toContain('Cool v1');
    expect(fs.existsSync(path.join(sitesDir, 'cool-app', 'assets', 'app.js'))).toBe(true);

    const second = await publishProjectBundle({
      userId: alice.id,
      projectId: 'proj-alice',
      slug: 'cool-app',
      title: 'Cool App',
      files: {
        'dist/index.html': { type: 'file', content: '<!doctype html><html><body>Cool v2</body></html>' },
      },
      dbPath,
    });
    expect(second.deployment.version).toBe(2);

    await expect(
      publishProjectBundle({
        userId: bob.id,
        projectId: 'proj-bob',
        slug: 'cool-app',
        title: 'Bob Copy',
        files: { 'index.html': { type: 'file', content: '<h1>Bob</h1>' } },
        dbPath,
      }),
    ).rejects.toMatchObject({ statusCode: 409 } satisfies Partial<DeployServiceError>);
  });

  it('serves published sites via /sites/<slug>/ and Host subdomain / custom domain headers', async () => {
    const user = await createUser('host@example.com', 'pro');
    await publishProjectBundle({
      userId: user.id,
      projectId: 'proj-host',
      slug: 'demo-site',
      title: 'Demo Site',
      files: {
        'dist/index.html': { type: 'file', content: '<!doctype html><html><body>Hello Host</body></html>' },
        'dist/styles.css': { type: 'file', content: 'body { color: red; }' },
      },
      dbPath,
    });

    const previewRes = await handlePublishedSiteRequest(
      new Request('http://localhost:5173/sites/demo-site/styles.css'),
      dbPath,
    );
    expect(previewRes?.status).toBe(200);
    expect(previewRes?.headers.get('Content-Type')).toContain('text/css');
    expect(await previewRes?.text()).toContain('color: red');

    const wildcardRes = await handlePublishedSiteRequest(
      new Request('http://demo-site.codeslay.site/about', {
        headers: { host: 'demo-site.codeslay.site' },
      }),
      dbPath,
    );
    expect(wildcardRes?.status).toBe(200);
    expect(await wildcardRes?.text()).toContain('Hello Host');
  });

  it('verifies CNAME DNS records and authorizes Caddy On-Demand TLS domains cleanly', async () => {
    const user = await createUser('dns@example.com', 'pro');
    await publishProjectBundle({
      userId: user.id,
      projectId: 'proj-dns',
      slug: 'brand-app',
      title: 'Brand App',
      files: { 'index.html': { type: 'file', content: '<h1>Brand</h1>' } },
      dbPath,
    });

    const pending = await connectAndVerifyCustomDomain({
      userId: user.id,
      projectId: 'proj-dns',
      customDomain: 'app.mybrand.com',
      resolver: {
        resolveCname: async () => [],
        resolve4: async () => [],
      },
      dbPath,
    });
    expect(pending.deployment.domainVerified).toBe(false);

    const unverifiedTls = await handleVerifyTls(
      new Request('http://localhost/api/deploy/verify-tls?domain=app.mybrand.com'),
      dbPath,
    );
    expect(unverifiedTls.status).toBe(404);

    const verified = await connectAndVerifyCustomDomain({
      userId: user.id,
      projectId: 'proj-dns',
      customDomain: 'https://app.mybrand.com/',
      resolver: {
        resolveCname: async () => ['cname.codeslay.site.'],
        resolve4: async () => [],
      },
      dbPath,
    });
    expect(verified.deployment.customDomain).toBe('app.mybrand.com');
    expect(verified.deployment.domainVerified).toBe(true);

    const allowedCustomTls = await handleVerifyTls(
      new Request('http://localhost/api/deploy/verify-tls?domain=app.mybrand.com'),
      dbPath,
    );
    expect(allowedCustomTls.status).toBe(200);

    const allowedSubdomainTls = await handleVerifyTls(
      new Request('http://localhost/api/deploy/verify-tls?domain=brand-app.codeslay.site'),
      dbPath,
    );
    expect(allowedSubdomainTls.status).toBe(200);

    const customHostRes = await handlePublishedSiteRequest(
      new Request('https://app.mybrand.com/', { headers: { host: 'app.mybrand.com' } }),
      dbPath,
    );
    expect(customHostRes?.status).toBe(200);
  });
});
