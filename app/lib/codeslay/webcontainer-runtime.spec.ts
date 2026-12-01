import type { WebContainer } from '@webcontainer/api';
import { describe, expect, it, vi } from 'vitest';
import {
  CODESLAY_VITE_SHIM_MARKER,
  createViteBinShimSource,
  createViteWrapperConfigSource,
  ensureCodeslayViteRuntime,
  extractCommandDirectory,
  isDevServerCommand,
} from './webcontainer-runtime';

describe('codeslay webcontainer runtime', () => {
  it('detects dev server commands and excludes build commands', () => {
    expect(isDevServerCommand('npm run dev')).toBe(true);
    expect(isDevServerCommand('pnpm dev')).toBe(true);
    expect(isDevServerCommand('cd apps/web && npm run dev')).toBe(true);
    expect(isDevServerCommand('npx vite --host')).toBe(true);
    expect(isDevServerCommand('npm run build')).toBe(false);
    expect(isDevServerCommand('vite build')).toBe(false);
  });

  it('extracts directory from leading cd commands', () => {
    expect(extractCommandDirectory('npm run dev')).toBe('.');
    expect(extractCommandDirectory('cd "apps/web" && npm run dev')).toBe('apps/web');
    expect(extractCommandDirectory("cd 'client' && pnpm dev")).toBe('client');
  });

  it('writes plugin, dev-only wrapper config, and symlink-safe vite bin shim into node_modules', async () => {
    const writes = new Map<string, string>();
    const rm = vi.fn().mockResolvedValue(undefined);
    const mkdir = vi.fn().mockResolvedValue(undefined);
    const spawn = vi.fn().mockResolvedValue({ exit: Promise.resolve(0) });

    const webcontainer = {
      fs: {
        readFile: vi.fn(async (target: string) => {
          if (target === 'node_modules/vite/bin/vite.js') {
            return '// real vite';
          }

          throw new Error('ENOENT');
        }),
        mkdir,
        writeFile: vi.fn(async (target: string, content: string) => {
          writes.set(target, content);
        }),
        rm,
      },
      spawn,
    } as unknown as WebContainer;

    const injected = await ensureCodeslayViteRuntime(webcontainer, {
      pluginSource: 'export default function codeslayOidPlugin() { return { name: "codeslay-oid" }; }',
    });

    expect(injected).toBe(true);
    expect(mkdir).toHaveBeenCalledWith('node_modules/.codeslay', { recursive: true });
    expect(writes.get('node_modules/.codeslay/vite-plugin-oid.mjs')).toContain('codeslayOidPlugin');
    expect(writes.get('node_modules/.codeslay/vite.config.mjs')).toContain("configEnv.command !== 'serve'");
    expect(rm).toHaveBeenCalledWith('node_modules/.bin/vite', { force: true });
    expect(writes.get('node_modules/.bin/vite')).toContain(CODESLAY_VITE_SHIM_MARKER);
    expect(spawn).toHaveBeenCalledWith('chmod', ['+x', 'node_modules/.bin/vite']);
  });

  it('skips non-vite projects cleanly', async () => {
    const webcontainer = {
      fs: {
        readFile: vi.fn().mockRejectedValue(new Error('ENOENT')),
      },
    } as unknown as WebContainer;

    await expect(ensureCodeslayViteRuntime(webcontainer, { pluginSource: '' })).resolves.toBe(false);
  });

  it('generates wrapper config and bin shim guarded for serve mode', () => {
    expect(createViteWrapperConfigSource()).toContain('loadConfigFromFile');
    expect(createViteBinShimSource()).toContain("subcommand === 'dev' || subcommand === 'serve'");
  });
});
