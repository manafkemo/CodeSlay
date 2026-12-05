import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerUser } from '../auth-billing/auth.service.ts';
import { closeAllDatabases, getDatabase } from '../auth-billing/db.ts';
import { users } from '../auth-billing/schema.ts';
import { saveUserProject } from '../auth-billing/projects.service.ts';
import { publishProjectBundle } from '../deploy/deploy.service.ts';
import { isTlsDomainAllowed } from '../deploy/host-resolver.ts';
import { handlePublishedSiteRequest } from '../deploy/site-host-middleware.ts';
import {
  AgencyServiceError,
  createClientInvite,
  listAgencyInvitesAndFeedback,
  revokeClientInvite,
  upsertAgencyProfile,
} from './agency.service.ts';
import { handlePortalFeedbackPost, handlePortalGet } from './agency-handlers.ts';

describe('White-Label Agency Portal & Client Invites', () => {
  let tmpDir: string;
  let dbPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeslay-agency-test-'));
    dbPath = path.join(tmpDir, 'codeslay.db');
    process.env.CODESLAY_SITES_DIR = path.join(tmpDir, 'published-sites');
  });

  afterEach(() => {
    delete process.env.CODESLAY_SITES_DIR;
    closeAllDatabases();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function seedUser(email: string, plan: 'none' | 'agency' = 'agency') {
    const handle = await getDatabase(dbPath);
    const user = await registerUser({ email, password: 'Password123!', name: 'Owner' }, handle);
    if (plan !== 'none') {
      await handle.db.update(users).set({ plan, creditsBalance: 100 }).where(eq(users.id, user.id));
    }
    return user;
  }

  it('enforces paid account access on agency profile setup', async () => {
    const freeUser = await seedUser('free@studio.dev', 'none');
    await expect(
      upsertAgencyProfile({ userId: freeUser.id, agencyName: 'Free Agency', dbPath }),
    ).rejects.toMatchObject({ statusCode: 402 } satisfies Partial<AgencyServiceError>);
  });

  it('creates white-label portal links, enforces permissions, and exposes zero CodeSlay branding', async () => {
    const owner = await seedUser('owner@northstar.design', 'agency');
    await upsertAgencyProfile({
      userId: owner.id,
      agencyName: 'Northstar Digital',
      slug: 'northstar',
      logoUrl: 'https://northstar.design/logo.png',
      supportEmail: 'help@northstar.design',
      customPortalDomain: 'portal.northstar.design',
      brandColor: '#0F766E',
      dbPath,
    });

    const handle = await getDatabase(dbPath);
    const project = await saveUserProject(
      owner.id,
      { title: 'Client Landing', files: { 'index.html': { type: 'file', content: '<h1>Northstar Client</h1>' } } },
      handle,
    );
    await publishProjectBundle({
      userId: owner.id,
      projectId: project.id,
      slug: 'client-landing',
      title: 'Client Landing',
      files: { 'index.html': { type: 'file', content: '<h1>Northstar Client</h1>' } },
      dbPath,
    });

    const viewInvite = await createClientInvite({
      userId: owner.id,
      projectId: project.id,
      clientName: 'Viewer Client',
      permission: 'view',
      dbPath,
    });
    const commentInvite = await createClientInvite({
      userId: owner.id,
      projectId: project.id,
      clientName: 'Alice Client',
      clientEmail: 'alice@client.com',
      permission: 'comment',
      dbPath,
    });

    const portalRes = await handlePortalGet(commentInvite.inviteToken, dbPath);
    expect(portalRes.status).toBe(200);
    const portalBody = await portalRes.text();
    expect(portalBody.toLowerCase()).not.toContain('codeslay');

    const portalJson = JSON.parse(portalBody);
    expect(portalJson.agency.name).toBe('Northstar Digital');
    expect(portalJson.agency.brandColor).toBe('#0F766E');
    expect(portalJson.project.liveSiteUrl).toBe('/sites/client-landing/');

    const deniedViewFeedback = await handlePortalFeedbackPost(
      new Request('http://localhost/api/portal/t/feedback', {
        method: 'POST',
        body: JSON.stringify({ message: 'Should fail' }),
      }),
      viewInvite.inviteToken,
      dbPath,
    );
    expect(deniedViewFeedback.status).toBe(403);

    const postedFeedback = await handlePortalFeedbackPost(
      new Request('http://localhost/api/portal/t/feedback', {
        method: 'POST',
        body: JSON.stringify({ targetOid: 'Hero.tsx:12:4', message: 'Make headline larger' }),
      }),
      commentInvite.inviteToken,
      dbPath,
    );
    expect(postedFeedback.status).toBe(201);

    const dashboard = await listAgencyInvitesAndFeedback(owner.id, dbPath);
    expect(dashboard.invites).toHaveLength(2);
    expect(dashboard.feedback).toHaveLength(1);
    expect(dashboard.feedback[0].targetOid).toBe('Hero.tsx:12:4');

    await revokeClientInvite(owner.id, viewInvite.id, dbPath);
    const revokedRes = await handlePortalGet(viewInvite.inviteToken, dbPath);
    expect(revokedRes.status).toBe(404);
  });

  it('resolves customPortalDomain for On-Demand TLS and renders white-label agency landing', async () => {
    const owner = await seedUser('domain@northstar.design', 'agency');
    await upsertAgencyProfile({
      userId: owner.id,
      agencyName: 'Orbit Creative',
      supportEmail: 'team@orbit.co',
      customPortalDomain: 'clients.orbit.co',
      dbPath,
    });

    const tlsCheck = await isTlsDomainAllowed('clients.orbit.co', dbPath);
    expect(tlsCheck.allowed).toBe(true);

    const landing = await handlePublishedSiteRequest(
      new Request('https://clients.orbit.co/', { headers: { host: 'clients.orbit.co' } }),
      dbPath,
    );
    expect(landing?.status).toBe(200);
    const html = (await landing?.text()) || '';
    expect(html).toContain('Orbit Creative');
    expect(html.toLowerCase()).not.toContain('codeslay');
  });
});
