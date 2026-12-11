import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'build-release', 'sidelineos-playbook-baseplays');

const OL = [
  ['LT', -2.6, 0.6],
  ['LG', -1.3, 0.6],
  ['C', 0, 0.6],
  ['RG', 1.3, 0.6],
  ['RT', 2.6, 0.6],
];

const IL = [
  ['T', -1.3, 0.6],
  ['C', 0, 0.6],
  ['T', 1.3, 0.6],
];

/** Vollständiger Basis-Formationsstamm (45 Formationen) für sidelineos-playbook-baseplays. */
const FULL_BASE_FORMATIONS = {
  '11-man tackle': {
    players: 11,
    offense: {
      'Shotgun Trips Right': [...OL, ['X', -20, 0.6], ['Y', 9, 1.5], ['H', 14, 1.5], ['Z', 20, 0.6], ['QB', 0, 5], ['RB', -1.5, 5]],
      'Spread 2x2': [...OL, ['X', -20, 0.6], ['H', -13, 1.5], ['Y', 13, 1.5], ['Z', 20, 0.6], ['QB', 0, 5], ['RB', 1.5, 5]],
      'Empty 3x2': [...OL, ['X', -20, 0.6], ['H', -13, 1.5], ['F', 8, 1.5], ['Y', 14, 1.5], ['Z', 20, 0.6], ['QB', 0, 5]],
      'I-Form Pro': [...OL, ['X', -18, 0.6], ['Y', 3.9, 0.6], ['Z', 15, 1.5], ['QB', 0, 1.6], ['FB', 0, 4.5], ['RB', 0, 7]],
      'Singleback Ace': [...OL, ['H', -3.9, 0.6], ['Y', 3.9, 0.6], ['X', -15, 1.5], ['Z', 15, 1.5], ['QB', 0, 1.6], ['RB', 0, 6]],
      Pistol: [...OL, ['X', -20, 0.6], ['Y', 3.9, 0.6], ['H', -12, 1.5], ['Z', 15, 1.5], ['QB', 0, 4], ['RB', 0, 7]],
    },
    defense: {
      '4-3 Over': [['E', -3.5, 1], ['T', -1, 1], ['T', 1.5, 1], ['E', 4, 1], ['W', -4, 5], ['M', 0, 5], ['S', 4.5, 5], ['C', -19, 7], ['C', 19, 7], ['FS', -6, 12], ['SS', 6, 10]],
      '3-4': [['E', -3, 1], ['N', 0, 1], ['E', 3, 1], ['W', -5.5, 3], ['M', -1.5, 5], ['B', 1.5, 5], ['S', 5.5, 3], ['C', -19, 7], ['C', 19, 7], ['FS', -6, 12], ['SS', 6, 12]],
      '4-2-5 Nickel': [['E', -3.5, 1], ['T', -1, 1], ['T', 1.5, 1], ['E', 4, 1], ['M', -1.5, 5], ['W', 1.5, 5], ['NB', 10, 5], ['C', -19, 7], ['C', 19, 7], ['FS', -6, 12], ['SS', 6, 12]],
      '3-3-5 Stack': [['E', -3, 1], ['N', 0, 1], ['E', 3, 1], ['W', -3, 5], ['M', 0, 5], ['S', 3, 5], ['SS', -9, 8], ['NB', 9, 8], ['C', -19, 7], ['C', 19, 7], ['FS', 0, 12]],
    },
    special_teams: {
      Kickoff: [['L5', -22, 1], ['L4', -17, 1], ['L3', -12, 1], ['L2', -7, 1], ['L1', -3, 1], ['K', 0, 5], ['R1', 3, 1], ['R2', 7, 1], ['R3', 12, 1], ['R4', 17, 1], ['R5', 22, 1]],
      'Kickoff Return': [['FL5', -18, 2], ['FL4', -9, 2], ['FL3', 0, 2], ['FL2', 9, 2], ['FL1', 18, 2], ['U1', -11, 12], ['U2', 0, 12], ['U3', 11, 12], ['FB', 0, 18], ['KR1', -7, 25], ['KR2', 7, 25]],
      Punt: [['LGn', -20, 0.8], ['LW', -4.2, 1.5], ['LT', -2.6, 0.8], ['LG', -1.3, 0.8], ['LS', 0, 0.6], ['RG', 1.3, 0.8], ['RT', 2.6, 0.8], ['RW', 4.2, 1.5], ['RGn', 20, 0.8], ['PP', 1.5, 5], ['P', 0, 14]],
      'Punt Return': [['JC', -20, 1.5], ['E', -4.5, 1], ['T', -2.2, 1], ['N', 0, 1], ['T', 2.2, 1], ['E', 4.5, 1], ['JC', 20, 1.5], ['W', -8, 4], ['M', 0, 5], ['S', 8, 4], ['PR', 0, 24]],
      Fieldgoal: [['LW', -4.2, 1.4], ['LT', -2.6, 0.8], ['LG', -1.3, 0.8], ['LS', 0, 0.6], ['RG', 1.3, 0.8], ['RT', 2.6, 0.8], ['RW', 4.2, 1.4], ['TE', -5.4, 2.2], ['TE', 5.4, 2.2], ['H', 0, 7], ['K', -1.5, 9.5]],
      'Fieldgoal Block': [['RE', -7, 1], ['E', -4.5, 0.9], ['T', -2.5, 0.9], ['N', -0.9, 0.9], ['N', 0.9, 0.9], ['T', 2.5, 0.9], ['E', 4.5, 0.9], ['LE', 7, 1], ['W', -4, 3], ['S', 4, 3], ['FS', 0, 8]],
    },
  },
  '9-man tackle': {
    players: 9,
    offense: {
      Spread: [...IL, ['E', -15, 0.6], ['E', 15, 0.6], ['H', -8, 1.5], ['Y', 8, 1.5], ['QB', 0, 5], ['RB', 1.5, 5]],
      'Trips Right': [...IL, ['E', -15, 0.6], ['Y', 5, 1.5], ['H', 10, 1.5], ['E', 15, 0.6], ['QB', 0, 5], ['RB', -1.5, 5]],
      'I-Form': [...IL, ['E', -2.6, 0.6], ['E', 2.6, 0.6], ['Z', 12, 1.5], ['QB', 0, 1.6], ['FB', 0, 4], ['RB', 0, 6.5]],
      'Double Wing': [...IL, ['E', -2.6, 0.6], ['E', 2.6, 0.6], ['W', -3.6, 1.5], ['W', 3.6, 1.5], ['QB', 0, 1.6], ['RB', 0, 5]],
      '2x2 Y Off': [...IL, ['X', -12, 0.6], ['F', -6, 1.5], ['Y', 2.6, 1.5], ['Z', 12, 0.6], ['QB', 0, 5], ['RB', -1.5, 5]],
      '3x1 Y Off': [...IL, ['X', -12, 0.6], ['Y', 2.6, 1.5], ['F', 6, 1.5], ['Z', 12, 0.6], ['QB', 0, 5], ['RB', -1.5, 5]],
    },
    defense: {
      '3-3-3': [['E', -2.5, 1], ['N', 0, 1], ['E', 2.5, 1], ['W', -3, 5], ['M', 0, 5], ['S', 3, 5], ['C', -13, 7], ['C', 13, 7], ['FS', 0, 12]],
      '2-4-3': [['T', -1.5, 1], ['T', 1.5, 1], ['W', -5, 3], ['M', -1.5, 5], ['B', 1.5, 5], ['S', 5, 3], ['C', -13, 7], ['C', 13, 7], ['FS', 0, 12]],
      '4-2-3': [['E', -3, 1], ['T', -1, 1], ['T', 1, 1], ['E', 3, 1], ['W', -2, 5], ['M', 2, 5], ['C', -13, 7], ['C', 13, 7], ['FS', 0, 12]],
      '5-3-1 Goal Line': [['E', -3.5, 1], ['T', -1.5, 1], ['N', 0, 1], ['T', 1.5, 1], ['E', 3.5, 1], ['W', -3, 4], ['M', 0, 4], ['S', 3, 4], ['FS', 0, 8]],
    },
    special_teams: {
      Kickoff: [['L4', -16, 1], ['L3', -11, 1], ['L2', -6, 1], ['L1', -2.5, 1], ['K', 0, 5], ['R1', 2.5, 1], ['R2', 6, 1], ['R3', 11, 1], ['R4', 16, 1]],
      'Kickoff Return': [['FL4', -14, 2], ['FL3', -5, 2], ['FL2', 5, 2], ['FL1', 14, 2], ['U1', -8, 12], ['U2', 0, 13], ['U3', 8, 12], ['KR1', -6, 24], ['KR2', 6, 24]],
      Punt: [['LGn', -15, 0.8], ['LW', -3.2, 1.4], ['LT', -1.5, 0.8], ['LS', 0, 0.6], ['RT', 1.5, 0.8], ['RW', 3.2, 1.4], ['RGn', 15, 0.8], ['PP', 1.5, 5], ['P', 0, 13]],
      'Punt Return': [['JC', -15, 1.5], ['E', -3.5, 1], ['N', 0, 1], ['E', 3.5, 1], ['JC', 15, 1.5], ['W', -6, 4], ['M', 0, 5], ['S', 6, 4], ['PR', 0, 22]],
      Fieldgoal: [['LW', -3.2, 1.4], ['LT', -1.5, 0.8], ['LS', 0, 0.6], ['RT', 1.5, 0.8], ['RW', 3.2, 1.4], ['TE', -4.5, 2.2], ['TE', 4.5, 2.2], ['H', 0, 7], ['K', -1.5, 9.5]],
      'Fieldgoal Block': [['RE', -6, 1], ['E', -3.5, 0.9], ['T', -1.5, 0.9], ['T', 1.5, 0.9], ['E', 3.5, 0.9], ['LE', 6, 1], ['W', -3, 3], ['S', 3, 3], ['FS', 0, 8]],
    },
  },
  '5v5 flag': {
    players: 5,
    offense: {
      'Spread 2x1': [['C', 0, 0.6], ['QB', 0, 5], ['X', -12, 0.6], ['Y', 6, 1.5], ['Z', 12, 0.6]],
      'Trips Right': [['C', 0, 0.6], ['QB', 0, 5], ['Z', 4, 1.5], ['Y', 8, 1.5], ['X', 12, 0.6]],
      Stack: [['C', 0, 0.6], ['QB', 0, 5], ['X', -10, 0.6], ['Y', -10, 2.5], ['Z', 10, 0.6]],
      'Bunch Right': [['C', 0, 0.6], ['QB', 0, 5], ['X', 6, 0.6], ['Y', 7.5, 1.8], ['Z', 4.5, 2]],
    },
    defense: {
      'Man (1-4)': [['R', 0, 7], ['D', -12, 5], ['D', 6, 5], ['D', 12, 5], ['S', 0, 11]],
      'Zone 1-2-2': [['R', 0, 7], ['LB', -5, 5], ['LB', 5, 5], ['S', -7, 12], ['S', 7, 12]],
      'Zone 1-3-1': [['R', 0, 7], ['W', -9, 5], ['M', 3, 4], ['S', 9, 5], ['FS', 0, 13]],
    },
    special_teams: {
      Kickoff: [['L2', -10, 1], ['L1', -4, 1], ['K', 0, 4], ['R1', 4, 1], ['R2', 10, 1]],
      'Kickoff Return': [['FL1', -8, 2], ['FL2', 0, 2], ['FL3', 8, 2], ['U', 0, 10], ['KR', 0, 20]],
      Punt: [['LGn', -10, 0.8], ['LS', 0, 0.6], ['RGn', 10, 0.8], ['PP', 1.5, 4.5], ['P', 0, 11]],
      'Punt Return': [['JC', -10, 1.5], ['R', 0, 1.5], ['JC', 10, 1.5], ['B', 0, 8], ['PR', 0, 18]],
      Fieldgoal: [['LW', -2.5, 1], ['LS', 0, 0.6], ['RW', 2.5, 1], ['H', 0, 6], ['K', -1.2, 8.5]],
      'Fieldgoal Block': [['E', -4, 1], ['N', 0, 1], ['E', 4, 1], ['LB', 0, 3.5], ['FS', 0, 8]],
    },
  },
};

function slug(raw) {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function makeDiagramPlayers(tuples, side, routeMap = {}) {
  const ySign = side === 'defense' ? -1 : 1;
  return tuples.map(([label, x, y], idx) => {
    const id = `${side}_${idx}`;
    const route = routeMap[label];
    return {
      id,
      label,
      assignmentKey: label,
      side,
      x,
      y: y * ySign,
      ...(route ? { route } : {}),
    };
  });
}

function buildStarterPlays() {
  return [
    {
      id: '11-man-tackle-offense-trips-right-mesh',
      name: 'Trips Right — Mesh',
      format: '11-man tackle',
      side: 'offense',
      formation: 'Shotgun Trips Right',
      playType: 'pass',
      descriptionDe: 'Klassisches Air-Raid Mesh-Konzept mit Shallow Crossers & Corner-Route.',
      descriptionEn: 'Classic Air Raid Mesh concept with shallow crossers and corner route.',
      tags: ['pass', 'mesh', '3rd-down'],
      notes: 'QB liest Corner hoch zu tief, dann Mesh-Kreuzer (X/Y) und RB im Flat.',
      diagram: {
        format: '11-man tackle',
        primarySide: 'offense',
        ballHash: 'middle',
        losYardLine: 25,
        fieldSpanYards: 28,
        players: makeDiagramPlayers(FULL_BASE_FORMATIONS['11-man tackle'].offense['Shotgun Trips Right'], 'offense', {
          X: { kind: 'pass', name: 'Drag', depthYards: 5, points: [[0, 0], [0, -5], [22, -5]] },
          Y: { kind: 'pass', name: 'Drag', depthYards: 6, points: [[0, 0], [0, -6], [-22, -6]] },
          H: { kind: 'pass', name: 'Corner', depthYards: 10, points: [[0, 0], [0, -10], [8, -18]] },
          Z: { kind: 'pass', name: 'Go', depthYards: 18, points: [[0, 0], [0, -18]] },
          RB: { kind: 'pass', name: 'Flat', depthYards: 3, points: [[0, 0], [-6, -2], [-14, -4]] },
        }),
      },
      assignments: [
        { playerId: 'offense_5', text: 'Shallow Drag auf 5 yd (unter Y kreuzen)' },
        { playerId: 'offense_6', text: 'Shallow Drag auf 6 yd (über X kreuzen)' },
        { playerId: 'offense_7', text: '10 yd Corner-Route gegen Cover 2/3' },
      ],
    },
    {
      id: '11-man-tackle-offense-spread-inside-zone',
      name: 'Spread 2x2 — Inside Zone Right',
      format: '11-man tackle',
      side: 'offense',
      formation: 'Spread 2x2',
      playType: 'run',
      descriptionDe: 'Basis-Laufspielzug (Inside Zone) aus 2x2 Spread mit O-Line-Zone-Blocks.',
      descriptionEn: 'Base Inside Zone run from 2x2 Spread with zone blocking.',
      tags: ['run', 'inside-zone', 'base'],
      notes: 'RB zielt auf Playside-A-Gap, liest ersten Down-Lineman für Cutback.',
      diagram: {
        format: '11-man tackle',
        primarySide: 'offense',
        ballHash: 'middle',
        losYardLine: 25,
        fieldSpanYards: 28,
        players: makeDiagramPlayers(FULL_BASE_FORMATIONS['11-man tackle'].offense['Spread 2x2'], 'offense', {
          LT: { kind: 'block', name: 'Reach', blockDirection: 'right', points: [[0, 0], [1.5, -2.5]] },
          LG: { kind: 'block', name: 'Reach', blockDirection: 'right', points: [[0, 0], [1.5, -2.5]] },
          C: { kind: 'block', name: 'Reach', blockDirection: 'right', points: [[0, 0], [1.5, -2.5]] },
          RG: { kind: 'block', name: 'Reach', blockDirection: 'right', points: [[0, 0], [1.5, -2.5]] },
          RT: { kind: 'block', name: 'Reach', blockDirection: 'right', points: [[0, 0], [1.5, -2.5]] },
          RB: { kind: 'pass', name: 'Inside Zone', points: [[0, 0], [-1, -2], [1, -9]] },
        }),
      },
      assignments: [
        { playerId: 'offense_10', text: 'Press Playside A-Gap, Cutback bei Überreaktion' },
      ],
    },
    {
      id: '11-man-tackle-defense-43-cover-3-sky',
      name: '4-3 Over — Cover 3 Sky',
      format: '11-man tackle',
      side: 'defense',
      formation: '4-3 Over',
      playType: 'coverage',
      descriptionDe: 'Basis-Cover-3-Zonendeckung mit 3 tiefen Dritteln und Strong-Safety im Flat.',
      descriptionEn: 'Base Cover 3 zone coverage with 3 deep thirds and Strong Safety flat rotation.',
      tags: ['coverage', 'cover-3', 'base'],
      notes: 'Cornerbacks halten tiefe Außendrittel, FS Mitte tief, SS rotiert in die Flat.',
      diagram: {
        format: '11-man tackle',
        primarySide: 'defense',
        ballHash: 'middle',
        losYardLine: 25,
        fieldSpanYards: 28,
        players: makeDiagramPlayers(FULL_BASE_FORMATIONS['11-man tackle'].defense['4-3 Over'], 'defense', {
          FS: { kind: 'zone', name: 'Deep 1/3', centerX: 0, centerY: -18, zoneRadius: 9, zoneRadiusY: 5, points: [[0, 0], [6, -6]] },
          SS: { kind: 'zone', name: 'Curl/Flat', centerX: 12, centerY: -6, zoneRadius: 6, zoneRadiusY: 3.5, points: [[0, 0], [6, 4]] },
          M: { kind: 'zone', name: 'Hook/Curl', centerX: 0, centerY: -8, zoneRadius: 6, zoneRadiusY: 3.5, points: [[0, 0], [0, -3]] },
        }),
      },
      assignments: [
        { playerId: 'defense_9', text: 'Deep Middle Third' },
        { playerId: 'defense_10', text: 'Strong Flat / Force' },
      ],
    },
    {
      id: '11-man-tackle-special-teams-kickoff-base',
      name: 'Kickoff — Base Lane Coverage',
      format: '11-man tackle',
      side: 'special_teams',
      formation: 'Kickoff',
      playType: 'kickoff',
      descriptionDe: 'Grundaufstellung für Kickoff-Coverage mit sauberer Lane-Disziplin.',
      descriptionEn: 'Base Kickoff coverage lanes across the full 120-yard field.',
      tags: ['special-teams', 'kickoff'],
      notes: 'L5/R5 halten Contain außen; L3/R3 sind erste Avoid-Spieler gegen den Wedge.',
      diagram: {
        format: '11-man tackle',
        primarySide: 'special_teams',
        ballHash: 'middle',
        losYardLine: 35,
        fieldSpanYards: 120,
        players: makeDiagramPlayers(FULL_BASE_FORMATIONS['11-man tackle'].special_teams.Kickoff, 'special_teams', {
          L5: { kind: 'pass', name: 'Contain', points: [[0, 0], [0, -45]] },
          R5: { kind: 'pass', name: 'Contain', points: [[0, 0], [0, -45]] },
          K: { kind: 'pass', name: 'Safety', points: [[0, 0], [0, -20]] },
        }),
      },
      assignments: [
        { playerId: 'special_teams_0', text: 'Außen-Contain links halten' },
        { playerId: 'special_teams_10', text: 'Außen-Contain rechts halten' },
      ],
    },
    {
      id: '9-man-tackle-offense-spread-slant-flat',
      name: '9-Man Spread — Slant / Flat',
      format: '9-man tackle',
      side: 'offense',
      formation: 'Spread',
      playType: 'pass',
      descriptionDe: 'Schnelles 9-Man Quick-Game mit Slant-Flat-Konzept auf beiden Seiten.',
      descriptionEn: '9-Man quick passing game with dual Slant/Flat reads.',
      tags: ['pass', 'quick-game', '9-man'],
      notes: 'QB liest den Flat-Defender: sinkt er unter den Slant, geht der Ball sofort in die Flat.',
      diagram: {
        format: '9-man tackle',
        primarySide: 'offense',
        ballHash: 'middle',
        losYardLine: 25,
        fieldSpanYards: 28,
        players: makeDiagramPlayers(FULL_BASE_FORMATIONS['9-man tackle'].offense.Spread, 'offense', {
          H: { kind: 'pass', name: 'Flat', depthYards: 3, points: [[0, 0], [-6, -3]] },
          Y: { kind: 'pass', name: 'Flat', depthYards: 3, points: [[0, 0], [6, -3]] },
        }),
      },
      assignments: [
        { playerId: 'offense_5', text: 'Arrow-Route in die linke Flat' },
        { playerId: 'offense_6', text: 'Arrow-Route in die rechte Flat' },
      ],
    },
    {
      id: '5v5-flag-offense-spread-flood',
      name: '5v5 Spread — Flood Right',
      format: '5v5 flag',
      side: 'offense',
      formation: 'Spread 2x1',
      playType: 'pass',
      descriptionDe: '3-Ebenen-Flood-Konzept für 5v5 Flag Football gegen Zone 1-2-2.',
      descriptionEn: '3-level Flood passing concept for 5v5 Flag against Zone 1-2-2.',
      tags: ['pass', 'flood', 'flag'],
      notes: 'Z zieht Safety tief, Y greift die Zwischenzone (10 yd Out), C release kurz rechts.',
      diagram: {
        format: '5v5 flag',
        primarySide: 'offense',
        ballHash: 'middle',
        losYardLine: 15,
        fieldSpanYards: 28,
        players: makeDiagramPlayers(FULL_BASE_FORMATIONS['5v5 flag'].offense['Spread 2x1'], 'offense', {
          Z: { kind: 'pass', name: 'Go', depthYards: 18, points: [[0, 0], [0, -18]] },
          Y: { kind: 'pass', name: 'Out', depthYards: 10, points: [[0, 0], [0, -10], [7, -10]] },
          C: { kind: 'pass', name: 'Flat', depthYards: 4, points: [[0, 0], [3, -3], [9, -4]] },
          X: { kind: 'pass', name: 'In', depthYards: 10, points: [[0, 0], [0, -10], [8, -10]] },
        }),
      },
      assignments: [
        { playerId: 'offense_4', text: 'Clear-out Go entlang der Sideline' },
        { playerId: 'offense_3', text: '10 yd Out in die mittlere Sideline-Zone' },
        { playerId: 'offense_0', text: 'Snap & kurzer Release in rechte Flat' },
      ],
    },
  ];
}

function serializePlayMd(play) {
  const lines = [
    '---',
    'schema: sidelineos-play/v1',
    `id: ${play.id}`,
    `name: ${JSON.stringify(play.name)}`,
    'season: "base"',
    `side: ${play.side}`,
    `format: ${JSON.stringify(play.format)}`,
    `formation: ${JSON.stringify(play.formation)}`,
    `playType: ${play.playType}`,
    `ballHash: ${play.diagram.ballHash}`,
    'tags:',
    ...play.tags.map((t) => `  - ${t}`),
    '---',
    '',
    `# ${play.name}`,
    '',
    '## Coaching Notes',
    '',
    play.notes,
    '',
    '## Assignments',
    '',
    ...play.assignments.map((a) => `- **${a.playerId}**: ${a.text}`),
    '',
    '```play-diagram',
    JSON.stringify(play.diagram, null, 2),
    '```',
    '',
  ];
  return lines.join('\n');
}

const VALIDATOR_SCRIPT = `import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const updateHashes = process.argv.includes('--update-hashes');
const EXPECTED_PLAYERS = { '11-man tackle': 11, '9-man tackle': 9, '5v5 flag': 5 };
const VALID_SIDES = new Set(['offense', 'defense', 'special_teams']);

const catalogPath = path.join(ROOT, 'catalog.json');
const catalog = JSON.parse(await fs.readFile(catalogPath, 'utf8'));

if (catalog.schemaVersion !== 1) {
  throw new Error('catalog.json: schemaVersion muss 1 sein.');
}

let errors = 0;
let updated = false;

for (const entry of catalog.formations ?? []) {
  if (!EXPECTED_PLAYERS[entry.format] || !VALID_SIDES.has(entry.side)) {
    console.error('Ungültiges Format/Side:', entry.id);
    errors++;
    continue;
  }
  const abs = path.join(ROOT, entry.path);
  const raw = await fs.readFile(abs, 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed.schema !== 'sidelineos-formation/v1') {
    console.error('Ungültiges Formations-Schema:', entry.path);
    errors++;
  }
  if (!Array.isArray(parsed.players) || parsed.players.length !== EXPECTED_PLAYERS[entry.format]) {
    console.error('Falsche Spieleranzahl in:', entry.path);
    errors++;
  }
  const digest = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
  if (entry.sha256 !== digest) {
    if (updateHashes) {
      entry.sha256 = digest;
      updated = true;
    } else {
      console.error('SHA-256 Abweichung:', entry.path);
      errors++;
    }
  }
}

for (const entry of catalog.plays ?? []) {
  if (!EXPECTED_PLAYERS[entry.format] || !VALID_SIDES.has(entry.side)) {
    console.error('Ungültiges Play-Format/Side:', entry.id);
    errors++;
    continue;
  }
  const abs = path.join(ROOT, entry.path);
  const raw = await fs.readFile(abs, 'utf8');
  if (!raw.includes('schema: sidelineos-play/v1') || !raw.includes('\`\`\`play-diagram')) {
    console.error('Ungültige .play.md Struktur:', entry.path);
    errors++;
  }
  const digest = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
  if (entry.sha256 !== digest) {
    if (updateHashes) {
      entry.sha256 = digest;
      updated = true;
    } else {
      console.error('SHA-256 Abweichung:', entry.path);
      errors++;
    }
  }
}

if (updated) {
  catalog.generatedAt = new Date().toISOString();
  await fs.writeFile(catalogPath, JSON.stringify(catalog, null, 2) + '\\n', 'utf8');
  console.log('catalog.json SHA-256 Hashes aktualisiert.');
}

if (errors > 0) {
  process.exitCode = 1;
} else {
  console.log(\`Katalog valide: \${catalog.formations.length} Formationen, \${catalog.plays.length} Plays.\`);
}
`;

const WORKFLOW_YML = `name: Validate Baseplays Catalog

on:
  push:
    branches: [main]
  pull_request:

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: node scripts/validate-catalog.mjs
`;

const REPO_README = `# SidelineOS Playbook Baseplays

Offizieller Basis-Katalog mit wiederverwendbaren American-Football-Formationen (\`.formation.json\`) und kuratierten Starter-Spielzügen (\`.play.md\`) für **[SidelineOS-playbook](https://github.com/moritztw/SidelineOS-playbook)**.

## Inhalte
- **Formationen:** 11-Man Tackle, 9-Man Tackle & 5v5 Flag (Offense, Defense, Special Teams)
- **Base-Plays:** Kuratierte Starter-Spielzüge im kanonischen \`sidelineos-play/v1\`-Format

## Verwendung in SidelineOS
Im Playbook-Plugin unter **GitHub / Base-Plays** oder in der **Formationsbibliothek** auf **Aus Repo laden** klicken (\`moritztw/sidelineos-playbook-baseplays\` ist vorausgewählt).

## Mitwirken & Validierung
Siehe [\`AI_HANDSHAKE.md\`](./AI_HANDSHAKE.md) für Schema-Verträge und Gestaltungsregeln.

\`\`\`bash
node scripts/validate-catalog.mjs --update-hashes
node scripts/validate-catalog.mjs
\`\`\`
`;

async function exportBaseplaysRepo() {
  await fs.rm(OUT_DIR, { recursive: true, force: true });
  await fs.mkdir(OUT_DIR, { recursive: true });

  const catalogFormations = [];
  const catalogPlays = [];

  for (const [format, def] of Object.entries(FULL_BASE_FORMATIONS)) {
    const fmtSlug = slug(format);
    for (const side of ['offense', 'defense', 'special_teams']) {
      for (const [name, players] of Object.entries(def[side])) {
        const nameSlug = slug(name);
        const id = `${fmtSlug}-${side.replace('_', '-')}-${nameSlug}`;
        const relPath = `formations/${fmtSlug}/${side}/${nameSlug}.formation.json`;
        const content =
          JSON.stringify(
            {
              schema: 'sidelineos-formation/v1',
              id,
              format,
              side,
              name,
              players,
            },
            null,
            2
          ) + '\n';
        const fullPath = path.join(OUT_DIR, relPath);
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, content, 'utf8');

        catalogFormations.push({
          id,
          name,
          format,
          side,
          version: '1.0.0',
          descriptionDe: `${format} · ${side === 'special_teams' ? 'Special Teams' : side === 'defense' ? 'Defense' : 'Offense'} Basisformation (${def.players} Spieler).`,
          descriptionEn: `${format} · ${side === 'special_teams' ? 'Special Teams' : side === 'defense' ? 'Defense' : 'Offense'} base formation (${def.players} players).`,
          tags: [fmtSlug, side],
          path: relPath,
          sha256: sha256(content),
        });
      }
    }
  }

  for (const play of buildStarterPlays()) {
    const fmtSlug = slug(play.format);
    const playSlug = slug(play.name);
    const relPath = `plays/${fmtSlug}/${play.side}/${playSlug}.play.md`;
    const content = serializePlayMd(play);
    const fullPath = path.join(OUT_DIR, relPath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, content, 'utf8');

    catalogPlays.push({
      id: play.id,
      name: play.name,
      format: play.format,
      side: play.side,
      formation: play.formation,
      playType: play.playType,
      version: '1.0.0',
      descriptionDe: play.descriptionDe,
      descriptionEn: play.descriptionEn,
      tags: play.tags,
      path: relPath,
      sha256: sha256(content),
    });
  }

  const catalog = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    repository: 'moritztw/sidelineos-playbook-baseplays',
    formations: catalogFormations,
    plays: catalogPlays,
  };

  await fs.writeFile(
    path.join(OUT_DIR, 'catalog.json'),
    JSON.stringify(catalog, null, 2) + '\n',
    'utf8'
  );
  await fs.mkdir(path.join(OUT_DIR, 'scripts'), { recursive: true });
  await fs.writeFile(path.join(OUT_DIR, 'scripts', 'validate-catalog.mjs'), VALIDATOR_SCRIPT, 'utf8');
  await fs.mkdir(path.join(OUT_DIR, '.github', 'workflows'), { recursive: true });
  await fs.writeFile(path.join(OUT_DIR, '.github', 'workflows', 'validate.yml'), WORKFLOW_YML, 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'README.md'), REPO_README, 'utf8');
  await fs.copyFile(
    path.join(ROOT_DIR, 'docs', 'AI_HANDSHAKE_BASEPLAYS.md'),
    path.join(OUT_DIR, 'AI_HANDSHAKE.md')
  );
  await fs.copyFile(
    path.join(ROOT_DIR, 'THIRD_PARTY_NOTICES.md'),
    path.join(OUT_DIR, 'THIRD_PARTY_NOTICES.md')
  );

  console.log(
    `Baseplays-Repo erzeugt: build-release/sidelineos-playbook-baseplays/ (${catalogFormations.length} Formationen, ${catalogPlays.length} Starter-Plays)`
  );
}

exportBaseplaysRepo().catch((err) => {
  console.error('Export fehlgeschlagen:', err);
  process.exitCode = 1;
});
