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
      ? `${label} ${(side === 'offense' ? x < 0 : x > 0) ? 'left' : 'right'}`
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
}): { diagram: PlayDiagram; assignments: PlayAssignment[] } {
  const formatDef = FORMATS[params.format];
  const shift = hashShiftYards(formatDef, params.ballHash);
  const shiftedPrimary = shift !== 0 ? onHash(params.primaryPlayers, formatDef, shift) : [...params.primaryPlayers];
  const primaryAssignmentNames = playerNames(params.primarySide, shiftedPrimary);

  const players: DiagramPlayer[] = shiftedPrimary.map(([label, x, depth], index) => ({
    id: `${params.primarySide[0]}-${index + 1}`,
    label,
    assignmentKey: primaryAssignmentNames[index],
    side: params.primarySide,
    x,
    y: params.primarySide === 'offense' ? depth : -depth,
  }));

  const opposingSide: PlaySide = params.primarySide === 'offense' ? 'defense' : 'offense';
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
        y: opposingSide === 'offense' ? depth : -depth,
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

  return {
    diagram: {
      format: params.format,
      primarySide: params.primarySide,
      ballHash: params.ballHash,
      ...(params.opposingFormation ? { opposingFormation: params.opposingFormation } : {}),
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
      round(side === 'offense' ? Math.max(0.4, p.y) : Math.max(0.4, -p.y)),
    ]);
}

export const MAX_VIEW_OFFSET_Y = 12;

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
 * Berechnet Achsenrichtungen und sichtbares Yard-Fenster für Offense/Defense,
 * vertikale LOS-Spiegelung (`flipVertical`), vertikales Feld-Panning (`viewOffsetY`)
 * sowie Redzone-/Goalline-Endzonen-Layouts (Issue #11).
 */
export function computeFieldViewport(
  diagram: Pick<PlayDiagram, 'primarySide' | 'flipVertical' | 'viewOffsetY' | 'fieldZone' | 'yardLine'>
): {
  dirX: 1 | -1;
  dirY: 1 | -1;
  topYards: number;
  bottomYards: number;
  viewOffsetY: number;
} {
  const dirX: 1 | -1 = diagram.primarySide === 'offense' ? 1 : -1;
  const baseDirY: 1 | -1 = diagram.primarySide === 'offense' ? 1 : -1;
  const dirY: 1 | -1 = diagram.flipVertical ? (baseDirY === 1 ? -1 : 1) : baseDirY;

  const zoneBounds = resolveFieldZoneBounds(diagram);
  // Standard-Modus: 18 yd Downfield, 10 yd Backfield.
  // Redzone/Goalline: Downfield deckt automatisch die komplette Endzone + 1 yd Puffer ab.
  const downfieldSpan = zoneBounds
    ? zoneBounds.fieldZone === 'goalline'
      ? Math.max(15, Math.abs(zoneBounds.endzoneBackY) + 2)
      : Math.max(18, Math.abs(zoneBounds.endzoneBackY) + 1)
    : 18;
  const backfieldSpan = zoneBounds?.fieldZone === 'redzone' ? 9 : 10;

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
  };
}

