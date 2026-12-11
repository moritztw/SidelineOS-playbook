/**
 * Formations-Bibliothek und Hash-Skalierung.
 * Portiert aus "obsidian-football-playbook" von Adrián Meléndez (MIT-Lizenz).
 * Quelle: https://github.com/AdrianMelendez/obsidian-football-playbook
 */

import type {
  BallHash,
  DiagramPlayer,
  FormatDefinition,
  PlayAssignment,
  PlayDiagram,
  PlayFormatKey,
  PlaySide,
  PlayerTuple,
} from './types.ts';

export const YD = 30;
const CORE_YARDS = 4;

const OL: PlayerTuple[] = [
  ['LT', -2.6, 0.6],
  ['LG', -1.3, 0.6],
  ['C', 0, 0.6],
  ['RG', 1.3, 0.6],
  ['RT', 2.6, 0.6],
];

const IL: PlayerTuple[] = [
  ['T', -1.3, 0.6],
  ['C', 0, 0.6],
  ['T', 1.3, 0.6],
];

export const FORMATS: Record<PlayFormatKey, FormatDefinition> = {
  '11-man tackle': {
    key: '11-man tackle',
    labelDe: '11-Man Tackle',
    labelEn: '11-Man Tackle',
    players: 11,
    width: 53.3,
    hash: 53.3 / 6,
    offense: {
      'Shotgun Trips Right': [
        ...OL,
        ['X', -20, 0.6],
        ['Y', 9, 1.5],
        ['H', 14, 1.5],
        ['Z', 20, 0.6],
        ['QB', 0, 5],
        ['RB', -1.5, 5],
      ],
      'Spread 2x2': [
        ...OL,
        ['X', -20, 0.6],
        ['H', -13, 1.5],
        ['Y', 13, 1.5],
        ['Z', 20, 0.6],
        ['QB', 0, 5],
        ['RB', 1.5, 5],
      ],
      'Empty 3x2': [
        ...OL,
        ['X', -20, 0.6],
        ['H', -13, 1.5],
        ['F', 8, 1.5],
        ['Y', 14, 1.5],
        ['Z', 20, 0.6],
        ['QB', 0, 5],
      ],
      'I-Form Pro': [
        ...OL,
        ['X', -18, 0.6],
        ['Y', 3.9, 0.6],
        ['Z', 15, 1.5],
        ['QB', 0, 1.6],
        ['FB', 0, 4.5],
        ['RB', 0, 7],
      ],
      'Singleback Ace': [
        ...OL,
        ['H', -3.9, 0.6],
        ['Y', 3.9, 0.6],
        ['X', -15, 1.5],
        ['Z', 15, 1.5],
        ['QB', 0, 1.6],
        ['RB', 0, 6],
      ],
      Pistol: [
        ...OL,
        ['X', -20, 0.6],
        ['Y', 3.9, 0.6],
        ['H', -12, 1.5],
        ['Z', 15, 1.5],
        ['QB', 0, 4],
        ['RB', 0, 7],
      ],
    },
    defense: {
      '4-3 Over': [
        ['E', -3.5, 1],
        ['T', -1, 1],
        ['T', 1.5, 1],
        ['E', 4, 1],
        ['W', -4, 5],
        ['M', 0, 5],
        ['S', 4.5, 5],
        ['C', -19, 7],
        ['C', 19, 7],
        ['FS', -6, 12],
        ['SS', 6, 10],
      ],
      '3-4': [
        ['E', -3, 1],
        ['N', 0, 1],
        ['E', 3, 1],
        ['W', -5.5, 3],
        ['M', -1.5, 5],
        ['B', 1.5, 5],
        ['S', 5.5, 3],
        ['C', -19, 7],
        ['C', 19, 7],
        ['FS', -6, 12],
        ['SS', 6, 12],
      ],
      '4-2-5 Nickel': [
        ['E', -3.5, 1],
        ['T', -1, 1],
        ['T', 1.5, 1],
        ['E', 4, 1],
        ['M', -1.5, 5],
        ['W', 1.5, 5],
        ['NB', 10, 5],
        ['C', -19, 7],
        ['C', 19, 7],
        ['FS', -6, 12],
        ['SS', 6, 12],
      ],
      '3-3-5 Stack': [
        ['E', -3, 1],
        ['N', 0, 1],
        ['E', 3, 1],
        ['W', -3, 5],
        ['M', 0, 5],
        ['S', 3, 5],
        ['SS', -9, 8],
        ['NB', 9, 8],
        ['C', -19, 7],
        ['C', 19, 7],
        ['FS', 0, 12],
      ],
    },
    special_teams: {
      Kickoff: [
        ['L5', -22, 1],
        ['L4', -17, 1],
        ['L3', -12, 1],
        ['L2', -7, 1],
        ['L1', -3, 1],
        ['K', 0, 5],
        ['R1', 3, 1],
        ['R2', 7, 1],
        ['R3', 12, 1],
        ['R4', 17, 1],
        ['R5', 22, 1],
      ],
      'Kickoff Return': [
        ['FL5', -18, 2],
        ['FL4', -9, 2],
        ['FL3', 0, 2],
        ['FL2', 9, 2],
        ['FL1', 18, 2],
        ['U1', -11, 12],
        ['U2', 0, 12],
        ['U3', 11, 12],
        ['FB', 0, 18],
        ['KR1', -7, 25],
        ['KR2', 7, 25],
      ],
      Punt: [
        ['LGn', -20, 0.8],
        ['LW', -4.2, 1.5],
        ['LT', -2.6, 0.8],
        ['LG', -1.3, 0.8],
        ['LS', 0, 0.6],
        ['RG', 1.3, 0.8],
        ['RT', 2.6, 0.8],
        ['RW', 4.2, 1.5],
        ['RGn', 20, 0.8],
        ['PP', 1.5, 5],
        ['P', 0, 14],
      ],
      'Punt Return': [
        ['JC', -20, 1.5],
        ['E', -4.5, 1],
        ['T', -2.2, 1],
        ['N', 0, 1],
        ['T', 2.2, 1],
        ['E', 4.5, 1],
        ['JC', 20, 1.5],
        ['W', -8, 4],
        ['M', 0, 5],
        ['S', 8, 4],
        ['PR', 0, 24],
      ],
      Fieldgoal: [
        ['LW', -4.2, 1.4],
        ['LT', -2.6, 0.8],
        ['LG', -1.3, 0.8],
        ['LS', 0, 0.6],
        ['RG', 1.3, 0.8],
        ['RT', 2.6, 0.8],
        ['RW', 4.2, 1.4],
        ['TE', -5.4, 2.2],
        ['TE', 5.4, 2.2],
        ['H', 0, 7],
        ['K', -1.5, 9.5],
      ],
      'Fieldgoal Block': [
        ['RE', -7, 1],
        ['E', -4.5, 0.9],
        ['T', -2.5, 0.9],
        ['N', -0.9, 0.9],
        ['N', 0.9, 0.9],
        ['T', 2.5, 0.9],
        ['E', 4.5, 0.9],
        ['LE', 7, 1],
        ['W', -4, 3],
        ['S', 4, 3],
        ['FS', 0, 8],
      ],
    },
  },
  '9-man tackle': {
    key: '9-man tackle',
    labelDe: '9-Man Tackle',
    labelEn: '9-Man Tackle',
    players: 9,
    width: 40,
    hash: 40 / 6,
    offense: {
      Spread: [
        ...IL,
        ['E', -15, 0.6],
        ['E', 15, 0.6],
        ['H', -8, 1.5],
        ['Y', 8, 1.5],
        ['QB', 0, 5],
        ['RB', 1.5, 5],
      ],
      'Trips Right': [
        ...IL,
        ['E', -15, 0.6],
        ['Y', 5, 1.5],
        ['H', 10, 1.5],
        ['E', 15, 0.6],
        ['QB', 0, 5],
        ['RB', -1.5, 5],
      ],
      'I-Form': [
        ...IL,
        ['E', -2.6, 0.6],
        ['E', 2.6, 0.6],
        ['Z', 12, 1.5],
        ['QB', 0, 1.6],
        ['FB', 0, 4],
        ['RB', 0, 6.5],
      ],
      'Double Wing': [
        ...IL,
        ['E', -2.6, 0.6],
        ['E', 2.6, 0.6],
        ['W', -3.6, 1.5],
        ['W', 3.6, 1.5],
        ['QB', 0, 1.6],
        ['RB', 0, 5],
      ],
      '2x2 Y Off': [
        ...IL,
        ['X', -12, 0.6],
        ['F', -6, 1.5],
        ['Y', 2.6, 1.5],
        ['Z', 12, 0.6],
        ['QB', 0, 5],
        ['RB', -1.5, 5],
      ],
      '3x1 Y Off': [
        ...IL,
        ['X', -12, 0.6],
        ['Y', 2.6, 1.5],
        ['F', 6, 1.5],
        ['Z', 12, 0.6],
        ['QB', 0, 5],
        ['RB', -1.5, 5],
      ],
    },
    defense: {
      '3-3-3': [
        ['E', -2.5, 1],
        ['N', 0, 1],
        ['E', 2.5, 1],
        ['W', -3, 5],
        ['M', 0, 5],
        ['S', 3, 5],
        ['C', -13, 7],
        ['C', 13, 7],
        ['FS', 0, 12],
      ],
      '2-4-3': [
        ['T', -1.5, 1],
        ['T', 1.5, 1],
        ['W', -5, 3],
        ['M', -1.5, 5],
        ['B', 1.5, 5],
        ['S', 5, 3],
        ['C', -13, 7],
        ['C', 13, 7],
        ['FS', 0, 12],
      ],
      '4-2-3': [
        ['E', -3, 1],
        ['T', -1, 1],
        ['T', 1, 1],
        ['E', 3, 1],
        ['W', -2, 5],
        ['M', 2, 5],
        ['C', -13, 7],
        ['C', 13, 7],
        ['FS', 0, 12],
      ],
      '5-3-1 Goal Line': [
        ['E', -3.5, 1],
        ['T', -1.5, 1],
        ['N', 0, 1],
        ['T', 1.5, 1],
        ['E', 3.5, 1],
        ['W', -3, 4],
        ['M', 0, 4],
        ['S', 3, 4],
        ['FS', 0, 8],
      ],
    },
    special_teams: {
      Kickoff: [
        ['L4', -16, 1],
        ['L3', -11, 1],
        ['L2', -6, 1],
        ['L1', -2.5, 1],
        ['K', 0, 5],
        ['R1', 2.5, 1],
        ['R2', 6, 1],
        ['R3', 11, 1],
        ['R4', 16, 1],
      ],
      'Kickoff Return': [
        ['FL4', -14, 2],
        ['FL3', -5, 2],
        ['FL2', 5, 2],
        ['FL1', 14, 2],
        ['U1', -8, 12],
        ['U2', 0, 13],
        ['U3', 8, 12],
        ['KR1', -6, 24],
        ['KR2', 6, 24],
      ],
      Punt: [
        ['LGn', -15, 0.8],
        ['LW', -3.2, 1.4],
        ['LT', -1.5, 0.8],
        ['LS', 0, 0.6],
        ['RT', 1.5, 0.8],
        ['RW', 3.2, 1.4],
        ['RGn', 15, 0.8],
        ['PP', 1.5, 5],
        ['P', 0, 13],
      ],
      'Punt Return': [
        ['JC', -15, 1.5],
        ['E', -3.5, 1],
        ['N', 0, 1],
        ['E', 3.5, 1],
        ['JC', 15, 1.5],
        ['W', -6, 4],
        ['M', 0, 5],
        ['S', 6, 4],
        ['PR', 0, 22],
      ],
      Fieldgoal: [
        ['LW', -3.2, 1.4],
        ['LT', -1.5, 0.8],
        ['LS', 0, 0.6],
        ['RT', 1.5, 0.8],
        ['RW', 3.2, 1.4],
        ['TE', -4.5, 2.2],
        ['TE', 4.5, 2.2],
        ['H', 0, 7],
        ['K', -1.5, 9.5],
      ],
      'Fieldgoal Block': [
        ['RE', -6, 1],
        ['E', -3.5, 0.9],
        ['T', -1.5, 0.9],
        ['T', 1.5, 0.9],
        ['E', 3.5, 0.9],
        ['LE', 6, 1],
        ['W', -3, 3],
        ['S', 3, 3],
        ['FS', 0, 8],
      ],
    },
  },
  '5v5 flag': {
    key: '5v5 flag',
    labelDe: '5v5 Flag',
    labelEn: '5v5 Flag',
    players: 5,
    width: 30,
    offense: {
      'Spread 2x1': [
        ['C', 0, 0.6],
        ['QB', 0, 5],
        ['X', -12, 0.6],
        ['Y', 6, 1.5],
        ['Z', 12, 0.6],
      ],
      'Trips Right': [
        ['C', 0, 0.6],
        ['QB', 0, 5],
        ['Z', 4, 1.5],
        ['Y', 8, 1.5],
        ['X', 12, 0.6],
      ],
      Stack: [
        ['C', 0, 0.6],
        ['QB', 0, 5],
        ['X', -10, 0.6],
        ['Y', -10, 2.5],
        ['Z', 10, 0.6],
      ],
      'Bunch Right': [
        ['C', 0, 0.6],
        ['QB', 0, 5],
        ['X', 6, 0.6],
        ['Y', 7.5, 1.8],
        ['Z', 4.5, 2],
      ],
    },
    defense: {
      'Man (1-4)': [
        ['R', 0, 7],
        ['D', -12, 5],
        ['D', 6, 5],
        ['D', 12, 5],
        ['S', 0, 11],
      ],
      'Zone 1-2-2': [
        ['R', 0, 7],
        ['LB', -5, 5],
        ['LB', 5, 5],
        ['S', -7, 12],
        ['S', 7, 12],
      ],
      'Zone 1-3-1': [
        ['R', 0, 7],
        ['W', -9, 5],
        ['M', 3, 4],
        ['S', 9, 5],
        ['FS', 0, 13],
      ],
    },
    special_teams: {
      Kickoff: [
        ['L2', -10, 1],
        ['L1', -4, 1],
        ['K', 0, 4],
        ['R1', 4, 1],
        ['R2', 10, 1],
      ],
      'Kickoff Return': [
        ['FL1', -8, 2],
        ['FL2', 0, 2],
        ['FL3', 8, 2],
        ['U', 0, 10],
        ['KR', 0, 20],
      ],
      Punt: [
        ['LGn', -10, 0.8],
        ['LS', 0, 0.6],
        ['RGn', 10, 0.8],
        ['PP', 1.5, 4.5],
        ['P', 0, 11],
      ],
      'Punt Return': [
        ['JC', -10, 1.5],
        ['R', 0, 1.5],
        ['JC', 10, 1.5],
        ['B', 0, 8],
        ['PR', 0, 18],
      ],
      Fieldgoal: [
        ['LW', -2.5, 1],
        ['LS', 0, 0.6],
        ['RW', 2.5, 1],
        ['H', 0, 6],
        ['K', -1.2, 8.5],
      ],
      'Fieldgoal Block': [
        ['E', -4, 1],
        ['N', 0, 1],
        ['E', 4, 1],
        ['LB', 0, 3.5],
        ['FS', 0, 8],
      ],
    },
  },
};

export const PLAY_FORMAT_KEYS: PlayFormatKey[] = [
  '11-man tackle',
  '9-man tackle',
  '5v5 flag',
];

export function isValidFormat(value: unknown): value is PlayFormatKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FORMATS, value);
}

/**
 * Erzeugt eindeutige Positionsnamen für die Assignment-Tabelle.
 * Doppelte Labels erhalten left/right (aus Sicht der jeweiligen Seite) und ggf. Nummern.
 */
export function playerNames(side: PlaySide, players: readonly PlayerTuple[]): string[] {
  const count = (list: string[], n: string) => list.filter((m) => m === n).length;
  const labels = players.map((p) => p[0]);
  const names = players.map(([label, x]) =>
    count(labels, label) > 1
      ? `${label} ${(side !== 'defense' ? x < 0 : x > 0) ? 'left' : 'right'}`
      : label
  );
  return names.map((n, i) =>
    count(names, n) > 1 ? `${n} ${count(names.slice(0, i + 1), n)}` : n
  );
}

/**
 * Berechnet den X-Versatz in Yards für eine Ball-Position (Hash).
 */
export function hashShiftYards(format: FormatDefinition, hash: BallHash): number {
  if (!format.hash || hash === 'middle') return 0;
  return hash === 'left' ? -format.hash : format.hash;
}

/**
 * Verschiebt eine Formation auf eine Hashmark.
 * Spieler innerhalb von CORE_YARDS um den Ball wandern direkt mit; äußere Spieler
 * werden proportional zwischen Core-Rand und Seitenlinie skaliert.
 */
export function onHash(
  players: readonly PlayerTuple[],
  format: Pick<FormatDefinition, 'width'>,
  shift: number
): PlayerTuple[] {
  const half = format.width / 2;
  return players.map(([label, x, depth]): PlayerTuple => {
    if (Math.abs(x) <= CORE_YARDS) {
      return [label, Math.round((x + shift) * 10) / 10 + 0, depth];
    }
    const s = Math.sign(x);
    const t = (Math.abs(x) - CORE_YARDS) / (half - CORE_YARDS);
    const edge = shift + s * CORE_YARDS;
    return [label, Math.round((edge + t * (s * half - edge)) * 10) / 10 + 0, depth];
  });
}

export function getOpposingFormationSide(side: PlaySide): PlaySide {
  if (side === 'special_teams') return 'special_teams';
  return side === 'offense' ? 'defense' : 'offense';
}

export function getOpposingPlayerSide(primarySide: PlaySide): PlaySide {
  return primarySide === 'defense' ? 'offense' : 'defense';
}

export function getDefaultFieldSpanForFormation(side: PlaySide, formationName?: string): number | undefined {
  if (side !== 'special_teams') return undefined;
  const lower = (formationName ?? '').toLowerCase();
  if (lower.includes('fieldgoal') || lower.includes('fg') || lower.includes('pat')) {
    return undefined;
  }
  return 65;
}

/**
 * Erzeugt ein vollständiges Start-Diagramm (inkl. optionaler Gegner-Formation)
 * und passende leere Spieler-Assignments.
 */
export function buildInitialDiagram(params: {
  format: PlayFormatKey;
  primarySide: PlaySide;
  primaryPlayers: readonly PlayerTuple[];
  ballHash: BallHash;
  opposingFormation?: string;
  opposingPlayers?: readonly PlayerTuple[];
  fieldSpanYards?: number;
}): { diagram: PlayDiagram; assignments: PlayAssignment[] } {
  const formatDef = FORMATS[params.format];
  const shift = hashShiftYards(formatDef, params.ballHash);
  const shiftedPrimary = shift !== 0 ? onHash(params.primaryPlayers, formatDef, shift) : [...params.primaryPlayers];
  const primaryAssignmentNames = playerNames(params.primarySide, shiftedPrimary);
  const primaryPrefix = params.primarySide === 'special_teams' ? 's' : params.primarySide[0];

  const players: DiagramPlayer[] = shiftedPrimary.map(([label, x, depth], index) => ({
    id: `${primaryPrefix}-${index + 1}`,
    label,
    assignmentKey: primaryAssignmentNames[index],
    side: params.primarySide,
    x,
    y: params.primarySide === 'defense' ? -depth : depth,
  }));

  const opposingSide: PlaySide = getOpposingPlayerSide(params.primarySide);
  if (params.opposingPlayers && params.opposingPlayers.length > 0) {
    const shiftedOpp =
      shift !== 0 ? onHash(params.opposingPlayers, formatDef, shift) : [...params.opposingPlayers];
    const oppNames = playerNames(opposingSide, shiftedOpp);
    shiftedOpp.forEach(([label, x, depth], index) => {
      players.push({
        id: `${opposingSide[0]}-${index + 1}`,
        label,
        assignmentKey: oppNames[index],
        side: opposingSide,
        x,
        y: opposingSide === 'defense' ? -depth : depth,
      });
    });
  }

  const assignments: PlayAssignment[] = players
    .filter((p) => p.side === params.primarySide)
    .map((p) => ({
      playerId: p.id,
      position: p.assignmentKey,
      text: '',
    }));

  const normalizedSpan = clampFieldSpanYards(params.fieldSpanYards);

  return {
    diagram: {
      format: params.format,
      primarySide: params.primarySide,
      ballHash: params.ballHash,
      ...(params.opposingFormation ? { opposingFormation: params.opposingFormation } : {}),
      ...(normalizedSpan !== undefined ? { fieldSpanYards: normalizedSpan } : {}),
      players,
    },
    assignments,
  };
}

/**
 * Extrahiert aus einem PlayDiagram wieder normalisierte PlayerTuples (z. B. zum Speichern als Custom-Formation).
 */
export function extractFormationTuples(diagram: PlayDiagram, side: PlaySide): PlayerTuple[] {
  const round = (v: number) => Math.round(v * 10) / 10 + 0;
  return diagram.players
    .filter((p) => p.side === side)
    .map((p): PlayerTuple => [
      p.label,
      round(p.x),
      round(side === 'defense' ? Math.max(0.4, -p.y) : Math.max(0.4, p.y)),
    ]);
}

export const MAX_VIEW_OFFSET_Y = 30;
export const DEFAULT_FIELD_SPAN_YARDS = 28;
export const MIN_FIELD_SPAN_YARDS = 24;
export const MAX_FIELD_SPAN_YARDS = 80;
export const FIELD_SPAN_PRESETS = [28, 45, 65, 80] as const;

export function clampFieldSpanYards(raw: number | undefined): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.max(MIN_FIELD_SPAN_YARDS, Math.min(MAX_FIELD_SPAN_YARDS, Math.round(raw)));
  if (clamped === DEFAULT_FIELD_SPAN_YARDS) return undefined;
  return clamped;
}

export function getDefaultYardLineForZone(fieldZone: PlayDiagram['fieldZone']): number | undefined {
  if (fieldZone === 'goalline') return 3;
  if (fieldZone === 'redzone') return 15;
  return undefined;
}

/**
 * Liefert Goalline- und Endzonen-Grenzen in Offense-Yards (negativ = Downfield)
 * oder `null` im Standard-Modus („Offenes Feld“).
 */
export function resolveFieldZoneBounds(
  diagram: Pick<PlayDiagram, 'fieldZone' | 'yardLine'>
): { fieldZone: 'redzone' | 'goalline'; yardLine: number; goalLineY: number; endzoneBackY: number } | null {
  if (diagram.fieldZone !== 'redzone' && diagram.fieldZone !== 'goalline') {
    return null;
  }
  const fallback = diagram.fieldZone === 'goalline' ? 3 : 15;
  const raw =
    typeof diagram.yardLine === 'number' && Number.isFinite(diagram.yardLine)
      ? diagram.yardLine
      : fallback;
  const yardLine = Math.max(1, Math.min(25, Math.round(raw)));
  return {
    fieldZone: diagram.fieldZone,
    yardLine,
    goalLineY: -yardLine,
    endzoneBackY: -(yardLine + 10),
  };
}

/**
 * Berechnet Achsenrichtungen und sichtbares Yard-Fenster für Offense/Defense/Special Teams,
 * vertikale LOS-Spiegelung (`flipVertical`), vertikales Feld-Panning (`viewOffsetY`),
 * skalierbare Feld-Tiefe (`fieldSpanYards`, Issue #21) sowie Redzone-/Goalline-Layouts (Issue #11).
 */
export function computeFieldViewport(
  diagram: Pick<
    PlayDiagram,
    'primarySide' | 'flipVertical' | 'viewOffsetY' | 'fieldZone' | 'yardLine' | 'fieldSpanYards'
  >
): {
  dirX: 1 | -1;
  dirY: 1 | -1;
  topYards: number;
  bottomYards: number;
  viewOffsetY: number;
  fieldSpanYards: number;
} {
  const dirX: 1 | -1 = diagram.primarySide === 'defense' ? -1 : 1;
  const baseDirY: 1 | -1 = diagram.primarySide === 'defense' ? -1 : 1;
  const dirY: 1 | -1 = diagram.flipVertical ? (baseDirY === 1 ? -1 : 1) : baseDirY;

  const zoneBounds = resolveFieldZoneBounds(diagram);
  const effectiveSpan = clampFieldSpanYards(diagram.fieldSpanYards) ?? DEFAULT_FIELD_SPAN_YARDS;

  let downfieldSpan: number;
  let backfieldSpan: number;
  if (zoneBounds) {
    downfieldSpan =
      zoneBounds.fieldZone === 'goalline'
        ? Math.max(15, Math.abs(zoneBounds.endzoneBackY) + 2)
        : Math.max(18, Math.abs(zoneBounds.endzoneBackY) + 1);
    backfieldSpan =
      effectiveSpan > DEFAULT_FIELD_SPAN_YARDS
        ? Math.max(10, effectiveSpan - downfieldSpan)
        : zoneBounds.fieldZone === 'redzone'
          ? 9
          : 10;
  } else if (effectiveSpan === DEFAULT_FIELD_SPAN_YARDS) {
    // Exaktes Standard-Fenster: 18 yd Downfield, 10 yd Backfield
    downfieldSpan = 18;
    backfieldSpan = 10;
  } else {
    // Vergrößertes Fenster (z. B. Special Teams): 44 % Backfield (Returner/Punter), 56 % Downfield
    backfieldSpan = Math.round(effectiveSpan * 0.44);
    downfieldSpan = effectiveSpan - backfieldSpan;
  }

  const baseTop = dirY === 1 ? -downfieldSpan : -backfieldSpan;
  const baseBottom = dirY === 1 ? backfieldSpan : downfieldSpan;

  const rawOffset =
    typeof diagram.viewOffsetY === 'number' && Number.isFinite(diagram.viewOffsetY)
      ? diagram.viewOffsetY
      : 0;
  const viewOffsetY =
    Math.max(-MAX_VIEW_OFFSET_Y, Math.min(MAX_VIEW_OFFSET_Y, Math.round(rawOffset * 2) / 2)) + 0;

  return {
    dirX,
    dirY,
    topYards: baseTop + viewOffsetY,
    bottomYards: baseBottom + viewOffsetY,
    viewOffsetY,
    fieldSpanYards: downfieldSpan + backfieldSpan,
  };
}

