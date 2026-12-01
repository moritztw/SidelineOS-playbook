/**
 * Standard-Passrouten sowie Football-Aktionen (Block, Pull, Motion, Zone).
 * Passrouten-Geometrie portiert aus "obsidian-football-playbook" von Adrián Meléndez (MIT-Lizenz).
 * Quelle: https://github.com/AdrianMelendez/obsidian-football-playbook
 */

import {
  DEFAULT_ROUTE_STROKE_WIDTH,
  MAX_ROUTE_STROKE_WIDTH,
  MIN_ROUTE_STROKE_WIDTH,
  type BlockDirection,
  type DiagramRoute,
  type PlaySide,
  type RouteKind,
} from './types.ts';

export interface RouteTemplate {
  name: string;
  labelDe: string;
  kind: RouteKind;
  /** Kontext-Zuordnung für saubere Offense-/Defense-Trennung (Issue #9) */
  side: PlaySide;
  /** Unterstützt explizite Richtungssteuerung Links/Rechts (Issue #8) */
  directional?: boolean;
  /** Punkte in Yards ab Spieler: [Richtung eigene Seitenlinie, Downfield] */
  points: [number, number][];
  curved?: boolean;
  zoneRadius?: number;
}

/** Standard-Passrouten in Yards: [zur eigenen Seitenlinie, downfield] */
export const ROUTES: Record<string, { points: [number, number][]; curved?: boolean }> = {
  Go: { points: [[0, 0], [0, 15]] },
  Slant: { points: [[0, 0], [0, 3], [-5, 8]] },
  Hitch: { points: [[0, 0], [0, 6], [-1, 4.5]] },
  Out: { points: [[0, 0], [0, 6], [5, 6]] },
  In: { points: [[0, 0], [0, 8], [-7, 8]] },
  Curl: { points: [[0, 0], [0, 10], [-1.5, 8.5]] },
  Comeback: { points: [[0, 0], [0, 12], [2, 10]] },
  Post: { points: [[0, 0], [0, 10], [-5, 15]] },
  Corner: { points: [[0, 0], [0, 10], [5, 15]] },
  Drag: { points: [[0, 0], [0, 2], [-12, 3]] },
  Flat: { points: [[0, 0], [1, 1], [5, 1.5]] },
  Wheel: { points: [[0, 0], [4, 1], [6, 3], [6.5, 12]], curved: true },
};

/** Zusätzliche Coaching-Aktionen für Offense & Defense */
export const FOOTBALL_ACTIONS: Record<string, RouteTemplate> = {
  Block: {
    name: 'Block',
    labelDe: 'Drive Block',
    kind: 'block',
    side: 'offense',
    points: [[0, 0], [0, 2.2]],
  },
  'Reach Block': {
    name: 'Reach Block',
    labelDe: 'Reach',
    kind: 'block',
    side: 'offense',
    directional: true,
    points: [[0, 0], [1.8, 1.8]],
  },
  Pull: {
    name: 'Pull',
    labelDe: 'Pull',
    kind: 'block',
    side: 'offense',
    directional: true,
    points: [[0, 0], [0, -1.5], [-4.5, -1.2], [-5.5, 2.5]],
    curved: true,
  },
  'Jet Motion': {
    name: 'Jet Motion',
    labelDe: 'Jet Motion',
    kind: 'motion',
    side: 'offense',
    directional: true,
    points: [[0, 0], [-9, -0.4]],
  },
  Blitz: {
    name: 'Blitz',
    labelDe: 'Blitz',
    kind: 'pass',
    side: 'defense',
    points: [[0, 0], [-1.5, 6]],
  },
  'Flat Zone': {
    name: 'Flat Zone',
    labelDe: 'Flat Zone',
    kind: 'zone',
    side: 'defense',
    points: [[0, 0], [5, -1]],
    zoneRadius: 4.5,
  },
  'Deep Third': {
    name: 'Deep Third',
    labelDe: 'Deep 1/3',
    kind: 'zone',
    side: 'defense',
    points: [[0, 0], [0, -6]],
    zoneRadius: 6,
  },
  'Hook/Curl': {
    name: 'Hook/Curl',
    labelDe: 'Hook/Curl',
    kind: 'zone',
    side: 'defense',
    points: [[0, 0], [-2, -3.5]],
    zoneRadius: 4.5,
  },
};

export const ROUTE_NAMES = Object.keys(ROUTES);

/** Kontext-spezifische Block-Presets für den Offense-Editor (ohne doppeltes Motion-Preset, Issue #9) */
export const OFFENSE_BLOCK_ACTION_KEYS = ['Block', 'Reach Block', 'Pull'] as const;

/** Kontext-spezifische Aktionen für den Defense-Editor (Issue #9) */
export const DEFENSE_ACTION_KEYS = ['Blitz', 'Flat Zone', 'Deep Third', 'Hook/Curl'] as const;

export function clampStrokeWidth(raw: number | undefined): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.max(MIN_ROUTE_STROKE_WIDTH, Math.min(MAX_ROUTE_STROKE_WIDTH, Math.round(raw * 10) / 10));
  if (Math.abs(clamped - DEFAULT_ROUTE_STROKE_WIDTH) < 0.05) return undefined;
  return clamped;
}

/**
 * Berechnet die Zeichenkoordinaten einer Standard-Route ab (x, y).
 * outside: 1 wenn die Seitenlinie des Spielers rechts liegt, sonst -1.
 * forward: -1 wenn das Team nach oben spielt (Offense), 1 nach unten.
 * yd: Maßstab (Pixel pro Yard oder 1 für reine Yard-Koordinaten).
 */
export function routePoints(
  route: string,
  x: number,
  y: number,
  outside: 1 | -1,
  forward: 1 | -1,
  yd: number
): [number, number][] {
  const def = ROUTES[route];
  if (!def) {
    throw new Error(`Unbekannte Route: "${route}"`);
  }
  return def.points.map(([out, down]) => [
    Math.round((x + out * outside * yd) * 100) / 100 + 0,
    Math.round((y + down * forward * yd) * 100) / 100 + 0,
  ]);
}

export interface CreateRouteOptions {
  /** Explizite Richtung Links/Rechts für Reach, Pull oder Motion (Issue #8) */
  direction?: BlockDirection;
  /** Individuelle Linienstärke (Issue #15) */
  strokeWidth?: number;
}

/**
 * Bestimmt den horizontalen Multiplikator (+1 / -1) für eine Vorlage unter
 * Berücksichtigung einer optionalen expliziten Links/Rechts-Vorgabe (Issue #8).
 */
function resolveHorizontalSign(
  points: [number, number][],
  playerX: number,
  direction?: BlockDirection
): 1 | -1 {
  const defaultOutside: 1 | -1 = playerX >= 0 ? 1 : -1;
  if (!direction || direction === 'auto') {
    return defaultOutside;
  }
  // End-X der Basis-Vorlage bestimmt, ob die Vorlage bei sign=+1 nach rechts (+x) oder links (-x) zeigt
  const lastBaseX = points[points.length - 1]?.[0] ?? 0;
  if (lastBaseX === 0) return defaultOutside;
  const targetSign: 1 | -1 = direction === 'right' ? 1 : -1;
  return lastBaseX * targetSign > 0 ? 1 : -1;
}

/**
 * Erzeugt eine DiagramRoute (relative Yard-Offsets ab Spieler) für einen Spieler
 * basierend auf seiner Seite (Offense/Defense), horizontalen Position (x)
 * sowie optionaler Block-Richtung und Linienstärke.
 */
export function createDiagramRoute(
  templateName: string,
  playerX: number,
  playerSide: PlaySide,
  options?: CreateRouteOptions
): DiagramRoute {
  const outside: 1 | -1 = playerX >= 0 ? 1 : -1;
  // In Offense-relativen Yards bewegt sich die Offense Richtung -y (Downfield),
  // die Defense Richtung +y (ins Offense-Backfield).
  const forward: 1 | -1 = playerSide === 'offense' ? -1 : 1;
  const strokeWidth = clampStrokeWidth(options?.strokeWidth);

  if (ROUTES[templateName]) {
    const def = ROUTES[templateName];
    return {
      name: templateName,
      kind: 'pass',
      ...(def.curved ? { curved: true } : {}),
      ...(strokeWidth !== undefined ? { strokeWidth } : {}),
      points: def.points.map(([out, down]) => [
        Math.round(out * outside * 10) / 10 + 0,
        Math.round(down * forward * 10) / 10 + 0,
      ]),
    };
  }

  const action = FOOTBALL_ACTIONS[templateName];
  if (!action) {
    throw new Error(`Unbekannte Route oder Aktion: "${templateName}"`);
  }

  const horizSign = action.directional
    ? resolveHorizontalSign(action.points, playerX, options?.direction)
    : outside;

  const explicitDir =
    action.directional && options?.direction && options.direction !== 'auto'
      ? options.direction
      : undefined;

  return {
    name: action.name,
    kind: action.kind,
    ...(action.curved ? { curved: true } : {}),
    ...(action.zoneRadius !== undefined ? { zoneRadius: action.zoneRadius } : {}),
    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
    ...(explicitDir ? { direction: explicitDir } : {}),
    points: action.points.map(([out, down]) => [
      Math.round(out * horizSign * 10) / 10 + 0,
      Math.round(down * forward * 10) / 10 + 0,
    ]),
  };
}
