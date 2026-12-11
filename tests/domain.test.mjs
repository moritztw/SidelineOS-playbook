import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildInitialDiagram,
  clampFieldSpanYards,
  computeFieldViewport,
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
  onHash,
  playerNames,
  resolveFieldGeometry,
  resolveFieldZoneBounds,
  resolveLosYardLine,
} from '../src/domain/formations.ts';
import {
  mirrorAssignments,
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

  // Go (scale-Modus) auf 20 yd
  const longGo = createDiagramRoute('Go', -18, 'offense', { depthYards: 20 });
  assert.equal(longGo.depthYards, 20);
  assert.deepEqual(longGo.points, [[0, 0], [0, -20]]);
});

test('Issue #3 & #6: Pre-Snap Motion + Post-Snap Route Verkettung, Gegner-Dummy-Rotation und Spiegelung', () => {
  const { diagram } = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Shotgun Trips Right'],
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
    primaryPlayers: FORMATS['11-man tackle'].offense['Shotgun Trips Right'],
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
    primaryPlayers: FORMATS['11-man tackle'].offense['Shotgun Trips Right'],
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
  const expectedSt = ['Kickoff', 'Kickoff Return', 'Punt', 'Punt Return', 'Fieldgoal', 'Fieldgoal Block'];
  for (const [fmtKey, def] of Object.entries(FORMATS)) {
    for (const name of expectedSt) {
      assert.ok(def.special_teams[name], `${fmtKey} fehlt Special-Teams-Formation "${name}"`);
    }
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
    primaryPlayers: FORMATS['11-man tackle'].special_teams['Kickoff Return'],
    opposingFormation: 'Kickoff',
    opposingPlayers: FORMATS['11-man tackle'].special_teams['Kickoff'],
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



