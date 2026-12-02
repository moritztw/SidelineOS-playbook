import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { build } from 'esbuild';
import { Features, transform } from 'lightningcss';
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

/**
 * Kapselt alle Regeln eines CSS-Blocks (z. B. `@layer utilities { ... }`) in einen
 * Scope-Selektor, damit kein einziger Utility-Selektor global auf SidelineOS-Core wirkt.
 */
function scopeAtRuleBlock(css, marker, scopeSelector) {
  const start = css.indexOf(marker);
  if (start === -1) return css;
  let depth = 0;
  let end = -1;
  for (let i = start + marker.length - 1; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) return css;
  const inner = css.slice(start + marker.length, end);
  return `${css.slice(0, start + marker.length)}\n${scopeSelector} {\n${inner}\n}\n${css.slice(end)}`;
}

/**
 * Kompiliert alle im Plugin verwendeten Tailwind-Klassen strikt isoliert unter
 * `.playbook-plugin-root`, sodass weder globale noch responsive Core-Klassen
 * (z. B. `lg:hidden` im Core-Drawer) jemals überschrieben werden können.
 */
async function buildClientCss() {
  const cssSource = await fs.readFile(path.join(ROOT_DIR, 'src/plugin.css'), 'utf8');
  const scanner = new Scanner({
    sources: [
      { base: path.join(ROOT_DIR, 'src'), pattern: '**/*.{ts,tsx}', negated: false },
      { base: path.join(ROOT_DIR, 'src/preview'), pattern: '**/*', negated: true },
    ],
  });
  const candidates = scanner.scan();
  const compiler = await compile(cssSource, {
    base: ROOT_DIR,
    onDependency() {},
  });
  let output = compiler.build(candidates);
  output = output
    .replaceAll(':root, :host {', '.playbook-plugin-root {')
    .replaceAll(
      '*, ::before, ::after, ::backdrop {',
      '.playbook-plugin-root *, .playbook-plugin-root ::before, .playbook-plugin-root ::after, .playbook-plugin-root ::backdrop {'
    );
  output = scopeAtRuleBlock(output, '@layer utilities {', '.playbook-plugin-root');

  const flattened = transform({
    filename: 'client.css',
    code: Buffer.from(output, 'utf8'),
    include: Features.Nesting,
  }).code.toString('utf8');

  await fs.writeFile(path.join(DIST_DIR, 'client.css'), flattened, 'utf8');
  return Buffer.byteLength(flattened, 'utf8');
}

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

  // 3. Isoliertes Plugin-Stylesheet (dist/client.css) inkl. Tailwind-Utilities & Druckansicht
  const cssBytes = await buildClientCss();

  const [clientStat, serverStat] = await Promise.all([
    fs.stat(path.join(DIST_DIR, 'client.js')),
    fs.stat(path.join(DIST_DIR, 'server.js')),
  ]);
  console.log(
    `Plugin-Build abgeschlossen: dist/client.js (${clientStat.size} Bytes), dist/client.css (${cssBytes} Bytes), dist/server.js (${serverStat.size} Bytes)`
  );
}

runBuild().catch((err) => {
  console.error('Plugin-Build fehlgeschlagen:', err);
  process.exitCode = 1;
});
