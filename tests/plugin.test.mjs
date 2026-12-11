import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

const GUELTIGE_PERMISSIONS = new Set([
  'db:plugin-schema',
  'storage:team-rw',
  'storage:club-rw',
  'storage:user-rw',
  'notifications:send',
  'notifications:channel',
  'share:public-links',
  'theme:presets',
  'ui:account-panel',
  'ui:club-panel',
  'ui:system-panel',
  'ui:profile-tab',
  'storage:provider',
  'core:org-manage',
  'core:users-manage',
  'core:plugins-manage',
  'core:storage-quota-manage',
  'core:storage-nodes-manage',
  'dev:git-install',
]);

const GUELTIGE_ICONS = new Set([
  'film',
  'book-open',
  'clipboard-check',
  'layers',
  'puzzle',
  'users',
  'hard-drive',
  'mail',
  'store',
  'git-branch',
  'shield',
]);

const GUELTIGE_SURFACES = new Set(['app', 'headless', 'system']);
const GUELTIGE_SCOPES = new Set(['user', 'club', 'team', 'global']);

test('plugin.json erfüllt alle Validierungsregeln von SidelineOS-Core (SDK v2.0 + Multi-Scope)', async () => {
  const raw = await fs.readFile(path.join(ROOT_DIR, 'plugin.json'), 'utf8');
  const manifest = JSON.parse(raw);

  assert.equal(manifest.id, 'playbook');
  assert.equal(manifest.name, 'Playbook Generator');
  assert.match(manifest.id, /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/);
  assert.match(manifest.version, /^\d+\.\d+\.\d+/);
  assert.equal(manifest.sdkVersion, '2.0');
  assert.equal(manifest.minCoreVersion, '0.2.0');
  assert.ok(GUELTIGE_ICONS.has(manifest.icon));
  assert.equal(manifest.storagePrefix, 'playbook');
  assert.deepEqual(manifest.permissions, [
    'db:plugin-schema',
    'storage:team-rw',
    'storage:user-rw',
    'ui:profile-tab',
  ]);
  for (const perm of manifest.permissions) {
    assert.ok(GUELTIGE_PERMISSIONS.has(perm), `Unbekannte SDK-v2-Permission: ${perm}`);
  }

  // 4-Ebenen-Navigation inkl. Multi-Scope & ProfileTab prüfen
  assert.ok(manifest.navigation && typeof manifest.navigation === 'object');
  assert.ok(GUELTIGE_SURFACES.has(manifest.navigation.surface));
  assert.deepEqual(manifest.navigation.scopes, ['user', 'team']);
  for (const scope of manifest.navigation.scopes) {
    assert.ok(GUELTIGE_SCOPES.has(scope), `Unbekannter Scope: ${scope}`);
  }
  assert.deepEqual(manifest.navigation.profileTab, {
    id: 'playbooks',
    label: 'Playbooks',
    routeSegment: 'playbooks',
  });
  assert.equal(manifest.navigation.defaultSidebarCollapsed, undefined);
  assert.equal(manifest.navigation.layout, undefined);
  assert.ok(
    Array.isArray(manifest.navigation.sidebarGroups) &&
      manifest.navigation.sidebarGroups.length <= 3
  );
  for (const group of manifest.navigation.sidebarGroups) {
    assert.ok(group.id && group.label && Array.isArray(group.items));
    for (const item of group.items) {
      assert.match(item.routeSegment, /^[a-z0-9-]+$/);
    }
  }
  assert.match(manifest.repositoryUrl, /^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/);
});

test('dist/client.js ist ein gültiges SDK-v2.0-ESM-Bundle mit Core-Externals und sl-Tokens', async () => {
  const bundleCode = await fs.readFile(path.join(ROOT_DIR, 'dist/client.js'), 'utf8');
  assert.doesNotMatch(
    bundleCode,
    /from\s+["']@sidelineos\/plugin-sdk["']/,
    'dist/client.js darf keine Runtime-Imports aus @sidelineos/plugin-sdk erzwingen'
  );
  assert.doesNotMatch(bundleCode, /\buebersetzeSchluessel\b/);
  assert.match(bundleCode, /from\s+["']react\/jsx-runtime["']/);
  assert.doesNotMatch(bundleCode, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(bundleCode, /\b(?:bg|text|border)-slate-\d+/);
  assert.match(bundleCode, /\bbg-sl-surface\b/);
  assert.match(bundleCode, /\bbg-sl-canvas\b/);
  assert.match(bundleCode, /\bborder-sl-border\b/);
  assert.match(bundleCode, /\btext-sl-heading\b/);
  assert.match(bundleCode, /\btext-sl-primary\b/);
  assert.match(bundleCode, /\btext-sl-muted\b/);
  assert.match(bundleCode, /\bHauptAnsicht\b/);
  assert.match(bundleCode, /\bProfileTab\b/);
  assert.match(bundleCode, /export\s*\{[\s\S]*default[\s\S]*\}/);

  const clientCss = await fs.readFile(path.join(ROOT_DIR, 'dist/client.css'), 'utf8');
  assert.match(clientCss, /\.playbook-plugin-root/);
  assert.doesNotMatch(clientCss, /:root,\s*:host\s*\{/);
  assert.match(
    clientCss,
    /\.playbook-plugin-root\s+\.md\\:grid-cols-\\\[minmax\\\(0\\,1fr\\\)_240px\\\]/
  );
  assert.match(clientCss, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*240px/);
  assert.match(clientCss, /@media print/);

  // Striktes Zero-Leak-Audit: Jede einzelne Regel in dist/client.css muss auf .playbook-* gescoped sein
  const unscopedSelectors = [];
  let inKeyframesOrProperty = 0;
  for (const rawLine of clientCss.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('/*')) continue;
    if (inKeyframesOrProperty > 0) {
      if (line.includes('{')) inKeyframesOrProperty++;
      if (line.includes('}')) inKeyframesOrProperty--;
      continue;
    }
    if (line.startsWith('@keyframes ') || line.startsWith('@property ')) {
      inKeyframesOrProperty = 1;
      continue;
    }
    if (
      line.startsWith('@layer') ||
      line.startsWith('@media') ||
      line.startsWith('@supports') ||
      line === '}'
    ) {
      continue;
    }
    if (line.endsWith('{')) {
      const selectorGroup = line.slice(0, -1).trim();
      for (const sel of selectorGroup.split(/(?<!\\),/).map((s) => s.trim())) {
        const isScoped =
          sel.startsWith('.playbook-plugin-root') ||
          sel.startsWith('.playbook-screen-root') ||
          sel.startsWith('.playbook-print-root') ||
          sel.startsWith('.playbook-print-page') ||
          sel === 'body:has(.playbook-print-root)';
        if (!isScoped) {
          unscopedSelectors.push(sel);
        }
      }
    }
  }
  assert.deepEqual(
    unscopedSelectors,
    [],
    `Unscoped Selektoren in dist/client.css gefunden (würden SidelineOS-Core überschreiben): ${unscopedSelectors.slice(0, 5).join(', ')}`
  );
});

test('dist/server.js exportiert gültiges SDK-v2.0-BackendPlugin inkl. prüfsummengleicher SQL-Migrationen', async () => {
  const serverBundle = await fs.readFile(path.join(ROOT_DIR, 'dist/server.js'), 'utf8');
  assert.doesNotMatch(
    serverBundle,
    /from\s+["']@sidelineos\/plugin-sdk["']/,
    'dist/server.js darf keine Runtime-Imports aus @sidelineos/plugin-sdk enthalten'
  );

  const serverMod = await import(path.join(ROOT_DIR, 'dist/server.js'));
  const plugin = serverMod.default;
  assert.equal(plugin.manifest.id, 'playbook');
  assert.equal(plugin.manifest.sdkVersion, '2.0');
  assert.equal(typeof plugin.handleRequest, 'function');
  assert.equal(typeof plugin.handlePublicRequest, 'function');

  const mig001 = await fs.readFile(path.join(ROOT_DIR, 'migrations/001_playbook_init.sql'), 'utf8');
  const mig002 = await fs.readFile(path.join(ROOT_DIR, 'migrations/002_playbook_v2_metadata.sql'), 'utf8');
  const mig003 = await fs.readFile(path.join(ROOT_DIR, 'migrations/003_playbook_multiscope.sql'), 'utf8');
  const mig004 = await fs.readFile(path.join(ROOT_DIR, 'migrations/004_github_sync.sql'), 'utf8');
  assert.match(mig001, /CREATE TABLE IF NOT EXISTS mod_playbook_playbooks/);
  assert.match(mig002, /ADD COLUMN IF NOT EXISTS storage_key TEXT/);
  assert.match(mig002, /ADD COLUMN IF NOT EXISTS play_type TEXT/);
  assert.match(mig003, /ADD COLUMN IF NOT EXISTS scope_type TEXT/);
  assert.match(mig003, /ADD COLUMN IF NOT EXISTS visibility TEXT/);
  assert.match(mig004, /CREATE TABLE IF NOT EXISTS mod_playbook_github_sync/);
  assert.match(mig004, /CREATE TABLE IF NOT EXISTS mod_playbook_github_file_state/);

  assert.ok(Array.isArray(plugin.migrations), 'backendPlugin.migrations muss für Core v0.2.0 gesetzt sein');
  assert.deepEqual(
    plugin.migrations.map((m) => m.name),
    [
      '001_playbook_init.sql',
      '002_playbook_v2_metadata.sql',
      '003_playbook_multiscope.sql',
      '004_github_sync.sql',
    ]
  );

  const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
  assert.equal(
    sha256(plugin.migrations[0].sql),
    sha256(mig001),
    '001_playbook_init.sql muss byte-identisch (SHA-256) eingebettet sein'
  );
  assert.equal(
    sha256(plugin.migrations[1].sql),
    sha256(mig002),
    '002_playbook_v2_metadata.sql muss byte-identisch (SHA-256) eingebettet sein'
  );
  assert.equal(
    sha256(plugin.migrations[2].sql),
    sha256(mig003),
    '003_playbook_multiscope.sql muss byte-identisch (SHA-256) eingebettet sein'
  );
  assert.equal(
    sha256(plugin.migrations[3].sql),
    sha256(mig004),
    '004_github_sync.sql muss byte-identisch (SHA-256) eingebettet sein'
  );
});

test('src/sdk.d.ts bildet den vollständigen SDK-v2.0-Vertrag inkl. Multi-Scope & ProfileTab ab', async () => {
  const sdkTypes = await fs.readFile(path.join(ROOT_DIR, 'src/sdk.d.ts'), 'utf8');
  assert.match(sdkTypes, /SIDELINE_SDK_VERSION:\s*'2\.0'/);
  assert.match(sdkTypes, /type PluginNavigationLayout = 'standard' \| 'wide'/);
  assert.match(sdkTypes, /interface PluginNavigationManifest/);
  assert.match(sdkTypes, /defaultSidebarCollapsed\?: boolean/);
  assert.match(sdkTypes, /layout\?: PluginNavigationLayout/);
  assert.match(sdkTypes, /interface ActiveScope/);
  assert.match(sdkTypes, /interface PluginProfileTabProps/);
  assert.match(sdkTypes, /interface PluginStorageScope/);
  assert.match(sdkTypes, /effektiveTeamRolle:\s*TeamRolle \| null/);
  assert.match(sdkTypes, /isReadOnly:\s*boolean/);
  assert.match(sdkTypes, /userGroups:\s*string\[\]/);
  assert.match(sdkTypes, /HauptAnsicht\?:\s*ComponentType<PluginAnsichtProps>/);
  assert.match(sdkTypes, /ProfileTab\?:\s*ComponentType<PluginProfileTabProps>/);
  assert.match(sdkTypes, /SettingsPanel\?:\s*ComponentType<PluginSettingsPanelProps>/);
  assert.match(sdkTypes, /function definierePlugin/);
  assert.match(sdkTypes, /function definiereBackendPlugin/);
});

test('Release-Packaging erzeugt valides USTAR .tar.gz mit plugin.json und allen vier SQL-Migrationen', async () => {
  const { erzeugeTarGzBuffer } = await import(path.join(ROOT_DIR, 'scripts/pack.mjs'));
  const manifestBuf = await fs.readFile(path.join(ROOT_DIR, 'plugin.json'));
  const clientBuf = await fs.readFile(path.join(ROOT_DIR, 'dist/client.js'));
  const serverBuf = await fs.readFile(path.join(ROOT_DIR, 'dist/server.js'));
  const mig001Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/001_playbook_init.sql'));
  const mig002Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/002_playbook_v2_metadata.sql'));
  const mig003Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/003_playbook_multiscope.sql'));
  const mig004Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/004_github_sync.sql'));

  const gz = erzeugeTarGzBuffer({
    'plugin.json': manifestBuf,
    'dist/client.js': clientBuf,
    'dist/server.js': serverBuf,
    'migrations/001_playbook_init.sql': mig001Buf,
    'migrations/002_playbook_v2_metadata.sql': mig002Buf,
    'migrations/003_playbook_multiscope.sql': mig003Buf,
    'migrations/004_github_sync.sql': mig004Buf,
  });

  const sha = crypto.createHash('sha256').update(gz).digest('hex');
  assert.match(sha, /^[a-f0-9]{64}$/);

  const tar = zlib.gunzipSync(gz);
  const eintraege = [];
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    offset += 512;
    if (header.every((b) => b === 0)) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const size = Number.parseInt(
      header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim(),
      8
    );
    const typeflag = String.fromCharCode(header[156]);
    assert.equal(typeflag, '0');
    assert.equal(name.includes('..'), false);
    assert.equal(name.startsWith('/'), false);
    eintraege.push(name);
    offset += Math.ceil(size / 512) * 512;
  }

  assert.deepEqual(eintraege, [
    'plugin.json',
    'dist/client.js',
    'dist/server.js',
    'migrations/001_playbook_init.sql',
    'migrations/002_playbook_v2_metadata.sql',
    'migrations/003_playbook_multiscope.sql',
    'migrations/004_github_sync.sql',
  ]);
});

test('README verweist auf AdrianMelendez/obsidian-football-playbook und Release-Workflow nutzt SDK-v2-Assets', async () => {
  const readme = await fs.readFile(path.join(ROOT_DIR, 'README.md'), 'utf8');
  assert.match(readme, /AdrianMelendez\/obsidian-football-playbook/);

  const workflow = await fs.readFile(
    path.join(ROOT_DIR, '.github/workflows/release.yml'),
    'utf8'
  );
  assert.match(workflow, /npm ci --legacy-peer-deps/);
  assert.match(workflow, /npm install --legacy-peer-deps/);
  assert.match(workflow, /build-release\/\*\.tar\.gz/);
  assert.match(workflow, /build-release\/plugin\.json/);

  const handshake = await fs.readFile(
    path.join(ROOT_DIR, 'docs/AI_HANDSHAKE_BASEPLAYS.md'),
    'utf8'
  );
  assert.match(handshake, /sidelineos-playbook-baseplays/);
  assert.match(handshake, /schemaVersion/);
});
