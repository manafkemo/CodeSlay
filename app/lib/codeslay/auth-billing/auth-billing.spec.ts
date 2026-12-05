import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { closeAllDatabases, getDatabase } from './db';
import { creditLedger } from './schema';
import { action as loginAction } from '~/routes/api.auth.login';
import { action as logoutAction } from '~/routes/api.auth.logout';
import { loader as meLoader } from '~/routes/api.auth.me';
import { action as registerAction } from '~/routes/api.auth.register';
import { action as projectItemAction, loader as projectItemLoader } from '~/routes/api.projects.$id';
import { action as projectsAction, loader as projectsLoader } from '~/routes/api.projects';

const tempDirs: string[] = [];

function createTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeslay-auth-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'data', 'codeslay.db');
}

function extractCookiePair(setCookie: string | null): string {
  expect(setCookie).toBeTruthy();
  expect(setCookie).toContain('HttpOnly');
  return setCookie!.split(';')[0];
}

afterEach(() => {
  closeAllDatabases();
  delete process.env.CODESLAY_DB_PATH;

  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CodeSlay Phase 1 Auth, SQLite & Cloud Projects', () => {
  it('auto-migrates SQLite on first access, registers user with plan none and 0 credits, logs in, and handles session cookies', async () => {
    const dbPath = createTempDbPath();
    process.env.CODESLAY_DB_PATH = dbPath;

    const regRes = await registerAction({
      request: new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Manaf', email: 'manaf@codeslay.dev', password: 'password123' }),
      }),
      params: {},
      context: {},
    } as any);

    expect(regRes.status).toBe(201);
    expect(fs.existsSync(dbPath)).toBe(true);

    const regJson = (await regRes.json()) as { user: { id: string; creditsBalance: number; plan: string } };
    expect(regJson.user.creditsBalance).toBe(0);
    expect(regJson.user.plan).toBe('none');

    const { db } = await getDatabase(dbPath);
    const ledgerRows = db.select().from(creditLedger).where(eq(creditLedger.userId, regJson.user.id)).all();
    expect(ledgerRows).toHaveLength(0);

    const cookie = extractCookiePair(regRes.headers.get('set-cookie'));

    const meRes = await meLoader({
      request: new Request('http://localhost/api/auth/me', { headers: { Cookie: cookie } }),
      params: {},
      context: {},
    } as any);
    expect(((await meRes.json()) as { user: { email: string } }).user.email).toBe('manaf@codeslay.dev');

    const badLogin = await loginAction({
      request: new Request('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'manaf@codeslay.dev', password: 'wrongpassword' }),
      }),
      params: {},
      context: {},
    } as any);
    expect(badLogin.status).toBe(401);

    const logoutRes = await logoutAction({
      request: new Request('http://localhost/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } }),
      params: {},
      context: {},
    } as any);
    const clearedCookie = extractCookiePair(logoutRes.headers.get('set-cookie'));

    const afterLogoutMe = await meLoader({
      request: new Request('http://localhost/api/auth/me', { headers: { Cookie: clearedCookie } }),
      params: {},
      context: {},
    } as any);
    expect(((await afterLogoutMe.json()) as { user: unknown }).user).toBeNull();
  });

  it('persists compressed cloud projects per user and isolates access across users', async () => {
    process.env.CODESLAY_DB_PATH = createTempDbPath();

    const unauthList = await projectsLoader({
      request: new Request('http://localhost/api/projects'),
      params: {},
      context: {},
    } as any);
    expect(unauthList.status).toBe(401);

    const regA = await registerAction({
      request: new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Alice', email: 'alice@codeslay.dev', password: 'secret123' }),
      }),
      params: {},
      context: {},
    } as any);
    const cookieA = extractCookiePair(regA.headers.get('set-cookie'));

    const createRes = await projectsAction({
      request: new Request('http://localhost/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({
          title: 'Portfolio App',
          files: { '/home/project/src/App.tsx': { type: 'file', content: 'export default () => <h1>Hi</h1>;' } },
        }),
      }),
      params: {},
      context: {},
    } as any);
    expect(createRes.status).toBe(201);
    const { project } = (await createRes.json()) as { project: { id: string; title: string } };

    const getRes = await projectItemLoader({
      request: new Request(`http://localhost/api/projects/${project.id}`, { headers: { Cookie: cookieA } }),
      params: { id: project.id },
      context: {},
    } as any);
    expect(getRes.status).toBe(200);
    const loaded = (await getRes.json()) as { project: { files: Record<string, { content: string }> } };
    expect(loaded.project.files['/home/project/src/App.tsx'].content).toContain('Hi');

    const regB = await registerAction({
      request: new Request('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Bob', email: 'bob@codeslay.dev', password: 'secret123' }),
      }),
      params: {},
      context: {},
    } as any);
    const cookieB = extractCookiePair(regB.headers.get('set-cookie'));

    const crossRead = await projectItemLoader({
      request: new Request(`http://localhost/api/projects/${project.id}`, { headers: { Cookie: cookieB } }),
      params: { id: project.id },
      context: {},
    } as any);
    expect(crossRead.status).toBe(404);

    const crossWrite = await projectItemAction({
      request: new Request(`http://localhost/api/projects/${project.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookieB },
        body: JSON.stringify({ title: 'Hijack', files: {} }),
      }),
      params: { id: project.id },
      context: {},
    } as any);
    expect(crossWrite.status).toBe(403);
  });
});
