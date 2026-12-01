import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

/** Verbindliche ImportMap-Externals aus SidelineOS-Core (index.html / pluginRuntime.ts). */
const CORE_IMPORTMAP_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  'lucide-react',
  '@sidelineos/plugin-sdk',
];

async function runBuild() {
  await fs.mkdir(DIST_DIR, { recursive: true });

  // 1. Frontend-ESM-Bundle (dist/client.js)
  await build({
    entryPoints: [path.join(ROOT_DIR, 'src/client.tsx')],
    outfile: path.join(DIST_DIR, 'client.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    jsx: 'automatic',
    sourcemap: false,
    minify: false,
    external: CORE_IMPORTMAP_EXTERNALS,
  });

  // 2. Backend-ESM-Bundle (dist/server.js)
  await build({
    entryPoints: [path.join(ROOT_DIR, 'src/server.ts')],
    outfile: path.join(DIST_DIR, 'server.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node22'],
    sourcemap: false,
    minify: false,
    external: ['@sidelineos/plugin-sdk'],
    loader: {
      '.sql': 'text',
    },
  });

  // 3. Optionales Plugin-Stylesheet (dist/client.css) für Druckansicht
  await fs.copyFile(path.join(ROOT_DIR, 'src/plugin.css'), path.join(DIST_DIR, 'client.css'));

  const [clientStat, serverStat] = await Promise.all([
    fs.stat(path.join(DIST_DIR, 'client.js')),
    fs.stat(path.join(DIST_DIR, 'server.js')),
  ]);
  console.log(
    `Plugin-Build abgeschlossen: dist/client.js (${clientStat.size} Bytes), dist/server.js (${serverStat.size} Bytes)`
  );
}

runBuild().catch((err) => {
  console.error('Plugin-Build fehlgeschlagen:', err);
  process.exitCode = 1;
});
