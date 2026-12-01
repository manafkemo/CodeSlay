import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

await build({
  entryPoints: [path.join(rootDir, 'app/lib/codeslay/vite-plugin-oid.ts')],
  outfile: path.join(rootDir, 'public/codeslay-vite-plugin.mjs'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  minify: true,
  sourcemap: false,
  logLevel: 'info',
});
