import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildInitialDiagram,
  computeFieldViewport,
  FORMATS,
  hashShiftYards,
  onHash,
  playerNames,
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
  clampStrokeWidth,
  createDiagramRoute,
  DEFENSE_ACTION_KEYS,
  OFFENSE_BLOCK_ACTION_KEYS,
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
  assert.deepEqual([...DEFENSE_ACTION_KEYS], ['Blitz', 'Flat Zone', 'Deep Third', 'Hook/Curl']);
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
    ballHash: 'middle',
  });
  diagram.players[0].route = createDiagramRoute('Reach Block', diagram.players[0].x, 'offense', {
    direction: 'right',
    strokeWidth: 3.9,
  });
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

  // Git-kompatible Pfade prüfen
  const pbPath = buildPlaybookStoragePath({ id: 'pb_abcdef1234', season: '2026', name: 'Seniors Offense' });
  assert.equal(pbPath, '2026/seniors-offense__ef1234/playbook.json'.replace('ef1234', 'cdef1234'));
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
  assert.deepEqual(offVp, {
    dirX: 1,
    dirY: 1,
    topYards: -18,
    bottomYards: 10,
    viewOffsetY: 0,
  });

  const defVp = computeFieldViewport({ primarySide: 'defense' });
  assert.deepEqual(defVp, {
    dirX: -1,
    dirY: -1,
    topYards: -10,
    bottomYards: 18,
    viewOffsetY: 0,
  });

  const offFlipped = computeFieldViewport({ primarySide: 'offense', flipVertical: true });
  assert.equal(offFlipped.dirX, 1);
  assert.equal(offFlipped.dirY, -1);
  assert.equal(offFlipped.topYards, -10);
  assert.equal(offFlipped.bottomYards, 18);

  const panned = computeFieldViewport({ primarySide: 'defense', viewOffsetY: 99 });
  assert.equal(panned.viewOffsetY, 12);
  assert.equal(panned.topYards, 2);
  assert.equal(panned.bottomYards, 30);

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
