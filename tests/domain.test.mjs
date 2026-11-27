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
import { createDiagramRoute, routePoints, ROUTES } from '../src/domain/routes.ts';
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
  // Aus Defense-Perspektive ist x = -19 rechts und x = +19 links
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
  // Spieler links -> "outside" geht weiter nach links (-x), forward geht nach oben (-y)
  assert.equal(leftReceiverRoute.points[2][0], -5);
  assert.equal(leftReceiverRoute.points[2][1], -6);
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
  assert.equal(mirrored.players[0].label, 'RT'); // LT -> RT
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
  // Offense Standard: 18 yd Downfield oben, 10 yd Backfield unten
  const offVp = computeFieldViewport({ primarySide: 'offense' });
  assert.deepEqual(offVp, {
    dirX: 1,
    dirY: 1,
    topYards: -18,
    bottomYards: 10,
    viewOffsetY: 0,
  });

  // Defense Standard: 10 yd Offense oben, 18 yd Defense-Tiefe (inkl. Safeties/Deep Thirds) unten
  const defVp = computeFieldViewport({ primarySide: 'defense' });
  assert.deepEqual(defVp, {
    dirX: -1,
    dirY: -1,
    topYards: -10,
    bottomYards: 18,
    viewOffsetY: 0,
  });

  // Vertikale Spiegelung an der LOS: kippt nur dirY, erhält dirX (Links/Rechts bleibt gleich)
  const offFlipped = computeFieldViewport({ primarySide: 'offense', flipVertical: true });
  assert.equal(offFlipped.dirX, 1);
  assert.equal(offFlipped.dirY, -1);
  assert.equal(offFlipped.topYards, -10);
  assert.equal(offFlipped.bottomYards, 18);

  // Panning wird sauber auf [-12, +12] Yards begrenzt
  const panned = computeFieldViewport({ primarySide: 'defense', viewOffsetY: 99 });
  assert.equal(panned.viewOffsetY, 12);
  assert.equal(panned.topYards, 2);
  assert.equal(panned.bottomYards, 30);

  // sanitizeDiagram übernimmt flipVertical & viewOffsetY sicher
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

