import type { WebContainer } from '@webcontainer/api';
import { createScopedLogger } from '~/utils/logger';
import { path as nodePath } from '~/utils/path';

const logger = createScopedLogger('CodeSlayRuntime');

export const CODESLAY_VITE_SHIM_MARKER = 'CODESLAY_VITE_SHIM_V1';

let cachedPluginSourcePromise: Promise<string> | null = null;

async function fetchCodeslayPluginSource(): Promise<string> {
  if (!cachedPluginSourcePromise) {
    cachedPluginSourcePromise = fetch('/codeslay-vite-plugin.mjs').then(async (response) => {
      if (!response.ok) {
        throw new Error(`Failed to fetch /codeslay-vite-plugin.mjs (${response.status})`);
      }

      return response.text();
    });
  }

  return cachedPluginSourcePromise;
}

export function createViteWrapperConfigSource(): string {
  return `import { loadConfigFromFile } from 'vite';
import codeslayOidPlugin from './vite-plugin-oid.mjs';

export default async function codeslayViteConfig(configEnv) {
  const explicitConfig = process.env.CODESLAY_ORIGINAL_VITE_CONFIG || undefined;
  const loaded = await loadConfigFromFile(configEnv, explicitConfig, process.cwd());
  const rawConfig = loaded?.config;
  const baseConfig = typeof rawConfig === 'function' ? await rawConfig(configEnv) : (rawConfig ?? {});

  if (configEnv.command !== 'serve') {
    return baseConfig;
  }

  const existingPlugins = Array.isArray(baseConfig.plugins) ? baseConfig.plugins : [];

  return {
    ...baseConfig,
    plugins: [codeslayOidPlugin({ root: baseConfig.root || process.cwd() }), ...existingPlugins],
  };
}
`;
}

export function createViteBinShimSource(): string {
  return `#!/usr/bin/env node
// ${CODESLAY_VITE_SHIM_MARKER}
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const binDir = path.dirname(fileURLToPath(import.meta.url));
const realVitePath = path.resolve(binDir, '../vite/bin/vite.js');
const wrapperConfigPath = path.resolve(binDir, '../.codeslay/vite.config.mjs');

const args = process.argv.slice(2);
const valueFlags = new Set([
  '-c',
  '--config',
  '--base',
  '-l',
  '--logLevel',
  '-m',
  '--mode',
  '--host',
  '--port',
  '--outDir',
  '--assetsDir',
  '--cacheDir',
]);

let subcommand;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];

  if (arg === '--') {
    break;
  }

  if (arg.startsWith('-')) {
    if (!arg.includes('=') && valueFlags.has(arg)) {
      i++;
    }

    continue;
  }

  subcommand = arg;
  break;
}

const isServeCommand = subcommand === undefined || subcommand === 'dev' || subcommand === 'serve';

if (isServeCommand && fs.existsSync(wrapperConfigPath)) {
  const nextArgs = [];
  let replacedConfig = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '-c' || arg === '--config') {
      const value = args[i + 1];

      if (value) {
        process.env.CODESLAY_ORIGINAL_VITE_CONFIG = path.resolve(process.cwd(), value);
        i++;
      }

      nextArgs.push('--config', wrapperConfigPath);
      replacedConfig = true;
      continue;
    }

    if (arg.startsWith('--config=') || arg.startsWith('-c=')) {
      const eqIndex = arg.indexOf('=');
      const value = arg.slice(eqIndex + 1);

      if (value) {
        process.env.CODESLAY_ORIGINAL_VITE_CONFIG = path.resolve(process.cwd(), value);
      }

      nextArgs.push('--config', wrapperConfigPath);
      replacedConfig = true;
      continue;
    }

    nextArgs.push(arg);
  }

  if (!replacedConfig) {
    nextArgs.push('--config', wrapperConfigPath);
  }

  process.argv = [process.argv[0], process.argv[1], ...nextArgs];
}

await import(pathToFileURL(realVitePath).href);
`;
}

export function isDevServerCommand(command: string): boolean {
  const trimmed = command.trim();

  if (/\bvite\s+(?:build|preview|optimize)\b/i.test(trimmed)) {
    return false;
  }

  return /\b(?:npm\s+run\s+(?:dev|start)|pnpm\s+(?:run\s+)?(?:dev|start)|yarn\s+(?:dev|start)|bun\s+(?:run\s+)?(?:dev|start)|(?:npx|pnpx)\s+vite\b|\bvite(?:\s+dev|\s+serve)?(?:\s|$))/i.test(
    trimmed,
  );
}

export function extractCommandDirectory(command: string): string {
  const cdMatch = command.match(/^\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/);
  return cdMatch ? cdMatch[1] || cdMatch[2] || cdMatch[3] || '.' : '.';
}

export async function ensureCodeslayViteRuntime(
  webcontainer: WebContainer,
  options: { projectDir?: string; pluginSource?: string } = {},
): Promise<boolean> {
  if (!webcontainer?.fs?.readFile) {
    return false;
  }

  const baseDir = options.projectDir && options.projectDir !== '.' ? options.projectDir.replace(/\/+$/, '') : '.';
  const joinProjectPath = (relPath: string) => (baseDir === '.' ? relPath : nodePath.join(baseDir, relPath));

  const realVitePath = joinProjectPath('node_modules/vite/bin/vite.js');

  try {
    await webcontainer.fs.readFile(realVitePath, 'utf8');
  } catch {
    return false;
  }

  try {
    const pluginSource = options.pluginSource ?? (await fetchCodeslayPluginSource());
    const codeslayDir = joinProjectPath('node_modules/.codeslay');
    const pluginOutPath = joinProjectPath('node_modules/.codeslay/vite-plugin-oid.mjs');
    const configOutPath = joinProjectPath('node_modules/.codeslay/vite.config.mjs');
    const viteBinPath = joinProjectPath('node_modules/.bin/vite');

    await webcontainer.fs.mkdir(codeslayDir, { recursive: true });
    await webcontainer.fs.writeFile(pluginOutPath, pluginSource);
    await webcontainer.fs.writeFile(configOutPath, createViteWrapperConfigSource());

    let needsShim = true;

    try {
      const existingBin = await webcontainer.fs.readFile(viteBinPath, 'utf8');

      if (existingBin.includes(CODESLAY_VITE_SHIM_MARKER)) {
        needsShim = false;
      }
    } catch {
      needsShim = true;
    }

    if (needsShim) {
      await webcontainer.fs.rm(viteBinPath, { force: true });
      await webcontainer.fs.writeFile(viteBinPath, createViteBinShimSource());

      const chmodProcess = await webcontainer.spawn('chmod', ['+x', viteBinPath]);
      await chmodProcess.exit;
    }

    return true;
  } catch (error) {
    logger.warn('Failed to inject CodeSlay Vite OID runtime:', error);
    return false;
  }
}
