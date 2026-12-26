import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANNOTATION_COLOR_PALETTE,
  adjustAnchorsForPointInsert,
  adjustAnchorsForPointRemove,
  buildWavySvgPath,
  cascadeDeleteAnnotations,
  cascadeDeletePlayerRouteBranches,
  insertPointOnPolyline,
  isEquipmentAnnotation,
  MAX_DIAGRAM_ANNOTATIONS,
  nextBadgeNumber,
  resolveAnchorPoint,
  sanitizeAnnotations,
  syncAnchoredAnnotations,
  trimScreenPathStart,
} from '../src/domain/annotations.ts';
import {
  PLAY_DIAGRAM_SCHEMA,
  PLAYBOOK_SUMMARY_SCHEMA,
  PRESET_LAST_VIEWED_PLAY,
  PRESET_LATEST_PLAY,
  buildEmptyPresetSummary,
  buildPlaySummary,
  buildPlaybookEntityUri,
  buildPlaybookSummary,
  buildUnavailableSummary,
  exportPlayDiagramData,
  exportPlaybookSummaryData,
  parsePlaybookDeepLink,
  parsePlaybookEntityUri,
  resolveEffectivePresetSubjectMode,
} from '../src/domain/entities.ts';
import {
  buildDefaultBlocksForBook,
  buildNonFootballDiagram,
  defaultSurfaceForBook,
  DRILL_EQUIPMENT_ITEMS,
  resolveDefaultSportPack,
  resolveSurface,
  SOCCER_FORMATIONS,
  SURFACES,
} from '../src/domain/sportPacks.ts';
import {
  createDefaultBlock,
  formatBlocksPlainText,
  MAX_BOARD_BLOCKS,
  renderBlocksToMarkdown,
  resolveVisibleBlocks,
  sanitizeBlocks,
} from '../src/domain/blocks.ts';
import {
  buildPlayExportRecord,
  buildSinglePlayJsonPayload,
  buildStoreZip,
  listRegisteredExportProviders,
  registerPlaybookExportProvider,
  slugifyExportFilename,
} from '../src/domain/export.ts';
import {
  buildCatalogEntriesFromTreePaths,
  computeThreeWaySyncPlan,
  isSafeRepoRelativePath,
  normalizeGitHubBasePath,
  parseBaseplaysCatalog,
  parseFormationFileJson,
  parseGitHubRepoInput,
} from '../src/domain/githubSync.ts';
import {
  browsePublicGitHubRepo,
  decryptGitHubToken,
  encryptGitHubToken,
  maskGitHubTokenHint,
  pushFilesAtomicallyToGitHub,
} from '../src/services/githubClient.ts';
import {
  buildPdfmeExportBase,
  createPdfmeHandoff,
  fetchPdfmeTemplates,
  PDFME_MAX_RECORDS_PER_EXPORT,
  renderPdfmeDirectPdf,
  resolvePdfmeAppUrl,
} from '../src/ui/pdfmeExport.ts';
import { buildTransferMenuSections } from '../src/ui/transferMenuModel.ts';
import {
  buildInitialDiagram,
  clampFieldSpanYards,
  computeFieldViewport,
  computePlayerLabelFontSize,
  finalizePlayerLabel,
  FORMATS,
  formatYardLineLabel,
  getDefaultFieldSpanForFormation,
  getDefaultLosYardLineForFormation,
  getFieldSpanPresets,
  getDefaultYardLineForZone,
  getOpposingFormationSide,
  getOpposingPlayerSide,
  getTotalFieldLengthYards,
  hashShiftYards,
  MAX_FORMATION_PLAYER_LABEL_LENGTH,
  normalizePlayerLabelInput,
  onHash,
  playerNames,
  resolveFieldGeometry,
  resolveFieldZoneBounds,
  resolveLosYardLine,
} from '../src/domain/formations.ts';
import {
  mirrorAssignments,
  mirrorBlocks,
  mirrorDiagram,
  mirroredName,
  swapSides,
} from '../src/domain/mirror.ts';
import {
  buildFormationStoragePath,
  buildPlayStoragePath,
  buildPlaybookStoragePath,
  computeSha256Hex,
  parsePlayMarkdown,
  serializePlayMarkdown,
} from '../src/domain/playFile.ts';
import {
  filterPlays,
  getPlayTypeOptions,
  groupPlays,
  normalizePlayType,
  PLAY_TYPE_NONE_FILTER,
  playTypeLabel,
} from '../src/domain/playTypes.ts';
import {
  clampRouteDepth,
  clampStrokeWidth,
  createBranchFromTemplate,
  createDiagramRoute,
  DEFENSE_ACTION_KEYS,
  DEFENSE_MAN_ACTION_KEYS,
  depthToStepsHint,
  getDefaultRouteDepth,
  getRouteOrigin,
  getZoneRadii,
  MAN_COVERAGE_TAGS,
  OFFENSE_BLOCK_ACTION_KEYS,
  OFFENSE_MOTION_ACTION_KEYS,
  routePoints,
  ROUTES,
} from '../src/domain/routes.ts';
import {
  createPlaybookBundle,
  parsePlaybookBundle,
  sanitizeDiagram,
} from '../src/domain/share.ts';
import { parseTags, tagLabel } from '../src/domain/tags.ts';
import { PLAYBOOK_BUNDLE_TYPE, PLAYBOOK_BUNDLE_VERSION } from '../src/domain/types.ts';

test('Formationen enthalten die korrekte Spieleranzahl in allen Formaten', () => {
  for (const [key, def] of Object.entries(FORMATS)) {
    for (const [name, players] of Object.entries(def.offense)) {
      assert.equal(players.length, def.players, `${key} Offense "${name}"`);
    }
    for (const [name, players] of Object.entries(def.defense)) {
      assert.equal(players.length, def.players, `${key} Defense "${name}"`);
    }
    for (const [name, players] of Object.entries(def.special_teams)) {
      assert.equal(players.length, def.players, `${key} Special Teams "${name}"`);
    }
  }
});

test('onHash verschiebt Core-Spieler exakt mit dem Ball und skaliert Receiver innerhalb der Sidelines', () => {
  const fmt = FORMATS['11-man tackle'];
  const shift = hashShiftYards(fmt, 'right');
  const shifted = onHash(fmt.offense['Spread 2x2'], fmt, shift);
  const half = fmt.width / 2;

  const center = shifted.find(([label]) => label === 'C');
  assert.ok(center);
  assert.equal(center[1], Math.round(shift * 10) / 10);

  for (const [, x] of shifted) {
    assert.ok(Math.abs(x) <= half, `Spieler außerhalb der Seitenlinie: ${x}`);
  }
});

test('playerNames vergibt eindeutige left/right-Namen aus Perspektive der jeweiligen Seite', () => {
  const defNames = playerNames('defense', [
    ['C', -19, 7],
    ['C', 19, 7],
    ['FS', 0, 12],
  ]);
  assert.deepEqual(defNames, ['C right', 'C left', 'FS']);
});

test('routePoints und createDiagramRoute berechnen konsistente Koordinaten', () => {
  const slant = routePoints('Slant', 10, 1, 1, -1, 1);
  assert.deepEqual(slant, [
    [10, 1],
    [10, -2],
    [5, -7],
  ]);
  assert.ok(ROUTES.Wheel.curved);

  const leftReceiverRoute = createDiagramRoute('Out', -20, 'offense');
  assert.equal(leftReceiverRoute.points[2][0], -5);
  assert.equal(leftReceiverRoute.points[2][1], -6);
});

test('Issue #8 & #15: Reach/Pull Richtung Links/Rechts und Linienstärke funktionieren unabhängig von Spielerposition', () => {
  // Left Tackle (x = -4) mit explizitem Reach nach RECHTS (+x)
  const ltReachRight = createDiagramRoute('Reach Block', -4, 'offense', {
    direction: 'right',
    strokeWidth: 3.6,
  });
  assert.ok(ltReachRight.points[1][0] > 0, 'LT Reach Right muss nach +x zeigen');
  assert.equal(ltReachRight.direction, 'right');
  assert.equal(ltReachRight.strokeWidth, 3.6);

  // Right Tackle (x = +4) mit explizitem Reach nach LINKS (-x)
  const rtReachLeft = createDiagramRoute('Reach Block', 4, 'offense', { direction: 'left' });
  assert.ok(rtReachLeft.points[1][0] < 0, 'RT Reach Left muss nach -x zeigen');
  assert.equal(rtReachLeft.direction, 'left');

  // Left Guard (x = -2) mit Pull nach LINKS (-x) vs. RECHTS (+x)
  const lgPullLeft = createDiagramRoute('Pull', -2, 'offense', { direction: 'left' });
  const lgPullRight = createDiagramRoute('Pull', -2, 'offense', { direction: 'right' });
  assert.ok(lgPullLeft.points[lgPullLeft.points.length - 1][0] < 0, 'Pull Left muss nach -x ziehen');
  assert.ok(lgPullRight.points[lgPullRight.points.length - 1][0] > 0, 'Pull Right muss nach +x ziehen');

  // Linienstärke-Clamping & Default-Normalisierung
  assert.equal(clampStrokeWidth(2.4), undefined);
  assert.equal(clampStrokeWidth(0.2), 1.5);
  assert.equal(clampStrokeWidth(99), 5.0);
});

test('Issue #9: Offense- und Defense-Aktionspaletten sind sauber getrennt', () => {
  assert.deepEqual([...OFFENSE_BLOCK_ACTION_KEYS], ['Block', 'Reach Block', 'Pull']);
  assert.deepEqual([...OFFENSE_MOTION_ACTION_KEYS], ['Jet Motion', 'Orbit Motion']);
  assert.deepEqual([...DEFENSE_ACTION_KEYS], ['Blitz', 'Flat Zone', 'Deep Third', 'Hook/Curl']);
});

test('Issue #7: Einstellbare Tiefe / Steps für Standard-Passrouten skaliert Stem- und Scale-Routen exakt', () => {
  assert.equal(getDefaultRouteDepth('Out'), 6);
  assert.equal(getDefaultRouteDepth('Go'), 15);
  assert.equal(clampRouteDepth(0), 1);
  assert.equal(clampRouteDepth(40), 25);
  assert.equal(depthToStepsHint(3), '1–3 Steps');
  assert.equal(depthToStepsHint(10), '5-Step');

  // Standard-Out (6 yd) vs. 10-yd Out auf rechter Seite (+x)
  const defaultOut = createDiagramRoute('Out', 18, 'offense');
  assert.equal(defaultOut.depthYards, undefined);
  assert.deepEqual(defaultOut.points, [[0, 0], [0, -6], [5, -6]]);

  const deepOut = createDiagramRoute('Out', 18, 'offense', { depthYards: 10 });
  assert.equal(deepOut.depthYards, 10);
  assert.deepEqual(deepOut.points, [[0, 0], [0, -10], [5, -10]]);

  // Post (Standard Break 10 yd, End 15 yd) mit Break auf 12 yd -> behält +5 yd Break-Winkel bei (End 17 yd)
  const deepPost = createDiagramRoute('Post', 18, 'offense', { depthYards: 12 });
  assert.equal(deepPost.depthYards, 12);
  assert.deepEqual(deepPost.points, [[0, 0], [0, -12], [-5, -17]]);

  // Go (scale-Modus) auf 20 yd inkl. skalierter 1/3- & 2/3-Abzweigepunkte
  const longGo = createDiagramRoute('Go', -18, 'offense', { depthYards: 20 });
  assert.equal(longGo.depthYards, 20);
  assert.deepEqual(longGo.points, [[0, 0], [0, -6.7], [0, -13.3], [0, -20]]);
});

test('Issue #3 & #6: Pre-Snap Motion + Post-Snap Route Verkettung, Gegner-Dummy-Rotation und Spiegelung', () => {
  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    opposingFormation: '4-3 Over',
    ballHash: 'middle',
  });

  // WR rechts (x > 0) bekommt Jet Motion nach links und danach eine Out-Route ab Snap-Punkt
  const wr = diagram.players.find((p) => p.side === 'offense' && p.x > 10);
  assert.ok(wr);
  wr.preSnapMotion = createDiagramRoute('Jet Motion', wr.x, 'offense', { direction: 'left' });
  const [snapX, snapY] = getRouteOrigin(wr);
  assert.ok(snapX < wr.x, 'Jet Motion nach links verschiebt Snap-X nach links');
  assert.ok(snapY > wr.y, 'Jet Motion bewegt sich leicht ins Backfield (+y)');

  wr.route = createDiagramRoute('Out', snapX, 'offense', { depthYards: 8 });
  assert.equal(wr.route.depthYards, 8);

  // Defense-Dummy mit Ausrichtung (+45° Shade) versehen
  const defDummy = diagram.players.find((p) => p.side === 'defense');
  assert.ok(defDummy);
  defDummy.rotation = 45;
  defDummy.label = '3T';

  // Spiegeln: Motion-Richtung, Motion-Punkte, Route-Punkte und Dummy-Rotation spiegeln sauber
  const mirrored = mirrorDiagram(diagram);
  const mirroredWr = mirrored.players.find((p) => p.id === wr.id);
  const mirroredDef = mirrored.players.find((p) => p.id === defDummy.id);
  assert.ok(mirroredWr?.preSnapMotion);
  assert.equal(mirroredWr.preSnapMotion.direction, 'right');
  assert.equal(
    mirroredWr.preSnapMotion.points[1][0],
    -wr.preSnapMotion.points[1][0]
  );
  assert.equal(mirroredWr.route?.depthYards, 8);
  assert.equal(mirroredDef?.rotation, -45);

  // Sanitization behält preSnapMotion, depthYards und rotation bei
  const sanitized = sanitizeDiagram(diagram, '11-man tackle');
  assert.ok(sanitized);
  const sanWr = sanitized.players.find((p) => p.id === wr.id);
  const sanDef = sanitized.players.find((p) => p.id === defDummy.id);
  assert.equal(sanWr?.preSnapMotion?.kind, 'motion');
  assert.equal(sanWr?.route?.depthYards, 8);
  assert.equal(sanDef?.rotation, 45);
});

test('swapSides, mirroredName und mirrorDiagram spiegeln konsistent links/rechts', () => {
  assert.equal(swapSides('Shotgun Trips Right'), 'Shotgun Trips Left');
  assert.equal(swapSides('RT blockt rechts'), 'LT blockt links');
  assert.equal(mirroredName('Four Verticals'), 'Four Verticals (gespiegelt)');

  const { diagram, assignments } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'left',
  });
  diagram.players[0].route = createDiagramRoute('Slant', diagram.players[0].x, 'offense');

  const mirrored = mirrorDiagram(diagram);
  assert.equal(mirrored.ballHash, 'right');
  assert.equal(mirrored.players[0].x, -diagram.players[0].x);
  assert.equal(mirrored.players[0].label, 'RT');
  assert.equal(mirrored.players[0].route?.points[2][0], -diagram.players[0].route.points[2][0]);

  const mirroredAssign = mirrorAssignments([
    { ...assignments[0], position: 'LT', text: 'Slide left' },
  ]);
  assert.equal(mirroredAssign[0].position, 'RT');
  assert.equal(mirroredAssign[0].text, 'Slide right');
});

test('parseTags normalisiert Eingaben und entfernt Duplikate sowie reine Zahlen', () => {
  assert.deepEqual(parseTags('Red Zone, #3rd Down, 123, red-zone, Pass!'), [
    'red-zone',
    '3rd-down',
    'pass',
  ]);
  assert.equal(tagLabel('red-zone'), 'red zone');
});

test('Kanonisches .play.md Dateiformat und Git-kompatible Storage-Pfade sind verlustfrei (Roundtrip)', async () => {
  const { diagram, assignments } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    opposingFormation: '4-3 Over',
    ballHash: 'middle',
  });
  diagram.players[0].route = createDiagramRoute('Reach Block', diagram.players[0].x, 'offense', {
    direction: 'right',
    strokeWidth: 3.9,
  });
  // Verkettete Motion + Custom Depth Route + Gegner-Dummy-Rotation im Roundtrip testen
  const wr = diagram.players.find((p) => p.side === 'offense' && p.x > 10);
  wr.preSnapMotion = createDiagramRoute('Orbit Motion', wr.x, 'offense', { direction: 'left' });
  wr.route = createDiagramRoute('In', getRouteOrigin(wr)[0], 'offense', { depthYards: 12 });
  const def = diagram.players.find((p) => p.side === 'defense');
  def.rotation = -45;

  const filledAssignments = assignments.map((a, idx) =>
    idx === 0 ? { ...a, text: 'Reach rechts auf 3-Tech' } : a
  );

  const md = serializePlayMarkdown({
    id: 'pl_test1234',
    name: 'Trips Right Mesh',
    season: '2026',
    side: 'offense',
    formationName: 'Shotgun Trips Right',
    playType: 'Pass',
    ballHash: 'middle',
    tags: ['3rd-down', 'man-beater'],
    diagram,
    notes: 'Read: Corner -> Shallow Cross -> Sit.',
    assignments: filledAssignments,
  });

  assert.match(md, /schema: sidelineos-play\/v1/);
  assert.match(md, /# Trips Right Mesh/);
  assert.match(md, /```play-diagram/);

  const sha = await computeSha256Hex(md);
  assert.match(sha, /^[a-f0-9]{64}$/);

  const parsed = parsePlayMarkdown(md, '11-man tackle');
  assert.equal(parsed.name, 'Trips Right Mesh');
  assert.equal(parsed.playType, 'Pass');
  assert.deepEqual(parsed.tags, ['3rd-down', 'man-beater']);
  assert.equal(parsed.notes, 'Read: Corner -> Shallow Cross -> Sit.');
  assert.equal(parsed.assignments.length, 1);
  assert.equal(parsed.assignments[0].text, 'Reach rechts auf 3-Tech');
  assert.equal(parsed.diagram.players[0].route?.strokeWidth, 3.9);
  assert.equal(parsed.diagram.players[0].route?.direction, 'right');

  const parsedWr = parsed.diagram.players.find((p) => p.id === wr.id);
  const parsedDef = parsed.diagram.players.find((p) => p.id === def.id);
  assert.equal(parsedWr?.preSnapMotion?.name, 'Orbit Motion');
  assert.equal(parsedWr?.route?.depthYards, 12);
  assert.equal(parsedDef?.rotation, -45);

  // Git-kompatible Pfade prüfen
  const pbPath = buildPlaybookStoragePath({ id: 'pb_abcdef1234', season: '2026', name: 'Seniors Offense' });
  assert.equal(pbPath, '2026/seniors-offense__cdef1234/playbook.json');
  const playPath = buildPlayStoragePath(
    { id: 'pb_abcdef1234', season: '2026', name: 'Seniors Offense' },
    { id: 'pl_99887766', name: 'Trips Right Mesh' }
  );
  assert.equal(playPath, '2026/seniors-offense__cdef1234/plays/trips-right-mesh__99887766.play.md');
  const formPath = buildFormationStoragePath({
    id: 'fm_11223344',
    format: '11-man tackle',
    side: 'offense',
    name: 'Bunch Wing',
  });
  assert.equal(formPath, 'formations/11-man-tackle/offense/bunch-wing__11223344.formation.json');

  assert.throws(() => parsePlayMarkdown('kein frontmatter'), /YAML-Frontmatter fehlt/);
});

test('parsePlaybookBundle validiert Exporte und lehnt unsichere Payloads ab', () => {
  const { diagram, assignments } = buildInitialDiagram({
    format: '5v5 flag',
    primarySide: 'offense',
    primaryPlayers: FORMATS['5v5 flag'].offense['Spread 2x1'],
    ballHash: 'middle',
  });
  const now = new Date().toISOString();
  const bundle = createPlaybookBundle({
    playbook: {
      id: 'pb1',
      teamId: 't1',
      season: '2026',
      name: 'Flag Base',
      format: '5v5 flag',
      unit: 'OFFENSE',
      description: 'Test',
      createdBy: 'u1',
      createdAt: now,
      updatedAt: now,
    },
    plays: [
      {
        id: 'pl1',
        playbookId: 'pb1',
        teamId: 't1',
        season: '2026',
        name: 'Quick Out',
        side: 'offense',
        formationName: 'Spread 2x1',
        ballHash: 'middle',
        tags: ['pass'],
        diagram,
        notes: 'Quick game',
        assignments,
        createdBy: 'u1',
        createdAt: now,
        updatedAt: now,
      },
    ],
    customFormations: [],
  });

  const parsed = parsePlaybookBundle(JSON.stringify(bundle));
  assert.equal(parsed.skipped, 0);
  assert.equal(parsed.bundle.plays.length, 1);

  assert.throws(
    () =>
      parsePlaybookBundle(
        JSON.stringify({
          type: PLAYBOOK_BUNDLE_TYPE,
          version: PLAYBOOK_BUNDLE_VERSION,
          playbook: { name: 'Bad', format: '5v5 flag', unit: 'OFFENSE' },
          plays: [],
          evil: 'excalidraw-onload-script',
        })
      ),
    /nicht erlaubte Skript-Inhalte/
  );

  assert.throws(() => parsePlaybookBundle('kein json'), /Ungültiges JSON-Format/);
});

test('computeFieldViewport zentriert Defense-Plays korrekt und spiegelt an der LOS (Issues #1 & #2)', () => {
  const offVp = computeFieldViewport({ primarySide: 'offense' });
  assert.equal(offVp.dirX, 1);
  assert.equal(offVp.dirY, 1);
  assert.equal(offVp.topYards, -18);
  assert.equal(offVp.bottomYards, 10);
  assert.equal(offVp.viewOffsetY, 0);
  assert.equal(offVp.fieldSpanYards, 28);
  assert.equal(offVp.losYardLine, 25);
  assert.equal(offVp.isFullField, false);

  const defVp = computeFieldViewport({ primarySide: 'defense' });
  assert.equal(defVp.dirX, -1);
  assert.equal(defVp.dirY, -1);
  assert.equal(defVp.topYards, -10);
  assert.equal(defVp.bottomYards, 18);
  assert.equal(defVp.viewOffsetY, 0);
  assert.equal(defVp.fieldSpanYards, 28);

  const offFlipped = computeFieldViewport({ primarySide: 'offense', flipVertical: true });
  assert.equal(offFlipped.dirX, 1);
  assert.equal(offFlipped.dirY, -1);
  assert.equal(offFlipped.topYards, -10);
  assert.equal(offFlipped.bottomYards, 18);

  // Panning wird exakt auf die reale gegnerische Endzonen-Rücklinie (Own 25 -> Opp Endzone Back bei +86 yd) geclampt
  const panned = computeFieldViewport({ primarySide: 'defense', viewOffsetY: 99 });
  assert.equal(panned.viewOffsetY, panned.maxViewOffsetY);
  assert.equal(panned.bottomYards, 86);
  assert.equal(panned.topYards, 58);

  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'defense',
    primaryPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    ballHash: 'middle',
  });
  const sanitized = sanitizeDiagram(
    { ...diagram, flipVertical: true, viewOffsetY: -4.5 },
    '11-man tackle'
  );
  assert.equal(sanitized?.flipVertical, true);
  assert.equal(sanitized?.viewOffsetY, -4.5);
});

test('Defense-Zonen unterstützen unabhängige Breite/Tiefe & Roundtrip (Issue #4)', () => {
  const flatZone = createDiagramRoute('Flat Zone', -10, 'defense');
  assert.equal(flatZone.kind, 'zone');
  assert.deepEqual(getZoneRadii(flatZone), [4.5, 3.1]);

  const customZone = {
    kind: 'zone',
    name: 'Deep Half',
    points: [[0, 0], [0, -10]],
    zoneRadius: 11.5,
    zoneRadiusY: 6.5,
  };
  assert.deepEqual(getZoneRadii(customZone), [11.5, 6.5]);

  // Extremwerte werden sauber geclampt
  assert.deepEqual(
    getZoneRadii({ kind: 'zone', points: [[0, 0]], zoneRadius: 99, zoneRadiusY: 0.2 }),
    [18, 1.5]
  );

  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'defense',
    primaryPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    ballHash: 'middle',
  });
  diagram.players[0].route = customZone;

  const sanitized = sanitizeDiagram(diagram, '11-man tackle');
  assert.equal(sanitized?.players[0].route?.zoneRadius, 11.5);
  assert.equal(sanitized?.players[0].route?.zoneRadiusY, 6.5);

  const md = serializePlayMarkdown({
    id: 'pl-zone',
    name: 'Cover 2',
    season: '2026',
    side: 'defense',
    formationName: '4-3 Over',
    ballHash: 'middle',
    tags: ['zone'],
    diagram: sanitized,
    notes: '',
    assignments: [],
  });
  const parsed = parsePlayMarkdown(md);
  assert.equal(parsed.diagram.players[0].route?.zoneRadius, 11.5);
  assert.equal(parsed.diagram.players[0].route?.zoneRadiusY, 6.5);
});

test('Man-to-Man Coverage unterstützt Presets, Tags, Spieler-Verknüpfung & Spiegelung (Issue #10)', () => {
  assert.deepEqual(DEFENSE_MAN_ACTION_KEYS, ['Man Lock', 'Bracket', 'QB Spy']);
  assert.ok(MAN_COVERAGE_TAGS.includes('LOCK'));
  assert.ok(MAN_COVERAGE_TAGS.includes('SPY'));

  const lockRoute = createDiagramRoute('Man Lock', 12, 'defense');
  assert.equal(lockRoute.kind, 'man');
  assert.equal(lockRoute.manTag, 'LOCK');

  const spyRoute = createDiagramRoute('QB Spy', 0, 'defense');
  assert.equal(spyRoute.kind, 'man');
  assert.equal(spyRoute.manTag, 'SPY');

  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'defense',
    primaryPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    opposingPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    opposingFormationName: 'Spread 2x2',
    ballHash: 'middle',
  });
  const cb = diagram.players.find((p) => p.side === 'defense' && p.label === 'C');
  const wr = diagram.players.find((p) => p.side === 'offense' && p.label === 'X');
  assert.ok(cb && wr);

  cb.route = {
    kind: 'man',
    name: 'LOCK',
    manTag: 'LOCK',
    targetPlayerId: wr.id,
    points: [
      [0, 0],
      [wr.x - cb.x, wr.y - cb.y],
    ],
  };

  const sanitized = sanitizeDiagram(diagram, '11-man tackle');
  const sanCb = sanitized?.players.find((p) => p.id === cb.id);
  assert.equal(sanCb?.route?.kind, 'man');
  assert.equal(sanCb?.route?.manTag, 'LOCK');
  assert.equal(sanCb?.route?.targetPlayerId, wr.id);

  // Spiegelung erhält targetPlayerId und spiegelt X-Koordinaten konsistent
  const mirrored = mirrorDiagram(sanitized);
  const mirCb = mirrored.players.find((p) => p.id === cb.id);
  const mirWr = mirrored.players.find((p) => p.id === wr.id);
  assert.equal(mirCb?.route?.targetPlayerId, mirWr?.id);
  assert.equal(mirCb?.route?.manTag, 'LOCK');
  assert.equal(mirCb?.route?.points[1][0], -(wr.x - cb.x));
});

test('Redzone- & Goalline-Feldlayouts erweitern Viewport & Endzone sauber (Issue #11)', () => {
  assert.equal(getDefaultYardLineForZone('goalline'), 3);
  assert.equal(getDefaultYardLineForZone('redzone'), 15);
  assert.equal(resolveFieldZoneBounds({ fieldZone: 'open' }), null);

  const glBounds = resolveFieldZoneBounds({ fieldZone: 'goalline', yardLine: 3 });
  assert.deepEqual(glBounds, {
    fieldZone: 'goalline',
    yardLine: 3,
    goalLineY: -3,
    endzoneBackY: -13,
  });

  // Redzone bei 15 yd: Endzone reicht bis -25 yd -> Viewport umfasst Back-Line + 1 yd Puffer (-26)
  const rzOffVp = computeFieldViewport({
    primarySide: 'offense',
    fieldZone: 'redzone',
    yardLine: 15,
  });
  assert.ok(rzOffVp.topYards <= -26, `topYards=${rzOffVp.topYards} muss Endzone abdecken`);
  assert.equal(rzOffVp.bottomYards, 9);

  // Defense-Sicht (dirY = -1): Endzone liegt im positiven Screen-Bereich unten
  const rzDefVp = computeFieldViewport({
    primarySide: 'defense',
    fieldZone: 'redzone',
    yardLine: 15,
  });
  assert.equal(rzDefVp.dirY, -1);
  assert.ok(rzDefVp.bottomYards >= 26, `bottomYards=${rzDefVp.bottomYards} muss Endzone abdecken`);

  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'middle',
  });
  const sanitized = sanitizeDiagram(
    { ...diagram, fieldZone: 'goalline', yardLine: 2 },
    '11-man tackle'
  );
  assert.equal(sanitized?.fieldZone, 'goalline');
  assert.equal(sanitized?.yardLine, 2);

  // Offenes Feld entfernt optionale Redzone-Felder sauber
  const openSanitized = sanitizeDiagram(
    { ...diagram, fieldZone: 'open', yardLine: 15 },
    '11-man tackle'
  );
  assert.equal(openSanitized?.fieldZone, undefined);
  assert.equal(openSanitized?.yardLine, undefined);
});

test('Play-Type-Presets, Filterung und Gruppierung nach Formation / Play-Type (Issue #13)', () => {
  const offTypes = getPlayTypeOptions('offense', 'OFFENSE');
  const defTypes = getPlayTypeOptions('defense', 'DEFENSE');
  const stTypes = getPlayTypeOptions('offense', 'SPECIAL_TEAMS');
  assert.ok(offTypes.some((p) => p.value === 'run'));
  assert.ok(offTypes.some((p) => p.value === 'rpo'));
  assert.ok(defTypes.some((p) => p.value === 'blitz'));
  assert.ok(stTypes.some((p) => p.value === 'punt'));

  assert.equal(playTypeLabel('run', 'de'), 'Run / Lauf');
  assert.equal(playTypeLabel('run', 'en'), 'Run');
  assert.equal(playTypeLabel('Goal-Line Special', 'de'), 'Goal-Line Special');
  assert.equal(normalizePlayType('  rpo  '), 'rpo');

  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'middle',
  });
  const base = {
    playbookId: 'pb1',
    teamId: 't1',
    season: '2026',
    side: 'offense',
    ballHash: 'middle',
    tags: [],
    diagram,
    notes: '',
    assignments: [],
    createdBy: 'u1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const samplePlays = [
    { ...base, id: 'p1', name: 'Inside Zone', formationName: 'Spread 2x2', playType: 'run' },
    { ...base, id: 'p2', name: 'Mesh Rail', formationName: 'Shotgun Trips Right', playType: 'pass' },
    { ...base, id: 'p3', name: 'Bubble Glance', formationName: 'Spread 2x2', playType: 'rpo' },
    { ...base, id: 'p4', name: 'Draft Concept', formationName: 'Pistol', playType: '' },
  ];

  // Filter nach Play-Type und Uncategorized
  assert.deepEqual(
    filterPlays(samplePlays, { playType: 'run' }).map((p) => p.id),
    ['p1']
  );
  assert.deepEqual(
    filterPlays(samplePlays, { playType: PLAY_TYPE_NONE_FILTER }).map((p) => p.id),
    ['p4']
  );
  // Suche findet auch lokalisierte Play-Type-Labels ("Lauf")
  assert.deepEqual(
    filterPlays(samplePlays, { search: 'lauf', locale: 'de' }).map((p) => p.id),
    ['p1']
  );

  // Gruppierung nach Play-Type: "Ohne Play-Type" steht immer ganz am Ende
  const byType = groupPlays(samplePlays, 'playType', {
    uncategorizedLabel: 'Ohne Play-Type',
    locale: 'de',
  });
  assert.deepEqual(
    byType.map((g) => g.label),
    ['Pass', 'RPO', 'Run / Lauf', 'Ohne Play-Type']
  );

  // Gruppierung nach Formation
  const byFormation = groupPlays(samplePlays, 'formation', { locale: 'de' });
  assert.deepEqual(
    byFormation.map((g) => [g.label, g.plays.length]),
    [
      ['Pistol', 1],
      ['Shotgun Trips Right', 1],
      ['Spread 2x2', 2],
    ]
  );

  // Roundtrip über .play.md behält playType bei
  const md = serializePlayMarkdown(samplePlays[2]);
  const parsed = parsePlayMarkdown(md);
  assert.equal(parsed.playType, 'rpo');
});

test('Special Teams Formationen & vergrößerte Spielfeld-Tiefe funktionieren durchgängig (Issues #20 & #21)', () => {
  // Option 1B: Genau 1 verschlankte Basis-Formation je Format & Unit eingebaut (Rest über baseplays-Repo)
  for (const [fmtKey, def] of Object.entries(FORMATS)) {
    assert.equal(Object.keys(def.offense).length, 1, `${fmtKey} offense Basis-Formation`);
    assert.equal(Object.keys(def.defense).length, 1, `${fmtKey} defense Basis-Formation`);
    assert.equal(Object.keys(def.special_teams).length, 1, `${fmtKey} special_teams Basis-Formation`);
    assert.ok(def.special_teams.Kickoff, `${fmtKey} fehlt Special-Teams-Basis-Formation "Kickoff"`);
  }

  assert.equal(getOpposingFormationSide('special_teams'), 'special_teams');
  assert.equal(getOpposingPlayerSide('special_teams'), 'defense');
  assert.equal(getDefaultFieldSpanForFormation('special_teams', 'Kickoff Return', '11-man tackle'), 120);
  assert.equal(getDefaultFieldSpanForFormation('special_teams', 'Kickoff Return', '5v5 flag'), 70);
  assert.equal(getDefaultFieldSpanForFormation('special_teams', 'Punt', '11-man tackle'), 65);
  assert.equal(getDefaultFieldSpanForFormation('special_teams', 'Fieldgoal', '11-man tackle'), undefined);
  assert.equal(getDefaultLosYardLineForFormation('11-man tackle', 'special_teams', 'Kickoff'), 35);
  assert.equal(getDefaultLosYardLineForFormation('11-man tackle', 'special_teams', 'Fieldgoal'), 83);
  assert.equal(clampFieldSpanYards(10), 24);
  assert.equal(clampFieldSpanYards(150, '11-man tackle'), 120);
  assert.equal(clampFieldSpanYards(150, '5v5 flag'), 70);

  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'special_teams',
    primaryPlayers: FORMATS['11-man tackle'].special_teams.Kickoff,
    opposingFormation: 'Kickoff',
    opposingPlayers: FORMATS['11-man tackle'].special_teams.Kickoff,
    ballHash: 'middle',
    fieldSpanYards: 65,
    losYardLine: 35,
  });

  assert.equal(diagram.primarySide, 'special_teams');
  assert.equal(diagram.fieldSpanYards, 65);
  assert.equal(diagram.losYardLine, 35);
  assert.equal(diagram.players.length, 22);
  assert.equal(diagram.players.filter((p) => p.side === 'special_teams').length, 11);
  assert.equal(diagram.players.filter((p) => p.side === 'defense').length, 11);

  const vp65 = computeFieldViewport(diagram);
  assert.equal(vp65.fieldSpanYards, 65);
  assert.equal(vp65.bottomYards - vp65.topYards, 65);
  assert.equal(vp65.losYardLine, 35);

  const stSanitized = sanitizeDiagram(diagram, '11-man tackle');
  assert.equal(stSanitized?.primarySide, 'special_teams');
  assert.equal(stSanitized?.fieldSpanYards, 65);
  assert.equal(stSanitized?.losYardLine, 35);

  const md = serializePlayMarkdown({
    id: 'pl-st-1',
    name: 'Middle Return',
    season: '2026',
    side: 'special_teams',
    formationName: 'Kickoff Return',
    playType: 'kick_return',
    ballHash: 'middle',
    tags: ['special-teams'],
    diagram: stSanitized,
    notes: 'Wedge in der Mitte halten',
    assignments: [],
  });
  const parsed = parsePlayMarkdown(md, '11-man tackle');
  assert.equal(parsed.side, 'special_teams');
  assert.equal(parsed.diagram.primarySide, 'special_teams');
  assert.equal(parsed.diagram.fieldSpanYards, 65);
  assert.equal(parsed.diagram.losYardLine, 35);
});

test('Reales 120-yd Tackle- & 70-yd Flag-Footballfeld mit LOS-Yardline, beiden Endzonen & Gesamtfeld-Ansicht (Issue #23)', () => {
  assert.equal(getTotalFieldLengthYards('11-man tackle'), 120);
  assert.equal(getTotalFieldLengthYards('9-man tackle'), 120);
  assert.equal(getTotalFieldLengthYards('5v5 flag'), 70);
  assert.deepEqual(getFieldSpanPresets('11-man tackle'), [28, 45, 65, 90, 120]);
  assert.deepEqual(getFieldSpanPresets('5v5 flag'), [28, 45, 65, 70]);

  assert.equal(formatYardLineLabel(25, 100, 'de'), 'Eig. 25');
  assert.equal(formatYardLineLabel(50, 100, 'de'), '50');
  assert.equal(formatYardLineLabel(85, 100, 'de'), 'Geg. 15');
  assert.equal(formatYardLineLabel(85, 100, 'en'), 'Opp 15');
  assert.equal(formatYardLineLabel(40, 50, 'de'), 'Geg. 10');

  // Legacy Redzone/Goalline-Plays werden sauber auf reale LOS-Yardline abgebildet
  assert.equal(resolveLosYardLine({ format: '11-man tackle', fieldZone: 'redzone', yardLine: 15 }), 85);
  assert.equal(resolveLosYardLine({ format: '11-man tackle', fieldZone: 'goalline', yardLine: 3 }), 97);
  assert.equal(resolveLosYardLine({ format: '5v5 flag' }), 15);

  // Geometrie an eigener 35 (Kickoff): Eigene GL = +35, Eigene EZ Back = +45, Geg. GL = -65, Geg. EZ Back = -75
  const kickoffGeom = resolveFieldGeometry({ format: '11-man tackle', losYardLine: 35 });
  assert.equal(kickoffGeom.ownGoalLineY, 35);
  assert.equal(kickoffGeom.ownEndzoneBackY, 45);
  assert.equal(kickoffGeom.oppGoalLineY, -65);
  assert.equal(kickoffGeom.oppEndzoneBackY, -75);

  // Gesamtfeld-Ansicht zeigt beide Endzonen vollständig (inkl. 1 yd Rand)
  const fullVp = computeFieldViewport({
    format: '11-man tackle',
    primarySide: 'special_teams',
    losYardLine: 35,
    fieldSpanYards: 120,
  });
  assert.equal(fullVp.isFullField, true);
  assert.equal(fullVp.fieldSpanYards, 120);
  assert.equal(fullVp.topYards, -76);
  assert.equal(fullVp.bottomYards, 46);
  assert.equal(fullVp.minViewOffsetY, 0);
  assert.equal(fullVp.maxViewOffsetY, 0);

  // Backed-up an eigener 2-yd-Linie: Viewport bleibt innerhalb der eigenen Endzonen-Rücklinie (+13 yd)
  const backedUpVp = computeFieldViewport({
    format: '11-man tackle',
    primarySide: 'offense',
    losYardLine: 2,
    viewOffsetY: 50,
  });
  assert.equal(backedUpVp.bottomYards, 13);
});

test('Export-Datenmapper, Store-ZIP-Builder & erweiterbare ExportProvider-Registry (Issue #18)', () => {
  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'right',
  });
  const qb = diagram.players.find((p) => p.label === 'QB');
  const wr = diagram.players.find((p) => p.label === 'X');
  assert.ok(qb && wr);
  wr.route = {
    kind: 'pass',
    name: 'Post',
    depthYards: 12,
    points: [
      [0, 0],
      [0, -12],
      [5, -18],
    ],
  };

  const play = {
    id: 'play-1',
    playbookId: 'pb-1',
    name: 'Trips Right — Mesh',
    side: 'offense',
    formationName: 'Spread 2x2',
    playType: 'pass',
    ballHash: 'right',
    tags: ['3rd-down', 'pass'],
    notes: 'QB liest zuerst Corner gegen Cover 2.',
    diagram,
    assignments: [{ playerId: wr.id, text: '12 yd Stem, innen über Safety brechen' }],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
  const playbook = {
    id: 'pb-1',
    name: 'Offense 2026',
    format: '11-man tackle',
    unit: 'OFFENSE',
    season: '2026',
    description: '',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  const rec = buildPlayExportRecord({
    play,
    playbook,
    teamName: 'Nord Falcons',
    season: '2026',
    locale: 'de',
    diagramImage: 'data:image/png;base64,iVBORw0KGgo=',
  });

  assert.equal(rec.playName, 'Trips Right — Mesh');
  assert.equal(rec.playbookName, 'Offense 2026');
  assert.equal(rec.teamName, 'Nord Falcons');
  assert.equal(rec.coachingPoints, 'QB liest zuerst Corner gegen Cover 2.');
  assert.equal(rec.diagramImage, 'data:image/png;base64,iVBORw0KGgo=');
  assert.ok(Array.isArray(rec.assignments));
  assert.equal(rec.assignments.length, 11);
  const wrRow = rec.assignments.find((row) => row[0] === wr.assignmentKey);
  assert.deepEqual(wrRow, [wr.assignmentKey, 'Post (12 yd)', '12 yd Stem, innen über Safety brechen']);

  const singleJson = JSON.parse(
    buildSinglePlayJsonPayload({ play, playbook, teamName: 'Nord Falcons', season: '2026' })
  );
  assert.equal(singleJson.kind, 'sidelineos-play');
  assert.equal(singleJson.play.id, 'play-1');

  assert.equal(slugifyExportFilename('Trips Right — Mesh (ÄÖÜ)!'), 'trips-right-mesh-aou');

  // Store-ZIP-Struktur prüfen (Local Header, Central Directory, EOCD)
  const enc = new TextEncoder();
  const zip = buildStoreZip([
    { name: '01-play.svg', data: enc.encode('<svg></svg>') },
    { name: '02-play.svg', data: enc.encode('<svg id="b"></svg>') },
  ]);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50); // Local File Header
  assert.equal(dv.getUint32(zip.length - 22, true), 0x06054b50); // EOCD
  assert.equal(dv.getUint16(zip.length - 12, true), 2); // 2 Einträge

  // Erweiterbare ExportProvider-Registry (lokal + globaler Plugin-Hook)
  const unregister = registerPlaybookExportProvider({
    id: 'social-share-test',
    label: 'In Social Media teilen',
    scopes: ['play'],
    execute: async () => ({ message: 'Geteilt' }),
  });
  try {
    assert.ok(listRegisteredExportProviders('play').some((p) => p.id === 'social-share-test'));
    assert.equal(listRegisteredExportProviders('playbook').some((p) => p.id === 'social-share-test'), false);
  } finally {
    unregister();
  }
  assert.equal(listRegisteredExportProviders().some((p) => p.id === 'social-share-test'), false);
});

test('sidelineos-pdfme SDK v3.0 Integration: Space-Routing, Option A, Option C & 409/423-Fallback', async () => {
  assert.equal(
    buildPdfmeExportBase({ scopeType: 'user', scopeId: 'u1' }),
    '/api/v3/plugins/pdfme/me/export'
  );
  assert.equal(
    buildPdfmeExportBase({ scopeType: 'space', scopeId: 'sp1', spaceId: 'sp1' }),
    '/api/v3/plugins/pdfme/spaces/sp1/export'
  );

  assert.equal(
    resolvePdfmeAppUrl('?handoff=hof-1', '/spaces/sp1/modules/playbook/editor'),
    '/spaces/sp1/modules/pdfme?handoff=hof-1'
  );
  assert.equal(
    resolvePdfmeAppUrl('?handoff=hof-2', '/modules/playbook/playbooks'),
    '/modules/pdfme?handoff=hof-2'
  );
  assert.equal(
    resolvePdfmeAppUrl('?handoff=hof-3', '/other', { scopeType: 'space', scopeId: 'sp9', spaceId: 'sp9' }),
    '/spaces/sp9/modules/pdfme?handoff=hof-3'
  );

  // 404 blendet pdfme still aus
  const hidden = await fetchPdfmeTemplates(
    { scopeType: 'space', scopeId: 'sp1', spaceId: 'sp1' },
    'playbook',
    async () => new Response('Not Found', { status: 404 })
  );
  assert.equal(hidden.available, false);
  assert.deepEqual(hidden.templates, []);

  // Option A Direkt-PDF mit 423-Lock-Fallback auf /me
  const calledUrls = [];
  const pdfResult = await renderPdfmeDirectPdf(
    { scopeType: 'space', scopeId: 'sp1', spaceId: 'sp1', isLocked: true },
    { templateId: 'tpl-1', fileName: 'offense', inputs: [{ playName: 'Mesh' }] },
    async (url) => {
      calledUrls.push(String(url));
      if (String(url).includes('/spaces/sp1/')) {
        return new Response('Locked', { status: 423 });
      }
      return new Response(
        JSON.stringify({
          pdfBase64: Buffer.from('%PDF-1.7 test').toString('base64'),
          fileName: 'offense.pdf',
          pageCount: 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  );
  assert.deepEqual(calledUrls, [
    '/api/v3/plugins/pdfme/spaces/sp1/export/templates/tpl-1/render',
    '/api/v3/plugins/pdfme/me/export/templates/tpl-1/render',
  ]);
  assert.equal(pdfResult.fileName, 'offense.pdf');
  assert.equal(pdfResult.pageCount, 1);

  // Limit > 50 Plays wird clientseitig abgefangen
  await assert.rejects(
    () =>
      renderPdfmeDirectPdf(
        { scopeType: 'user', scopeId: 'u1' },
        {
          templateId: 'tpl-1',
          fileName: 'big',
          inputs: Array.from({ length: PDFME_MAX_RECORDS_PER_EXPORT + 1 }, () => ({})),
        },
        async () => new Response('', { status: 200 })
      ),
    /maximal 50 Plays/
  );

  // Option C Handoff
  const handoff = await createPdfmeHandoff(
    { scopeType: 'user', scopeId: 'u1' },
    { templateId: 'tpl-1', fileName: 'mesh', inputs: [{ playName: 'Mesh' }] },
    async () =>
      new Response(
        JSON.stringify({
          handoffId: 'hof-123',
          openQuery: '?handoff=hof-123',
          expiresAt: '2026-12-11T12:00:00Z',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
  );
  assert.equal(handoff.handoffId, 'hof-123');
  assert.equal(handoff.openQuery, '?handoff=hof-123');
  assert.equal(handoff.targetUrl, '/modules/pdfme?handoff=hof-123');
});

test('GitHub-Sync Domain: Repo-Validierung, Katalog-Parser, Formations-Parser & 3-Wege-Sync-Plan (Issue #16)', () => {
  const parsedSlug = parseGitHubRepoInput('moritztw/sidelineos-playbook-baseplays', 'main', 'sub/dir');
  assert.deepEqual(parsedSlug, {
    owner: 'moritztw',
    repo: 'sidelineos-playbook-baseplays',
    branch: 'main',
    basePath: 'sub/dir',
  });

  const parsedUrl = parseGitHubRepoInput('https://github.com/moritztw/my-playbook.git', 'dev');
  assert.equal(parsedUrl.owner, 'moritztw');
  assert.equal(parsedUrl.repo, 'my-playbook');
  assert.equal(parsedUrl.branch, 'dev');

  // Nicht-GitHub-Hosts & Path Traversal werden strikt abgelehnt
  assert.throws(() => parseGitHubRepoInput('https://evil.example.com/a/b'), /github\.com/);
  assert.throws(() => normalizeGitHubBasePath('../secret'), /Ungültiger Basis-Pfad/);
  assert.equal(isSafeRepoRelativePath('plays/test.play.md'), true);
  assert.equal(isSafeRepoRelativePath('../etc/passwd'), false);
  assert.equal(isSafeRepoRelativePath('/abs/path.md'), false);

  // Formations-Datei validieren
  const validForm = parseFormationFileJson(
    JSON.stringify({
      schema: 'sidelineos-formation/v1',
      name: 'Trips Right',
      format: '5v5 flag',
      side: 'offense',
      players: [
        ['C', 0, 1],
        ['QB', 0, 4.5],
        ['X', -9, 1.5],
        ['Y', 5, 1.5],
        ['Z', 9.5, 2],
      ],
    })
  );
  assert.equal(validForm?.name, 'Trips Right');
  assert.equal(validForm?.players.length, 5);
  // Falsche Spieleranzahl wird abgewiesen
  assert.equal(
    parseFormationFileJson(
      JSON.stringify({ name: 'Broken', format: '5v5 flag', side: 'offense', players: [['C', 0, 1]] })
    ),
    null
  );

  // catalog.json & Tree-Fallback
  const catEntries = parseBaseplaysCatalog(
    JSON.stringify({
      schemaVersion: 1,
      formations: [
        {
          id: 'f1',
          name: 'Trips Right',
          format: '11-man tackle',
          side: 'offense',
          path: 'formations/11-man-tackle/offense/trips-right.formation.json',
          tags: ['spread'],
        },
        {
          id: 'bad',
          name: 'Traversal',
          path: '../evil.formation.json',
        },
      ],
      plays: [
        {
          id: 'p1',
          name: 'Mesh Concept',
          format: '11-man tackle',
          side: 'offense',
          path: 'plays/11-man-tackle/offense/mesh.play.md',
        },
      ],
    })
  );
  assert.equal(catEntries?.length, 2);
  assert.equal(catEntries?.[0].kind, 'formation');
  assert.equal(catEntries?.[1].kind, 'play');

  const treeEntries = buildCatalogEntriesFromTreePaths([
    'plays/5v5-flag/offense/quick-slants.play.md',
    'formations/9-man-tackle/defense/2-4-3.formation.json',
    'README.md',
  ]);
  assert.equal(treeEntries.length, 2);
  assert.equal(treeEntries[0].format, '5v5 flag');
  assert.equal(treeEntries[1].side, 'defense');

  // 3-Wege-Sync-Plan: Push, Pull, Conflict & Unchanged
  const plan = computeThreeWaySyncPlan({
    localFiles: [
      { path: 'a/only-local.play.md', entityType: 'play', entityId: 'p1', label: 'Local', content: '', sha256: 'sha-l1' },
      { path: 'a/changed-local.play.md', entityType: 'play', entityId: 'p2', label: 'ModL', content: '', sha256: 'sha-l2-new' },
      { path: 'a/changed-remote.play.md', entityType: 'play', entityId: 'p3', label: 'ModR', content: '', sha256: 'sha-base3' },
      { path: 'a/conflict.play.md', entityType: 'play', entityId: 'p4', label: 'Conf', content: '', sha256: 'sha-local4' },
      { path: 'a/same.play.md', entityType: 'play', entityId: 'p5', label: 'Same', content: '', sha256: 'sha-same5' },
    ],
    remoteFiles: [
      { path: 'a/only-remote.play.md', blobSha: 'b0', sha256: 'sha-r0' },
      { path: 'a/changed-local.play.md', blobSha: 'b2', sha256: 'sha-base2' },
      { path: 'a/changed-remote.play.md', blobSha: 'b3-new', sha256: 'sha-r3-new' },
      { path: 'a/conflict.play.md', blobSha: 'b4-new', sha256: 'sha-remote4' },
      { path: 'a/same.play.md', blobSha: 'b5', sha256: 'sha-same5' },
    ],
    trackedState: [
      { filePath: 'a/changed-local.play.md', entityType: 'play', entityId: 'p2', lastSyncedSha256: 'sha-base2', remoteBlobSha: 'b2' },
      { filePath: 'a/changed-remote.play.md', entityType: 'play', entityId: 'p3', lastSyncedSha256: 'sha-base3', remoteBlobSha: 'b3' },
      { filePath: 'a/conflict.play.md', entityType: 'play', entityId: 'p4', lastSyncedSha256: 'sha-base4', remoteBlobSha: 'b4' },
      { filePath: 'a/same.play.md', entityType: 'play', entityId: 'p5', lastSyncedSha256: 'sha-same5', remoteBlobSha: 'b5' },
    ],
  });

  assert.deepEqual(plan.toPush.map((i) => i.path), ['a/changed-local.play.md', 'a/only-local.play.md']);
  assert.deepEqual(plan.toPull.map((i) => i.path), ['a/changed-remote.play.md', 'a/only-remote.play.md']);
  assert.deepEqual(plan.conflicts.map((i) => i.path), ['a/conflict.play.md']);
  assert.equal(plan.unchangedCount, 1);
});

test('GitHub-Client: AES-256-GCM Token-Verschlüsselung, Public-Browse & atomarer 1-Commit-Push (Issue #16)', async () => {
  const token = 'github_pat_11ABCDEF1234567890_secretToken';
  const enc = encryptGitHubToken(token);
  assert.ok(enc.startsWith('v1:'));
  assert.notEqual(enc, token);
  assert.equal(decryptGitHubToken(enc), token);
  assert.equal(maskGitHubTokenHint(token), 'gith…oken');

  // Public Browse über catalog.json (1 Request via raw.githubusercontent.com)
  const catalogResult = await browsePublicGitHubRepo(
    { owner: 'moritztw', repo: 'sidelineos-playbook-baseplays', branch: 'main' },
    {
      bypassCache: true,
      fetchImpl: async (url) => {
        assert.match(String(url), /^https:\/\/raw\.githubusercontent\.com\/moritztw\/sidelineos-playbook-baseplays\/main\/catalog\.json$/);
        return new Response(
          JSON.stringify({
            schemaVersion: 1,
            formations: [
              { id: 'f1', name: 'Spread 2x2', format: '11-man tackle', side: 'offense', path: 'formations/11-man-tackle/offense/spread-2x2.formation.json' },
            ],
            plays: [],
          }),
          { status: 200 }
        );
      },
    }
  );
  assert.equal(catalogResult.source, 'catalog');
  assert.equal(catalogResult.entries.length, 1);

  // Atomarer 1-Commit-Push (createTree -> createCommit -> updateRef)
  const calls = [];
  const pushRes = await pushFilesAtomicallyToGitHub({
    ref: { owner: 'moritztw', repo: 'my-plays', branch: 'main', basePath: '' },
    token: 'ghp_testtoken123456',
    message: 'feat: sync 2 plays',
    files: [
      { path: '2026/offense/plays/mesh.play.md', content: '# Mesh' },
      { path: 'formations/11-man-tackle/offense/trips.formation.json', content: '{}' },
    ],
    fetchImpl: async (url, init) => {
      const u = String(url);
      calls.push(`${init?.method ?? 'GET'} ${u}`);
      if (u.endsWith('/git/ref/heads/main')) {
        return new Response(JSON.stringify({ object: { sha: 'commit-head-1' } }), { status: 200 });
      }
      if (u.endsWith('/git/commits/commit-head-1')) {
        return new Response(JSON.stringify({ tree: { sha: 'tree-base-1' } }), { status: 200 });
      }
      if (u.includes('/git/trees/tree-base-1')) {
        return new Response(JSON.stringify({ tree: [] }), { status: 200 });
      }
      if (u.endsWith('/git/trees') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        assert.equal(body.tree.length, 2);
        return new Response(
          JSON.stringify({
            sha: 'tree-new-2',
            tree: body.tree.map((t, idx) => ({ path: t.path, sha: `blob-${idx + 1}` })),
          }),
          { status: 201 }
        );
      }
      if (u.endsWith('/git/commits') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        assert.equal(body.message, 'feat: sync 2 plays');
        assert.deepEqual(body.parents, ['commit-head-1']);
        return new Response(JSON.stringify({ sha: 'commit-new-2' }), { status: 201 });
      }
      if (u.endsWith('/git/refs/heads/main') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        assert.equal(body.sha, 'commit-new-2');
        return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200 });
      }
      return new Response('Unexpected', { status: 500 });
    },
  });
  assert.equal(pushRes.commitSha, 'commit-new-2');
  assert.equal(pushRes.fileCount, 2);
  assert.equal(pushRes.updatedBlobShas['2026/offense/plays/mesh.play.md'], 'blob-1');
  assert.equal(calls.filter((c) => c.startsWith('POST ') && c.endsWith('/git/commits')).length, 1);
});

test('Paket 2: Modulare Text-Blöcke, sidelineos-play/v2 Roundtrip, v1-Kompatibilität, Spiegelung & Export', () => {
  // v1-Fallback liefert standardmäßig Football-Details + Assignments sowie migrierte Legacy-Notizen
  const fallback = resolveVisibleBlocks(undefined, 'de');
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].kind, 'football_meta');
  assert.equal(fallback[1].kind, 'assignments');

  const fallbackWithNotes = resolveVisibleBlocks(undefined, 'de', {
    legacyNotes: 'Read: Safety -> Flat',
  });
  assert.equal(fallbackWithNotes.length, 3);
  assert.equal(fallbackWithNotes[2].kind, 'richtext');
  assert.equal(fallbackWithNotes[2].content, 'Read: Safety -> Flat');

  // Sanitization bereinigt Steuerzeichen, doppelte IDs, ungültige Typen und begrenzt Blockanzahl
  const oversized = Array.from({ length: MAX_BOARD_BLOCKS + 5 }, (_, idx) => ({
    id: idx === 1 ? 'dup' : idx === 0 ? 'dup' : `blk_${idx}`,
    kind: 'richtext',
    title: `Block\u0000 ${idx}`,
    content: `Text\u0007 Zeile 1\r\nZeile 2`,
  }));
  const sanitizedOversized = sanitizeBlocks([{ kind: 'unknown' }, ...oversized]);
  assert.equal(sanitizedOversized.length, MAX_BOARD_BLOCKS);
  assert.equal(sanitizedOversized[0].title, 'Block 0');
  assert.equal(sanitizedOversized[0].content, 'Text Zeile 1\nZeile 2');
  assert.notEqual(sanitizedOversized[0].id, sanitizedOversized[1].id);

  // Alle 5 Blocktypen aufbauen
  const blocks = [
    createDefaultBlock('assignments', 'de'),
    {
      id: 'blk_notes',
      kind: 'richtext',
      title: 'Progression Links',
      content: 'Erst X links lesen, dann Checkdown rechts.',
    },
    {
      id: 'blk_tbl',
      kind: 'table',
      title: 'Read-Tabelle',
      columns: ['Coverage', 'Option Links'],
      rows: [['Cover 2', 'Corner links attackieren']],
    },
    {
      id: 'blk_chk',
      kind: 'checklist',
      title: 'Aufbau',
      items: [
        { id: 'c1', text: '4 Hütchen links aufstellen', done: true },
        { id: 'c2', text: '2 Bälle bereitlegen', done: false },
      ],
    },
    {
      id: 'blk_meta',
      kind: 'meta',
      title: 'Steckbrief',
      entries: [
        { key: 'Dauer', value: '12 Min.' },
        { key: 'Richtung', value: 'Links' },
      ],
    },
  ];

  // Spiegelung spiegelt Links/Rechts in allen Textmodulen konsistent
  const mirrored = mirrorBlocks(blocks);
  assert.equal(mirrored[1].title, 'Progression Rechts');
  assert.equal(mirrored[1].content, 'Erst X rechts lesen, dann Checkdown links.');
  assert.equal(mirrored[2].columns[1], 'Option Rechts');
  assert.equal(mirrored[2].rows[0][1], 'Corner rechts attackieren');
  assert.equal(mirrored[3].items[0].text, '4 Hütchen rechts aufstellen');
  assert.equal(mirrored[4].entries[1].value, 'Rechts');

  // Markdown-Rendering & Plain-Text-Export
  const mdLines = renderBlocksToMarkdown(blocks);
  assert.ok(mdLines.some((l) => l.includes('### Read-Tabelle')));
  assert.ok(mdLines.some((l) => l.includes('- [x] 4 Hütchen links aufstellen')));
  const plain = formatBlocksPlainText(blocks);
  assert.match(plain, /Progression Links/);
  assert.match(plain, /Coverage: Cover 2 \| Option Links: Corner links attackieren/);
  assert.match(plain, /\[x\] 4 Hütchen links aufstellen/);
  assert.match(plain, /Dauer: 12 Min\./);

  // sidelineos-play/v2 Roundtrip mit blocks + surfaceId
  const { diagram, assignments } = buildInitialDiagram({
    format: '5v5 flag',
    primarySide: 'offense',
    primaryPlayers: FORMATS['5v5 flag'].offense['Spread 2x1'],
    ballHash: 'middle',
  });
  const mdV2 = serializePlayMarkdown({
    id: 'pl_v2_test',
    name: 'Drill Mesh',
    season: '2026',
    side: 'offense',
    formationName: 'Spread 2x1',
    ballHash: 'middle',
    tags: ['drill'],
    diagram,
    notes: '',
    assignments,
    blocks,
    surfaceId: 'football:5v5-flag',
  });
  assert.match(mdV2, /schema: sidelineos-play\/v2/);
  assert.match(mdV2, /surface: "football:5v5-flag"/);
  assert.match(mdV2, /```play-blocks/);

  const parsedV2 = parsePlayMarkdown(mdV2, '5v5 flag');
  assert.equal(parsedV2.schemaVersion, 2);
  assert.equal(parsedV2.surfaceId, 'football:5v5-flag');
  assert.equal(parsedV2.blocks?.length, 5);
  assert.equal(parsedV2.blocks?.[2].kind, 'table');
  assert.equal(parsedV2.blocks?.[3].kind, 'checklist');
  assert.equal(parsedV2.blocks?.[3].items[0].done, true);

  // Export-Mapper füllt textModules & nutzt Fallback für coachingPoints bei leeren notes
  const rec = buildPlayExportRecord({
    play: {
      id: 'pl_v2_test',
      playbookId: 'pb1',
      name: 'Drill Mesh',
      side: 'offense',
      formationName: 'Spread 2x1',
      ballHash: 'middle',
      tags: ['drill'],
      diagram,
      notes: '',
      assignments,
      blocks,
      surfaceId: 'football:5v5-flag',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    playbook: null,
    teamName: 'Test Team',
    season: '2026',
    locale: 'de',
  });
  assert.match(rec.textModules, /Progression Links/);
  assert.equal(rec.coachingPoints, rec.textModules);

  // Playbook-Bundle Roundtrip erhält blocks & surfaceId
  const now = '2026-01-01T00:00:00.000Z';
  const bundle = createPlaybookBundle({
    playbook: {
      id: 'pb1',
      season: '2026',
      name: 'Drillbook',
      format: '5v5 flag',
      unit: 'OFFENSE',
      description: '',
      createdAt: now,
      updatedAt: now,
    },
    plays: [
      {
        id: 'pl_v2_test',
        playbookId: 'pb1',
        season: '2026',
        name: 'Drill Mesh',
        side: 'offense',
        formationName: 'Spread 2x1',
        ballHash: 'middle',
        tags: ['drill'],
        diagram,
        notes: '',
        assignments,
        blocks,
        surfaceId: 'football:5v5-flag',
        createdAt: now,
        updatedAt: now,
      },
    ],
    customFormations: [],
  });
  const parsedBundle = parsePlaybookBundle(JSON.stringify(bundle));
  assert.equal(parsedBundle.bundle.plays[0].blocks?.length, 5);
  assert.equal(parsedBundle.bundle.plays[0].surfaceId, 'football:5v5-flag');
});

test('Paket 3: Allgemeine Grafik-Annotationen (Pfeil, Linie, T-Linie, Text, Nr., Formen), Spiegelung, v2-Roundtrip & football_meta', () => {
  // nextBadgeNumber vergibt laufende Nummern ab 1
  assert.equal(nextBadgeNumber([]), 1);
  assert.equal(
    nextBadgeNumber([
      { id: 'b1', kind: 'badge', x: 0, y: 0, number: 1 },
      { id: 'b2', kind: 'badge', x: 2, y: 0, number: 3 },
    ]),
    4
  );

  // Wellenpfad erzeugt gültigen SVG-Pfad mit kubischen/quadratischen Segmenten
  const wavy = buildWavySvgPath([
    [0, 0],
    [100, 0],
  ]);
  assert.ok(wavy.startsWith('M 0.0 0.0'));
  assert.ok(wavy.includes(' Q '));

  // Sanitization: alle 8 Typen, Stroke-Styles, Farb-Validierung, Clamping & Mengenlimit
  const rawAnnotations = [
    {
      id: 'ann_arrow',
      kind: 'arrow',
      strokeStyle: 'wavy',
      color: '#38bdf8',
      strokeWidth: 3.5,
      points: [
        [-10, 2],
        [-5, -8],
      ],
    },
    {
      id: 'ann_line',
      kind: 'line',
      strokeStyle: 'dashed',
      color: 'javascript:alert(1)', // ungültige Farbe -> fällt auf Default zurück
      points: [
        [0, 0],
        [8, -6],
      ],
    },
    {
      id: 'ann_tbar',
      kind: 'tbar',
      strokeStyle: 'solid',
      points: [
        [4, 1],
        [4, -4],
      ],
    },
    {
      id: 'ann_text',
      kind: 'text',
      x: -6,
      y: -5,
      text: 'Read\u0000 Links',
      fontSize: 99, // wird auf 28 geclampt
    },
    {
      id: 'ann_badge',
      kind: 'badge',
      x: 5,
      y: -3,
      number: 2,
    },
    {
      id: 'ann_rect',
      kind: 'rect',
      x: -8,
      y: -6,
      width: 10,
      height: 5,
      strokeStyle: 'dashed',
      filled: true,
    },
    {
      id: 'ann_tri',
      kind: 'triangle',
      x: 7,
      y: -7,
      width: 6,
      height: 6,
      strokeStyle: 'wavy',
    },
    {
      id: 'ann_ell',
      kind: 'ellipse',
      x: 0,
      y: -10,
      width: 12,
      height: 4,
      strokeStyle: 'solid',
      filled: true,
    },
    { id: 'invalid_kind', kind: 'script_tag', x: 0, y: 0 },
  ];

  const sanitized = sanitizeAnnotations(rawAnnotations);
  assert.equal(sanitized.length, 8);
  assert.equal(sanitized[0].kind, 'arrow');
  assert.equal(sanitized[0].strokeStyle, 'wavy');
  assert.equal(sanitized[1].color, undefined); // Ungültige Farbe wird verworfen (Renderer nutzt Default)
  assert.equal(sanitized[3].text, 'Read Links');
  assert.equal(sanitized[3].fontSize, 28);
  assert.equal(sanitized[5].filled, true);
  assert.equal(sanitized[6].strokeStyle, 'wavy');

  // Mengenlimit (MAX_DIAGRAM_ANNOTATIONS = 60) + Duplikat-ID-Schutz
  const tooMany = Array.from({ length: MAX_DIAGRAM_ANNOTATIONS + 10 }, (_, idx) => ({
    id: idx < 2 ? 'dup_id' : `b_${idx}`,
    kind: 'badge',
    x: 0,
    y: 0,
    number: idx + 1,
  }));
  const capped = sanitizeAnnotations(tooMany);
  assert.equal(capped.length, MAX_DIAGRAM_ANNOTATIONS);
  assert.notEqual(capped[0].id, capped[1].id);

  // mirrorDiagram spiegelt alle Annotationen entlang X und tauscht Links/Rechts in Text-Labels
  const { diagram, assignments } = buildInitialDiagram({
    format: '5v5 flag',
    primarySide: 'offense',
    primaryPlayers: FORMATS['5v5 flag'].offense['Spread 2x1'],
    ballHash: 'middle',
  });
  const withAnnotations = { ...diagram, annotations: sanitized };
  const mirrored = mirrorDiagram(withAnnotations);
  assert.equal(mirrored.annotations?.length, 8);
  assert.equal(mirrored.annotations?.[0].points[0][0], 10);
  assert.equal(mirrored.annotations?.[3].x, 6);
  assert.equal(mirrored.annotations?.[3].text, 'Read Rechts');
  assert.equal(mirrored.annotations?.[4].x, -5);
  assert.equal(mirrored.annotations?.[5].x, 8);

  // football_meta-Block wird validiert, im Markdown/Plaintext nicht gedoppelt und im v2-Format erhalten
  const blocksWithMeta = sanitizeBlocks([
    createDefaultBlock('football_meta', 'de'),
    createDefaultBlock('assignments', 'de'),
    { id: 'blk_note', kind: 'richtext', title: 'Freitext', content: 'Timing beachten' },
  ]);
  assert.equal(blocksWithMeta.length, 3);
  assert.equal(blocksWithMeta[0].kind, 'football_meta');
  assert.ok(!formatBlocksPlainText(blocksWithMeta).includes('Football-Details'));

  // serializePlayMarkdown wechselt wegen annotations automatisch auf sidelineos-play/v2
  const mdAnnOnly = serializePlayMarkdown({
    id: 'pl_ann_only',
    name: 'Box Drill',
    season: '2026',
    side: 'offense',
    formationName: 'Spread 2x1',
    ballHash: 'middle',
    tags: [],
    diagram: withAnnotations,
    notes: '',
    assignments,
  });
  assert.match(mdAnnOnly, /schema: sidelineos-play\/v2/);
  const parsedAnn = parsePlayMarkdown(mdAnnOnly, '5v5 flag');
  assert.equal(parsedAnn.schemaVersion, 2);
  assert.equal(parsedAnn.diagram.annotations?.length, 8);
  assert.equal(parsedAnn.diagram.annotations?.[0].strokeStyle, 'wavy');
  assert.equal(parsedAnn.diagram.annotations?.[4].number, 2);

  // Playbook-Bundle erhält diagram.annotations & football_meta verlustfrei
  const now = '2026-01-01T00:00:00.000Z';
  const bundle = createPlaybookBundle({
    playbook: {
      id: 'pb_ann',
      season: '2026',
      name: 'Grafik-Test',
      format: '5v5 flag',
      unit: 'OFFENSE',
      description: '',
      createdAt: now,
      updatedAt: now,
    },
    plays: [
      {
        id: 'pl_ann_only',
        playbookId: 'pb_ann',
        season: '2026',
        name: 'Box Drill',
        side: 'offense',
        formationName: 'Spread 2x1',
        ballHash: 'middle',
        tags: [],
        diagram: withAnnotations,
        notes: '',
        assignments,
        blocks: blocksWithMeta,
        createdAt: now,
        updatedAt: now,
      },
    ],
    customFormations: [],
  });
  const parsedBundle = parsePlaybookBundle(JSON.stringify(bundle));
  assert.equal(parsedBundle.bundle.plays[0].diagram.annotations?.length, 8);
  assert.equal(parsedBundle.bundle.plays[0].blocks?.[0].kind, 'football_meta');
});

test('Paket 3.5: Einheitliches Import-/Export-Menü hat überall denselben Aufbau und graut nicht verfügbare Optionen aus', () => {
  const flatten = (ctx) => {
    const sections = buildTransferMenuSections(ctx);
    assert.deepEqual(
      sections.map((s) => s.id),
      ['export', 'import', 'share', 'github']
    );
    return Object.fromEntries(sections.flatMap((s) => s.items).map((i) => [i.id, i]));
  };

  // 1. Playbook-Übersicht im Team-Space mit gewähltem Buch & Schreibrechten
  const spaceOverview = flatten({
    screen: 'playbooks',
    hasPlaybook: true,
    hasPlay: false,
    readOnly: false,
    workspaceType: 'space',
    canClone: true,
  });
  assert.equal(spaceOverview.export_play.enabled, false);
  assert.equal(spaceOverview.export_play.disabledReasonKey, 'transferReasonEditorOnly');
  assert.equal(spaceOverview.export_book.enabled, true);
  assert.equal(spaceOverview.import_book_json.enabled, true);
  assert.equal(spaceOverview.import_play_md.enabled, true);
  assert.equal(spaceOverview.clone_book.enabled, true);
  assert.equal(spaceOverview.share_visibility.enabled, false);
  assert.equal(spaceOverview.share_visibility.disabledReasonKey, 'transferReasonPersonalOnly');
  assert.equal(spaceOverview.github_public.enabled, true);
  assert.equal(spaceOverview.github_sync.enabled, true);

  // 2. Play-Editor im persönlichen Workspace: alle 8 Aktionen aktiv
  const userEditor = flatten({
    screen: 'editor',
    hasPlaybook: true,
    hasPlay: true,
    readOnly: false,
    workspaceType: 'user',
    canClone: true,
  });
  for (const item of Object.values(userEditor)) {
    assert.equal(item.enabled, true, `${item.id} sollte im persönlichen Editor aktiv sein`);
  }

  // 3. Formationen-Ansicht im Schreibschutz (Read-Only) ohne Buch: alles außer nichts aktiv, aber alle 8 Einträge sichtbar
  const readOnlyFormations = flatten({
    screen: 'formations',
    hasPlaybook: false,
    hasPlay: false,
    readOnly: true,
    workspaceType: 'space',
    canClone: false,
  });
  assert.equal(Object.keys(readOnlyFormations).length, 8);
  assert.equal(readOnlyFormations.export_book.enabled, false);
  assert.equal(readOnlyFormations.import_book_json.disabledReasonKey, 'transferReasonReadOnly');
  assert.equal(readOnlyFormations.github_public.enabled, false);
  assert.equal(readOnlyFormations.github_sync.enabled, false);
});

test('Paket 3.6: Gelenk-Abzweigungen (Anchor), Synchronisierung, Kaskaden-Löschen, exaktes Punkt-Einfügen & Spiegelung', () => {
  // 1. Anchor-Validierung in sanitizeAnnotations
  const sanitized = sanitizeAnnotations([
    {
      id: 'parent_line',
      kind: 'arrow',
      points: [
        [0, 0],
        [0, -10],
        [6, -15],
      ],
    },
    {
      id: 'branch_valid',
      kind: 'arrow',
      anchor: { kind: 'annotation', targetId: 'parent_line', pointIndex: 1 },
      points: [
        [0, -10],
        [-5, -14],
      ],
    },
    {
      id: 'branch_self',
      kind: 'line',
      anchor: { kind: 'annotation', targetId: 'branch_self', pointIndex: 0 },
      points: [
        [1, 1],
        [3, 3],
      ],
    },
    {
      id: 'branch_bad_idx',
      kind: 'tbar',
      anchor: { kind: 'playerRoute', targetId: 'p1', pointIndex: 99 },
      points: [
        [2, 2],
        [4, 4],
      ],
    },
  ]);
  assert.equal(sanitized.length, 4);
  assert.deepEqual(sanitized[1].anchor, {
    kind: 'annotation',
    targetId: 'parent_line',
    pointIndex: 1,
  });
  assert.equal(sanitized[2].anchor, undefined); // Selbstreferenz abgelehnt
  assert.equal(sanitized[3].anchor, undefined); // Index > 31 abgelehnt

  // 2. Exaktes Einfügen eines Zwischengelenks auf dem nächstgelegenen Segment
  const inserted = insertPointOnPolyline(
    [
      [0, 0],
      [0, -10],
      [10, -10],
    ],
    [0, -4]
  );
  assert.equal(inserted.insertedIndex, 1);
  assert.deepEqual(inserted.points, [
    [0, 0],
    [0, -4],
    [0, -10],
    [10, -10],
  ]);

  // Anchor-Indizes verschieben sich bei Einfügen/Entfernen eines Gelenks sauber mit
  const shiftedOnInsert = adjustAnchorsForPointInsert(
    [
      {
        id: 'b1',
        kind: 'arrow',
        anchor: { kind: 'annotation', targetId: 'parent_line', pointIndex: 1 },
        points: [
          [0, -10],
          [-4, -12],
        ],
      },
    ],
    'annotation',
    'parent_line',
    1
  );
  assert.equal(shiftedOnInsert[0].anchor?.pointIndex, 2);

  // Entfernen eines verankerten Gelenks löscht die dort hängende Abzweigung per Kaskade
  const afterJointRemove = adjustAnchorsForPointRemove(
    [
      {
        id: 'b1',
        kind: 'arrow',
        anchor: { kind: 'annotation', targetId: 'parent_line', pointIndex: 2 },
        points: [
          [0, -10],
          [-4, -12],
        ],
      },
      {
        id: 'b1_child',
        kind: 'line',
        anchor: { kind: 'annotation', targetId: 'b1', pointIndex: 1 },
        points: [
          [-4, -12],
          [-8, -14],
        ],
      },
      {
        id: 'b2_later',
        kind: 'arrow',
        anchor: { kind: 'annotation', targetId: 'parent_line', pointIndex: 3 },
        points: [
          [10, -10],
          [12, -15],
        ],
      },
    ],
    'annotation',
    'parent_line',
    2
  );
  assert.deepEqual(
    afterJointRemove.map((a) => [a.id, a.anchor?.pointIndex]),
    [['b2_later', 2]]
  );

  // 3. Synchronisierung über 2 Ebenen (Spieler-Route -> Abzweigung -> Enkel-Abzweigung)
  const { diagram } = buildInitialDiagram({
    format: '5v5 flag',
    primarySide: 'offense',
    primaryPlayers: FORMATS['5v5 flag'].offense['Spread 2x1'],
    ballHash: 'middle',
  });
  const wr = diagram.players.find((p) => p.label === 'X') ?? diagram.players[0];
  wr.x = -8;
  wr.y = 1;
  wr.route = {
    kind: 'pass',
    name: 'Out',
    points: [
      [0, 0],
      [0, -10],
      [-5, -10],
    ],
  };

  const diagramWithBranches = {
    ...diagram,
    annotations: [
      {
        id: 'branch_from_wr',
        kind: 'arrow',
        anchor: { kind: 'playerRoute', targetId: wr.id, pointIndex: 1 },
        points: [
          [0, 0], // veraltet -> muss auf (-8, -9) synchronisiert werden
          [-4, -14],
        ],
      },
      {
        id: 'grandchild_branch',
        kind: 'tbar',
        anchor: { kind: 'annotation', targetId: 'branch_from_wr', pointIndex: 0 },
        points: [
          [99, 99], // veraltet -> muss ebenfalls auf (-8, -9) synchronisiert werden
          [-10, -13],
        ],
      },
      {
        id: 'unrelated_badge',
        kind: 'badge',
        x: 5,
        y: -5,
        number: 1,
      },
    ],
  };

  const resolved = resolveAnchorPoint(diagramWithBranches, {
    kind: 'playerRoute',
    targetId: wr.id,
    pointIndex: 1,
  });
  assert.deepEqual(resolved, [-8, -9]);

  const synced = syncAnchoredAnnotations(diagramWithBranches);
  assert.deepEqual(synced.annotations?.[0].points[0], [-8, -9]);
  assert.deepEqual(synced.annotations?.[1].points[0], [-8, -9]);

  // 4. Kaskaden-Löschen: Entfernen von branch_from_wr löscht auch grandchild_branch, erhält unrelated_badge
  const afterCascade = cascadeDeleteAnnotations(synced.annotations, ['branch_from_wr']);
  assert.deepEqual(
    afterCascade.map((a) => a.id),
    ['unrelated_badge']
  );

  // Kaskaden-Löschen beim Entfernen der Spieler-Route
  const afterRouteClear = cascadeDeletePlayerRouteBranches(synced.annotations, wr.id);
  assert.deepEqual(
    afterRouteClear.map((a) => a.id),
    ['unrelated_badge']
  );

  // 5. Spiegelung erhält anchor und spiegelt Koordinaten konsistent
  const mirrored = mirrorDiagram(synced);
  assert.deepEqual(mirrored.annotations?.[0].anchor, {
    kind: 'playerRoute',
    targetId: wr.id,
    pointIndex: 1,
  });
  assert.deepEqual(mirrored.annotations?.[0].points[0], [8, -9]);
});

test('Paket 4: Multi-Sport-Registry (Football, Drillbook, Fußball), 6 Equipment-Typen, Spiegelung & v2-/Bundle-Roundtrip', () => {
  // 1. Exakt die 6 Drillbook-Werkzeuge
  assert.deepEqual(
    DRILL_EQUIPMENT_ITEMS.map((i) => i.kind),
    ['cone', 'ball', 'dummy', 'goal', 'fieldgoal', 'bags']
  );

  // 2. Surface- & Pack-Auflösung
  assert.equal(Object.keys(SURFACES).length, 6);
  assert.equal(defaultSurfaceForBook('universal', 'drillbook', '11-man tackle'), 'drill-grid');
  assert.equal(defaultSurfaceForBook('soccer', 'tactics', '11-man tackle'), 'soccer-full');
  assert.equal(defaultSurfaceForBook('football', 'playbook', '5v5 flag'), 'football-flag');
  assert.equal(resolveSurface('soccer-half', '11-man tackle').renderer, 'soccer_half');
  assert.equal(resolveSurface('drill-grid', '11-man tackle').renderer, 'drill_grid');
  assert.equal(resolveDefaultSportPack('drill-grid', 'drillbook'), 'drillbook');
  assert.equal(resolveDefaultSportPack('soccer-full', 'tactics'), 'soccer');
  assert.equal(resolveDefaultSportPack('football-11', 'playbook'), 'football');

  // 3. Fußball-Basisformationen & Initial-Diagramm
  assert.equal(SOCCER_FORMATIONS['4-3-3 (11v11)'].players.length, 11);
  assert.equal(SOCCER_FORMATIONS['2-3-1 (7v7)'].players.length, 7);
  const soccerInit = buildNonFootballDiagram({
    surfaceId: 'soccer-full',
    formationName: '4-3-3 (11v11)',
  });
  assert.equal(soccerInit.diagram.surfaceId, 'soccer-full');
  assert.equal(soccerInit.diagram.players.length, 11);
  assert.equal(soccerInit.assignments.length, 11);

  const drillInit = buildNonFootballDiagram({ surfaceId: 'drill-grid' });
  assert.equal(drillInit.diagram.surfaceId, 'drill-grid');
  assert.ok((drillInit.diagram.annotations?.length ?? 0) >= 3);
  assert.ok(drillInit.diagram.annotations?.every((a) => isEquipmentAnnotation(a)));

  const drillBlocks = buildDefaultBlocksForBook('drillbook', 'universal', 'de');
  assert.ok(drillBlocks.some((b) => b.kind === 'checklist'));
  assert.ok(drillBlocks.some((b) => b.kind === 'meta'));
  const soccerBlocks = buildDefaultBlocksForBook('tactics', 'soccer', 'de');
  assert.ok(soccerBlocks.some((b) => b.kind === 'assignments'));
  assert.ok(!soccerBlocks.some((b) => b.kind === 'football_meta'));

  // 4. EquipmentAnnotation Sanitization & Spiegelung (inkl. 0-Spieler-Drill-Diagramm)
  const sanitizedEq = sanitizeAnnotations([
    { id: 'eq1', kind: 'equipment', equipment: 'cone', x: -6, y: 2, scale: 1.4, rotation: 45, label: 'Start Links' },
    { id: 'eq2', kind: 'equipment', equipment: 'bags', x: 4, y: -3, scale: 99, rotation: -30, color: '#ef4444' },
    { id: 'eq3', kind: 'equipment', equipment: 'fieldgoal', x: 0, y: -10 },
    { id: 'eq_bad', kind: 'equipment', equipment: 'spaceship', x: 0, y: 0 },
  ]);
  assert.equal(sanitizedEq.length, 3);
  assert.equal(sanitizedEq[1].scale, 2.4); // auf Max geclampt
  assert.equal(sanitizedEq[0].label, 'Start Links');

  const pureDrillDiagram = sanitizeDiagram(
    {
      format: '11-man tackle',
      surfaceId: 'drill-grid',
      primarySide: 'offense',
      ballHash: 'middle',
      players: [],
      annotations: sanitizedEq,
    },
    '11-man tackle'
  );
  assert.ok(pureDrillDiagram, 'Drillbook-Board mit 0 Spielern und Equipment muss valide sein');
  assert.equal(pureDrillDiagram.surfaceId, 'drill-grid');
  assert.equal(pureDrillDiagram.annotations?.length, 3);

  const mirroredDrill = mirrorDiagram(pureDrillDiagram);
  assert.equal(mirroredDrill.annotations?.[0].x, 6);
  assert.equal(mirroredDrill.annotations?.[0].rotation, -45);
  assert.equal(mirroredDrill.annotations?.[0].label, 'Start Rechts');

  // 5. .play.md v2 & Bundle-Roundtrip mit bookType/sport/defaultSurface/surfaceId/Equipment
  const md = serializePlayMarkdown({
    id: 'pl_drill_1',
    name: 'Cone Agility',
    season: '2026',
    side: 'offense',
    formationName: 'Drill',
    ballHash: 'middle',
    tags: ['agility'],
    diagram: pureDrillDiagram,
    notes: '',
    assignments: [],
    blocks: drillBlocks,
    surfaceId: 'drill-grid',
  });
  const parsedMd = parsePlayMarkdown(md, '11-man tackle');
  assert.equal(parsedMd.surfaceId, 'drill-grid');
  assert.equal(parsedMd.diagram.surfaceId, 'drill-grid');
  assert.equal(parsedMd.diagram.annotations?.length, 3);

  const now = '2026-01-01T00:00:00.000Z';
  const bundle = createPlaybookBundle({
    playbook: {
      id: 'pb_drill',
      season: '2026',
      name: 'WR Drillbook',
      bookType: 'drillbook',
      sport: 'universal',
      defaultSurface: 'drill-grid',
      format: '11-man tackle',
      unit: 'OFFENSE',
      description: '',
      createdAt: now,
      updatedAt: now,
    },
    plays: [
      {
        id: 'pl_drill_1',
        playbookId: 'pb_drill',
        season: '2026',
        name: 'Cone Agility',
        side: 'offense',
        formationName: 'Drill',
        ballHash: 'middle',
        tags: ['agility'],
        diagram: pureDrillDiagram,
        notes: '',
        assignments: [],
        blocks: drillBlocks,
        surfaceId: 'drill-grid',
        createdAt: now,
        updatedAt: now,
      },
    ],
    customFormations: [],
  });
  const parsedBundle = parsePlaybookBundle(JSON.stringify(bundle));
  assert.equal(parsedBundle.bundle.playbook.bookType, 'drillbook');
  assert.equal(parsedBundle.bundle.playbook.sport, 'universal');
  assert.equal(parsedBundle.bundle.playbook.defaultSurface, 'drill-grid');
  assert.equal(parsedBundle.bundle.plays[0].surfaceId, 'drill-grid');
  assert.equal(parsedBundle.bundle.plays[0].diagram.annotations?.length, 3);
});

test('Standard-Routen-Abzweigepunkte (Go/Drag/Jet Motion), Direkt-Break-Abzweigungen (1A/3A) & Pre-Snap-Motion-Anchor', () => {
  // 1. Erwartete Zwischen-Gelenke auf Standard-Routen
  assert.deepEqual(ROUTES.Go.points, [[0, 0], [0, 5], [0, 10], [0, 15]]);
  assert.equal(ROUTES.Drag.points.length, 4);
  const jetMotion = createDiagramRoute('Jet Motion', 15, 'offense');
  assert.equal(jetMotion.points.length, 3);

  // 2. Option 1A + 3A: Direkt-Break ab Gelenk ohne doppelten Stem + Stil der jeweiligen Aktion
  const outBranch = createBranchFromTemplate('Out', 14, -10, 'offense');
  assert.equal(outBranch.kind, 'arrow');
  assert.equal(outBranch.strokeStyle, undefined);
  assert.deepEqual(outBranch.points, [[14, -10], [19, -10]]);

  const postBranch = createBranchFromTemplate('Post', 14, -10, 'offense');
  assert.equal(postBranch.kind, 'arrow');
  assert.deepEqual(postBranch.points, [[14, -10], [9, -15]]);

  const goBranch = createBranchFromTemplate('Go', 14, -5, 'offense');
  assert.equal(goBranch.points.length, 4);
  assert.deepEqual(goBranch.points[0], [14, -5]);
  assert.deepEqual(goBranch.points[3], [14, -20]);

  const blockBranch = createBranchFromTemplate('Block', 6, -4, 'offense');
  assert.equal(blockBranch.kind, 'tbar');

  const wheelBranch = createBranchFromTemplate('Wheel', 10, -2, 'offense');
  assert.equal(wheelBranch.curved, true);

  const motionBranch = createBranchFromTemplate('Jet Motion', 14, 1, 'offense');
  assert.equal(motionBranch.strokeStyle, 'dashed');

  // 3. Pre-Snap-Motion-Anchor: Sanitization, Sync beim Verschieben & gezieltes Kaskaden-Löschen
  const baseDiagram = {
    players: [
      {
        id: 'wr1',
        label: 'WR',
        assignmentKey: 'WR',
        side: 'offense',
        x: 15,
        y: 1,
        preSnapMotion: jetMotion,
        route: createDiagramRoute('Go', 6, 'offense'),
      },
    ],
    annotations: sanitizeAnnotations([
      {
        id: 'br_motion',
        kind: 'arrow',
        curved: true,
        points: [[10.5, 1.2], [10.5, -5]],
        anchor: { kind: 'playerMotion', targetId: 'wr1', pointIndex: 1 },
      },
      {
        id: 'br_route',
        kind: 'arrow',
        points: [[6, -3.6], [11, -3.6]],
        anchor: { kind: 'playerRoute', targetId: 'wr1', pointIndex: 1 },
      },
    ]),
  };
  assert.equal(baseDiagram.annotations.length, 2);
  assert.equal(baseDiagram.annotations[0].curved, true);
  assert.deepEqual(
    resolveAnchorPoint(baseDiagram, { kind: 'playerMotion', targetId: 'wr1', pointIndex: 1 }),
    [10.5, 1.2]
  );

  const moved = syncAnchoredAnnotations({
    ...baseDiagram,
    players: [{ ...baseDiagram.players[0], x: 12, y: 2 }],
  });
  assert.deepEqual(moved.annotations[0].points[0], [7.5, 2.2]);

  // Nur Motion-Abzweigung löschen -> Route-Abzweigung bleibt erhalten
  const afterMotionClear = cascadeDeletePlayerRouteBranches(moved.annotations, 'wr1', 'playerMotion');
  assert.equal(afterMotionClear?.length, 1);
  assert.equal(afterMotionClear?.[0].id, 'br_route');

  // Alle Abzweigungen des Spielers löschen
  const afterAllClear = cascadeDeletePlayerRouteBranches(moved.annotations, 'wr1', 'all');
  assert.equal(afterAllClear, undefined);
});

test('SDK v3.0 Entity-, Preset- & Embed-System: URI-Parser, SubjectMode-Regeln, Zero-Leak-Summaries & Data-Export', () => {
  // Kanonische & föderierte Entity-URIs (SDK v3.0 Handshake)
  assert.equal(buildPlaybookEntityUri('playbook', 'pb_1'), 'sideline://playbook/playbook/pb_1');
  assert.equal(buildPlaybookEntityUri('play', 'pl_9'), 'sideline://playbook/play/pl_9');
  assert.equal(
    buildPlaybookEntityUri('preset', PRESET_LAST_VIEWED_PLAY),
    'sideline://playbook/preset/last-viewed-play'
  );

  assert.deepEqual(parsePlaybookEntityUri('sideline://playbook/playbook/pb_1'), {
    pluginId: 'playbook',
    entityType: 'playbook',
    id: 'pb_1',
  });
  assert.deepEqual(parsePlaybookEntityUri('sideline://@camp.example.org/playbook/play/pl_9'), {
    originInstance: 'camp.example.org',
    pluginId: 'playbook',
    entityType: 'play',
    id: 'pl_9',
  });
  assert.equal(parsePlaybookEntityUri('javascript:alert(1)'), null);
  assert.equal(parsePlaybookEntityUri('sideline://playbook/../secret'), null);
  assert.equal(parsePlaybookEntityUri('sideline://playbook/play/a b'), null);
  assert.equal(parsePlaybookEntityUri('sideline://calendar/event/evt_1'), null);

  // Deep-Link-Parsing
  assert.deepEqual(parsePlaybookDeepLink('sideline://playbook/playbook/pb_1'), {
    playbookId: 'pb_1',
  });
  assert.deepEqual(parsePlaybookDeepLink('sideline://playbook/play/pl_9'), { playId: 'pl_9' });
  assert.deepEqual(parsePlaybookDeepLink('editor?playId=pl_9&bookId=pb_1'), {
    playbookId: 'pb_1',
    playId: 'pl_9',
  });
  assert.deepEqual(parsePlaybookDeepLink('?playId=pl_123'), {
    playId: 'pl_123',
  });

  // Datenschutzregel Preset-Bezugskontext
  assert.equal(resolveEffectivePresetSubjectMode(PRESET_LAST_VIEWED_PLAY, 'space'), 'viewer');
  assert.equal(resolveEffectivePresetSubjectMode(PRESET_LAST_VIEWED_PLAY, 'member'), 'viewer');
  assert.equal(resolveEffectivePresetSubjectMode(PRESET_LATEST_PLAY, 'member'), 'member');
  assert.equal(resolveEffectivePresetSubjectMode(PRESET_LATEST_PLAY, 'invalid'), 'space');

  // Mobile-Readiness (`summaryFields`), Zero-Leak `FORBIDDEN` & Data-Export
  const samplePb = {
    id: 'pb_1',
    teamId: 'sp_1',
    scopeType: 'space',
    scopeId: 'sp_1',
    season: '2026',
    name: 'Offense 2026',
    bookType: 'playbook',
    sport: 'football',
    defaultSurface: 'football-11',
    format: '11-man tackle',
    unit: 'OFFENSE',
    description: 'Core Install',
    visibility: 'private',
    playCount: 1,
    createdBy: 'u1',
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-02T10:00:00.000Z',
  };
  const samplePlay = {
    id: 'pl_1',
    playbookId: 'pb_1',
    teamId: 'sp_1',
    scopeType: 'space',
    scopeId: 'sp_1',
    season: '2026',
    name: 'Mesh Rail Right',
    side: 'offense',
    formationName: 'Spread 2x2',
    playType: 'Pass',
    ballHash: 'middle',
    tags: ['3rd-down', 'redzone'],
    diagram: { format: '11-man tackle', primarySide: 'offense', ballHash: 'middle', players: [] },
    notes: 'Read Y to RB',
    assignments: [],
    createdBy: 'u1',
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-02T10:00:00.000Z',
  };

  const playSummary = buildPlaySummary(samplePlay, samplePb, { spaceName: '1. Herren' });
  assert.equal(playSummary.accessible, true);
  assert.equal(playSummary.uri, 'sideline://playbook/play/pl_1');
  assert.ok(playSummary.summaryFields.length >= 3 && playSummary.summaryFields.length <= 6);

  const pbSummary = buildPlaybookSummary(samplePb, { playCount: 1, spaceName: '1. Herren' });
  assert.equal(pbSummary.accessible, true);
  assert.equal(pbSummary.uri, 'sideline://playbook/playbook/pb_1');

  const forbidden = buildUnavailableSummary(
    { uri: 'sideline://playbook/play/pl_1', entityType: 'play', id: 'pl_1' },
    'FORBIDDEN'
  );
  assert.equal(forbidden.accessible, false);
  assert.equal(forbidden.title, 'Geschützter Inhalt');
  assert.equal(forbidden.unavailableReason, 'FORBIDDEN');
  assert.equal(forbidden.subtitle, undefined);

  const emptyPreset = buildEmptyPresetSummary(
    PRESET_LAST_VIEWED_PLAY,
    'sideline://playbook/preset/last-viewed-play',
    'viewer'
  );
  assert.equal(emptyPreset.accessible, true);
  assert.equal(emptyPreset.subjectMode, 'viewer');

  const playExport = exportPlayDiagramData(samplePlay, samplePb);
  assert.equal(playExport.schema, PLAY_DIAGRAM_SCHEMA);
  assert.equal(playExport.name, 'Mesh Rail Right');

  const pbExport = exportPlaybookSummaryData(samplePb, [samplePlay]);
  assert.equal(pbExport.schema, PLAYBOOK_SUMMARY_SCHEMA);
  assert.equal(pbExport.playCount, 1);
});

test('Schwarz (#000000) in Farbpalette & spielerverankerte Pfade (anchor.kind === "player") mit Sync, Spiegelung & Kaskadenlöschung', () => {
  assert.ok(
    ANNOTATION_COLOR_PALETTE.some((c) => c.value === '#000000' && c.labelDe === 'Schwarz'),
    'ANNOTATION_COLOR_PALETTE muss Schwarz (#000000) enthalten'
  );

  const sanitized = sanitizeAnnotations([
    {
      id: 'p_arrow',
      kind: 'arrow',
      color: '#000000',
      strokeStyle: 'dashed',
      points: [
        [10, 1],
        [14, -6],
      ],
      anchor: { kind: 'player', targetId: 'wr1', pointIndex: 0 },
    },
  ]);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].color, '#000000');
  assert.deepEqual(sanitized[0].anchor, { kind: 'player', targetId: 'wr1', pointIndex: 0 });

  const baseDiagram = {
    format: '5v5 flag',
    primarySide: 'offense',
    ballHash: 'middle',
    players: [
      {
        id: 'wr1',
        label: 'X',
        assignmentKey: 'X',
        side: 'offense',
        x: 10,
        y: 1,
      },
    ],
    annotations: sanitized,
  };

  assert.deepEqual(resolveAnchorPoint(baseDiagram, { kind: 'player', targetId: 'wr1', pointIndex: 0 }), [
    10,
    1,
  ]);

  // Verschiebt sich der Spieler, zieht syncAnchoredAnnotations den Startpunkt des Pfades automatisch mit
  const moved = syncAnchoredAnnotations({
    ...baseDiagram,
    players: [{ ...baseDiagram.players[0], x: 12, y: 2.5 }],
  });
  assert.deepEqual(moved.annotations[0].points[0], [12, 2.5]);
  assert.deepEqual(moved.annotations[0].points[1], [14, -6]);

  // Spiegelung spiegelt Spieler-X und Pfad-X konsistent
  const mirrored = mirrorDiagram(moved);
  assert.equal(mirrored.players[0].x, -12);
  assert.deepEqual(mirrored.annotations?.[0].points[0], [-12, 2.5]);
  assert.deepEqual(mirrored.annotations?.[0].points[1], [-14, -6]);

  // Nur Route-Abzweigungen löschen -> direkter Spieler-Pfad bleibt; 'all' entfernt ihn mit
  const keepPlayerAnchor = cascadeDeletePlayerRouteBranches(moved.annotations, 'wr1', 'playerRoute');
  assert.equal(keepPlayerAnchor?.length, 1);
  const removedAll = cascadeDeletePlayerRouteBranches(moved.annotations, 'wr1', 'all');
  assert.equal(removedAll, undefined);

  // Start-Trimming am Spielerkreis-Rand (Option A / Geltungsbereich 2)
  const trimmedHorizontal = trimScreenPathStart(
    [
      [100, 100],
      [200, 100],
    ],
    16.5
  );
  assert.equal(trimmedHorizontal.length, 2);
  assert.ok(Math.abs(trimmedHorizontal[0][0] - 116.5) < 1e-6);
  assert.ok(Math.abs(trimmedHorizontal[0][1] - 100) < 1e-6);
  assert.deepEqual(trimmedHorizontal[1], [200, 100]);

  // Multi-Segment, bei dem Zwischenpunkt noch innerhalb des Spielerkreises liegt
  const trimmedMulti = trimScreenPathStart(
    [
      [0, 0],
      [0, 10],
      [0, 40],
    ],
    15
  );
  assert.equal(trimmedMulti.length, 2);
  assert.ok(Math.abs(trimmedMulti[0][0] - 0) < 1e-6);
  assert.ok(Math.abs(trimmedMulti[0][1] - 15) < 1e-6);
  assert.deepEqual(trimmedMulti[1], [0, 40]);

  // Pfad vollständig innerhalb des Radius -> wird nicht über den Spieler gezeichnet
  assert.deepEqual(
    trimScreenPathStart(
      [
        [50, 50],
        [55, 55],
      ],
      16.5
    ),
    []
  );

  // Radius <= 0 lässt Punkte unverändert
  assert.deepEqual(
    trimScreenPathStart(
      [
        [10, 20],
        [30, 40],
      ],
      0
    ),
    [
      [10, 20],
      [30, 40],
    ]
  );
});

test('Formationseditor: Freie Positionsnamen (Großbuchstaben bis 4 Zeichen) & abgestufte SVG-Schriftgröße', () => {
  assert.equal(MAX_FORMATION_PLAYER_LABEL_LENGTH, 4);

  // Laufende Eingabe: Kleinbuchstaben -> Großbuchstaben, Leer-/Steuerzeichen entfernen, max. 4 Zeichen
  assert.equal(normalizePlayerLabelInput('slot'), 'SLOT');
  assert.equal(normalizePlayerLabelInput(' mike '), 'MIKE');
  assert.equal(normalizePlayerLabelInput('nickel'), 'NICK');
  assert.equal(normalizePlayerLabelInput('w r 1'), 'WR1');
  assert.equal(normalizePlayerLabelInput(''), ''); // Temporär leer während des Tippens erlaubt

  // Finalisierung (Blur/Submit): Fallback auf zuletzt gültiges Kürzel
  assert.equal(finalizePlayerLabel('slot', 'Y'), 'SLOT');
  assert.equal(finalizePlayerLabel('', 'H'), 'H');
  assert.equal(finalizePlayerLabel('   ', ''), 'P');

  // Abgestufte SVG-Schriftgröße für 1–2, 3, 4 und 5+ Zeichen
  const base = 11;
  const fs2 = computePlayerLabelFontSize('RB', base);
  const fs3 = computePlayerLabelFontSize('WR1', base);
  const fs4 = computePlayerLabelFontSize('SLOT', base);
  const fs5 = computePlayerLabelFontSize('NICKEL', base);
  assert.equal(fs2, 11);
  assert.ok(fs3 < fs2 && fs4 < fs3 && fs5 < fs4, `Erwartet absteigende Größen: ${fs2} > ${fs3} > ${fs4} > ${fs5}`);
});










