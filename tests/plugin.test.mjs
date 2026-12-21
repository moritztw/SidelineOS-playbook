import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

const GUELTIGE_PERMISSIONS = new Set([
  'db:plugin-schema',
  'storage:user-rw',
  'storage:space-rw',
  'notifications:send',
  'notifications:channel',
  'share:public-links',
  'grants:manage',
  'metrics:emit',
  'theme:presets',
  'ui:home-widget',
  'ui:profile-tab',
  'ui:entity-slot',
  'ui:entity-embed',
  'entities:data-export',
  'ui:account-panel',
  'ui:space-panel',
  'ui:system-panel',
  'storage:provider',
  'storage:driver',
  'core:org-manage',
  'core:users-manage',
  'core:plugins-manage',
  'core:storage-quota-manage',
  'core:storage-nodes-manage',
  'core:analytics-read',
  'core:space-lock',
  'public:routes',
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
  'calendar',
  'bar-chart-3',
  'activity',
  'share-2',
  'clock',
  'file-text',
  'globe',
]);

const GUELTIGE_CATALOG_CATEGORIES = new Set([
  'core',
  'dev',
  'tactics',
  'creation',
  'organisation',
  'community',
  'data',
]);
const GUELTIGE_NAV_SECTIONS = new Set([
  'overview',
  'organisation',
  'tactics',
  'creation',
  'members',
  'community',
  'tools',
]);
const GUELTIGE_SURFACES = new Set(['app', 'headless', 'system']);
const GUELTIGE_SCOPES = new Set(['user', 'space', 'global']);

test('plugin.json erfüllt alle Validierungsregeln von SidelineOS-Core (SDK v3.0 Unified Space Model)', async () => {
  const raw = await fs.readFile(path.join(ROOT_DIR, 'plugin.json'), 'utf8');
  const manifest = JSON.parse(raw);

  assert.equal(manifest.id, 'playbook');
  assert.equal(manifest.name, 'Playbook Generator');
  assert.match(manifest.id, /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/);
  assert.match(manifest.version, /^3\.\d+\.\d+/);
  assert.equal(manifest.sdkVersion, '3.0');
  assert.equal(manifest.minCoreVersion, '0.3.0');
  assert.equal(manifest.catalogCategory, 'creation');
  assert.ok(GUELTIGE_CATALOG_CATEGORIES.has(manifest.catalogCategory));
  assert.ok(GUELTIGE_ICONS.has(manifest.icon));
  assert.deepEqual(manifest.permissions, [
    'db:plugin-schema',
    'grants:manage',
    'metrics:emit',
    'ui:profile-tab',
    'ui:entity-embed',
    'entities:data-export',
  ]);
  for (const perm of manifest.permissions) {
    assert.ok(GUELTIGE_PERMISSIONS.has(perm), `Unbekannte SDK-v3-Permission: ${perm}`);
  }

  // Top-level profileTabs, entities (Säule 1) & entityRoutes (SDK v3.0)
  assert.deepEqual(manifest.profileTabs, [
    {
      id: 'playbooks',
      label: 'Playbooks',
      routeSegment: 'playbooks',
    },
  ]);
  assert.equal(manifest.entitySlots, undefined);
  assert.ok(Array.isArray(manifest.entities) && manifest.entities.length === 4);
  assert.ok(manifest.entities.length <= 24);

  const playEntity = manifest.entities.find((e) => e.kind === 'item' && e.type === 'play');
  const playbookEntity = manifest.entities.find((e) => e.kind === 'item' && e.type === 'playbook');
  const latestPreset = manifest.entities.find(
    (e) => e.kind === 'preset' && e.presetId === 'latest-play'
  );
  const lastViewedPreset = manifest.entities.find(
    (e) => e.kind === 'preset' && e.presetId === 'last-viewed-play'
  );
  assert.ok(playEntity && playbookEntity && latestPreset && lastViewedPreset);
  assert.deepEqual(playEntity.modes, ['chip', 'card', 'embed', 'stage']);
  assert.equal(playEntity.supportsLiveSync, true);
  assert.deepEqual(playEntity.dataSchemas, ['sideline.play-diagram.v1']);
  assert.deepEqual(playbookEntity.modes, ['chip', 'card', 'embed', 'stage']);
  assert.equal(playbookEntity.supportsLiveSync, true);
  assert.deepEqual(playbookEntity.dataSchemas, ['sideline.playbook-summary.v1']);
  assert.deepEqual(latestPreset.allowedSubjectModes, ['space', 'viewer', 'pin_creator', 'member']);
  assert.deepEqual(lastViewedPreset.allowedSubjectModes, ['viewer']);
  assert.equal(lastViewedPreset.defaultSubjectMode, 'viewer');

  assert.ok(Array.isArray(manifest.entityRoutes) && manifest.entityRoutes.length >= 4);
  assert.ok(manifest.entityRoutes.some((r) => r.entityType === 'playbook'));
  assert.ok(manifest.entityRoutes.some((r) => r.entityType === 'play'));
  assert.ok(manifest.entityRoutes.some((r) => r.entityType === 'playbook:playbook'));
  assert.ok(manifest.entityRoutes.some((r) => r.entityType === 'playbook:play'));

  // Navigation inkl. section, scopes ['user', 'space'] & layout 'wide'
  assert.ok(manifest.navigation && typeof manifest.navigation === 'object');
  assert.ok(GUELTIGE_SURFACES.has(manifest.navigation.surface));
  assert.equal(manifest.navigation.section, 'creation');
  assert.ok(GUELTIGE_NAV_SECTIONS.has(manifest.navigation.section));
  assert.deepEqual(manifest.navigation.scopes, ['user', 'space']);
  for (const scope of manifest.navigation.scopes) {
    assert.ok(GUELTIGE_SCOPES.has(scope), `Unbekannter Scope: ${scope}`);
  }
  assert.equal(manifest.navigation.layout, 'wide');
  assert.equal(manifest.navigation.profileTab, undefined);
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

test('dist/client.js ist ein gültiges SDK-v3.0-ESM-Bundle mit Core-Externals und sl-Tokens', async () => {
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
  assert.match(bundleCode, /\bEntityEmbed\b/);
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

test('dist/server.js exportiert gültiges SDK-v3.0-BackendPlugin inkl. prüfsummengleicher SQL-Migrationen 001–006', async () => {
  const serverBundle = await fs.readFile(path.join(ROOT_DIR, 'dist/server.js'), 'utf8');
  assert.doesNotMatch(
    serverBundle,
    /from\s+["']@sidelineos\/plugin-sdk["']/,
    'dist/server.js darf keine Runtime-Imports aus @sidelineos/plugin-sdk enthalten'
  );

  const serverMod = await import(path.join(ROOT_DIR, 'dist/server.js'));
  const plugin = serverMod.default;
  assert.equal(plugin.manifest.id, 'playbook');
  assert.equal(plugin.manifest.sdkVersion, '3.0');
  assert.equal(typeof plugin.handleRequest, 'function');
  assert.equal(typeof plugin.handlePublicRequest, 'function');
  assert.equal(typeof plugin.searchEntities, 'function');
  assert.equal(typeof plugin.listPickableEntities, 'function');
  assert.equal(typeof plugin.resolveEntities, 'function');
  assert.equal(typeof plugin.exportEntityData, 'function');

  const mig001 = await fs.readFile(path.join(ROOT_DIR, 'migrations/001_playbook_init.sql'), 'utf8');
  const mig002 = await fs.readFile(path.join(ROOT_DIR, 'migrations/002_playbook_v2_metadata.sql'), 'utf8');
  const mig003 = await fs.readFile(path.join(ROOT_DIR, 'migrations/003_playbook_multiscope.sql'), 'utf8');
  const mig004 = await fs.readFile(path.join(ROOT_DIR, 'migrations/004_github_sync.sql'), 'utf8');
  const mig005 = await fs.readFile(
    path.join(ROOT_DIR, 'migrations/005_sdk_v3_spaces_and_boards.sql'),
    'utf8'
  );
  const mig006 = await fs.readFile(
    path.join(ROOT_DIR, 'migrations/006_entity_views.sql'),
    'utf8'
  );
  assert.match(mig001, /CREATE TABLE IF NOT EXISTS mod_playbook_playbooks/);
  assert.match(mig002, /ADD COLUMN IF NOT EXISTS storage_key TEXT/);
  assert.match(mig002, /ADD COLUMN IF NOT EXISTS play_type TEXT/);
  assert.match(mig003, /ADD COLUMN IF NOT EXISTS scope_type TEXT/);
  assert.match(mig003, /ADD COLUMN IF NOT EXISTS visibility TEXT/);
  assert.match(mig004, /CREATE TABLE IF NOT EXISTS mod_playbook_github_sync/);
  assert.match(mig004, /CREATE TABLE IF NOT EXISTS mod_playbook_github_file_state/);
  assert.match(mig005, /SET scope_type = 'space'/);
  assert.match(mig006, /CREATE TABLE IF NOT EXISTS mod_playbook_play_views/);

  assert.ok(Array.isArray(plugin.migrations), 'backendPlugin.migrations muss für Core v0.3.0 gesetzt sein');
  assert.deepEqual(
    plugin.migrations.map((m) => m.name),
    [
      '001_playbook_init.sql',
      '002_playbook_v2_metadata.sql',
      '003_playbook_multiscope.sql',
      '004_github_sync.sql',
      '005_sdk_v3_spaces_and_boards.sql',
      '006_entity_views.sql',
    ]
  );

  const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
  const expectedFiles = [mig001, mig002, mig003, mig004, mig005, mig006];
  for (let i = 0; i < expectedFiles.length; i += 1) {
    assert.equal(
      sha256(plugin.migrations[i].sql),
      sha256(expectedFiles[i]),
      `${plugin.migrations[i].name} muss byte-identisch (SHA-256) eingebettet sein`
    );
  }
});

test('src/sdk.d.ts bildet den vollständigen SDK-v3.0-Vertrag (Space, Grants, Metrics, EntityEmbed, Entity-Hooks) ab', async () => {
  const sdkTypes = await fs.readFile(path.join(ROOT_DIR, 'src/sdk.d.ts'), 'utf8');
  assert.match(sdkTypes, /SIDELINE_SDK_VERSION:\s*'3\.0'/);
  assert.match(sdkTypes, /type SpaceRolle = 'SPACE_ADMIN' \| 'STAFF' \| 'MEMBER' \| 'GUEST'/);
  assert.match(sdkTypes, /type SpaceStatus = 'ACTIVE' \| 'ARCHIVED' \| 'LOCKED'/);
  assert.match(sdkTypes, /type PluginCatalogCategory/);
  assert.match(sdkTypes, /type PluginNavigationSection/);
  assert.match(sdkTypes, /interface SpaceKontext/);
  assert.match(sdkTypes, /interface MemberSpaceSummary/);
  assert.match(sdkTypes, /interface PluginGrantsScope/);
  assert.match(sdkTypes, /interface PluginMetricsScope/);
  assert.match(sdkTypes, /interface PluginEntityDef/);
  assert.match(sdkTypes, /interface EntityEmbedProps/);
  assert.match(sdkTypes, /interface EntityLiveSession/);
  assert.match(sdkTypes, /interface PickableEntityItem/);
  assert.match(sdkTypes, /interface ResolvedEntitySummary/);
  assert.match(sdkTypes, /effectiveRole:\s*SpaceRolle \| null/);
  assert.match(sdkTypes, /userTags:\s*string\[\]/);
  assert.match(sdkTypes, /isReadOnly:\s*boolean/);
  assert.match(sdkTypes, /searchEntities\?:/);
  assert.match(sdkTypes, /listPickableEntities\?:/);
  assert.match(sdkTypes, /resolveEntities\?:/);
  assert.match(sdkTypes, /exportEntityData\?:/);
  assert.match(sdkTypes, /EntityEmbed\?:\s*ComponentType<EntityEmbedProps>/);
  assert.match(sdkTypes, /function definierePlugin/);
  assert.match(sdkTypes, /function definiereBackendPlugin/);
});

test('Release-Packaging erzeugt valides USTAR .tar.gz mit plugin.json und allen sechs SQL-Migrationen', async () => {
  const { erzeugeTarGzBuffer } = await import(path.join(ROOT_DIR, 'scripts/pack.mjs'));
  const manifestBuf = await fs.readFile(path.join(ROOT_DIR, 'plugin.json'));
  const clientBuf = await fs.readFile(path.join(ROOT_DIR, 'dist/client.js'));
  const serverBuf = await fs.readFile(path.join(ROOT_DIR, 'dist/server.js'));
  const mig001Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/001_playbook_init.sql'));
  const mig002Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/002_playbook_v2_metadata.sql'));
  const mig003Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/003_playbook_multiscope.sql'));
  const mig004Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/004_github_sync.sql'));
  const mig005Buf = await fs.readFile(
    path.join(ROOT_DIR, 'migrations/005_sdk_v3_spaces_and_boards.sql')
  );
  const mig006Buf = await fs.readFile(path.join(ROOT_DIR, 'migrations/006_entity_views.sql'));

  const gz = erzeugeTarGzBuffer({
    'plugin.json': manifestBuf,
    'dist/client.js': clientBuf,
    'dist/server.js': serverBuf,
    'migrations/001_playbook_init.sql': mig001Buf,
    'migrations/002_playbook_v2_metadata.sql': mig002Buf,
    'migrations/003_playbook_multiscope.sql': mig003Buf,
    'migrations/004_github_sync.sql': mig004Buf,
    'migrations/005_sdk_v3_spaces_and_boards.sql': mig005Buf,
    'migrations/006_entity_views.sql': mig006Buf,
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
    'migrations/005_sdk_v3_spaces_and_boards.sql',
    'migrations/006_entity_views.sql',
  ]);
});

test('README verweist auf AdrianMelendez/obsidian-football-playbook und Release-Workflow nutzt Plugin-Assets', async () => {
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

test('Paket 6: Docs-as-Code-Standard (01–04, SVG-Logo, README v3.0 & Docs-Sync-Workflow)', async () => {
  const docFiles = [
    'docs/01-ueberblick.md',
    'docs/02-bedienung.md',
    'docs/03-integration-und-export.md',
    'docs/04-entwicklung.md',
  ];
  for (let i = 0; i < docFiles.length; i += 1) {
    const content = await fs.readFile(path.join(ROOT_DIR, docFiles[i]), 'utf8');
    assert.match(content, /^---\n[\s\S]*plugin:\s*playbook[\s\S]*sdkVersion:\s*"3\.0"[\s\S]*---/);
    assert.match(content, new RegExp(`order:\\s*${i + 1}`));
    assert.match(content, /^#\s+.+/m);
  }

  const logoSvg = await fs.readFile(path.join(ROOT_DIR, 'docs/assets/playbook-logo.svg'), 'utf8');
  assert.match(logoSvg, /<svg[^>]+viewBox="0 0 128 128"/);
  assert.doesNotMatch(logoSvg, /<script/i);

  const readme = await fs.readFile(path.join(ROOT_DIR, 'README.md'), 'utf8');
  assert.match(readme, /docs\/assets\/playbook-logo\.svg/);
  assert.match(readme, /docs\/01-ueberblick\.md/);
  assert.match(readme, /docs\/04-entwicklung\.md/);
  assert.match(readme, /SDK.*3\.0|v3\.0/i);

  const docsSync = await fs.readFile(
    path.join(ROOT_DIR, '.github/workflows/sync-docs.yml'),
    'utf8'
  );
  assert.match(docsSync, /DOC_SLUG:\s*playbook/);
  assert.match(docsSync, /TARGET_REPO:\s*moritztw\/SidelineOS/);
  assert.match(docsSync, /docs\/01-ueberblick\.md/);
  assert.doesNotMatch(docsSync, /^\s*if:.*secrets\./m);

  // VitePress-Dead-Link-Schutz: Jeder relative Link in README.md und docs/*.md muss innerhalb von README.md oder docs/ liegen
  const syncedMarkdownFiles = ['README.md', ...docFiles, 'docs/AI_HANDSHAKE_BASEPLAYS.md'];
  const linkRegex = /\]\(([^)\s]+)\)/g;
  for (const relFile of syncedMarkdownFiles) {
    const text = await fs.readFile(path.join(ROOT_DIR, relFile), 'utf8');
    let match;
    while ((match = linkRegex.exec(text)) !== null) {
      const target = match[1].split('#')[0];
      if (!target || /^https?:\/\//i.test(target) || target.startsWith('mailto:')) continue;
      const resolved = path.normalize(path.join(path.dirname(relFile), target));
      assert.ok(
        resolved === 'README.md' || resolved.startsWith(`docs${path.sep}`),
        `Dead Link in ${relFile}: "${target}" verweist außerhalb des gespiegelten Docs-Ordners (${resolved})`
      );
      await fs.access(path.join(ROOT_DIR, resolved));
    }
  }
});

