/**
 * Standard-Passrouten sowie Football-Aktionen (Block, Pull, Motion, Zone).
 * Passrouten-Geometrie portiert aus "obsidian-football-playbook" von Adrián Meléndez (MIT-Lizenz).
 * Quelle: https://github.com/AdrianMelendez/obsidian-football-playbook
 */

import type { DiagramRoute, PlaySide, RouteKind } from './types.ts';

export interface RouteTemplate {
  name: string;
  labelDe: string;
  kind: RouteKind;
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
    labelDe: 'Block',
    kind: 'block',
    points: [[0, 0], [0, 2.2]],
  },
  'Reach Block': {
    name: 'Reach Block',
    labelDe: 'Reach',
    kind: 'block',
    points: [[0, 0], [1.8, 1.8]],
  },
  Pull: {
    name: 'Pull',
    labelDe: 'Pull',
    kind: 'block',
    points: [[0, 0], [0, -1.5], [-4.5, -1.2], [-5.5, 2.5]],
    curved: true,
  },
  'Jet Motion': {
    name: 'Jet Motion',
    labelDe: 'Motion',
    kind: 'motion',
    points: [[0, 0], [-9, -0.4]],
  },
  'Blitz': {
    name: 'Blitz',
    labelDe: 'Blitz',
    kind: 'pass',
    points: [[0, 0], [-1.5, 6]],
  },
  'Flat Zone': {
    name: 'Flat Zone',
    labelDe: 'Flat Zone',
    kind: 'zone',
    points: [[0, 0], [5, -1]],
    zoneRadius: 4.5,
  },
  'Deep Third': {
    name: 'Deep Third',
    labelDe: 'Deep 1/3',
    kind: 'zone',
    points: [[0, 0], [0, -6]],
    zoneRadius: 6,
  },
  'Hook/Curl': {
    name: 'Hook/Curl',
    labelDe: 'Hook/Curl',
    kind: 'zone',
    points: [[0, 0], [-2, -3.5]],
    zoneRadius: 4.5,
  },
};

export const ROUTE_NAMES = Object.keys(ROUTES);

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

/**
 * Erzeugt eine DiagramRoute (relative Yard-Offsets ab Spieler) für einen Spieler
 * basierend auf seiner Seite (Offense/Defense) und horizontalen Position (x).
 */
export function createDiagramRoute(
  templateName: string,
  playerX: number,
  playerSide: PlaySide
): DiagramRoute {
  const outside: 1 | -1 = playerX >= 0 ? 1 : -1;
  // In Offense-relativen Yards bewegt sich die Offense Richtung -y (Downfield),
  // die Defense Richtung +y (ins Offense-Backfield).
  const forward: 1 | -1 = playerSide === 'offense' ? -1 : 1;

  if (ROUTES[templateName]) {
    const def = ROUTES[templateName];
    return {
      name: templateName,
      kind: 'pass',
      curved: def.curved,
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

  return {
    name: action.name,
    kind: action.kind,
    curved: action.curved,
    zoneRadius: action.zoneRadius,
    points: action.points.map(([out, down]) => [
      Math.round(out * outside * 10) / 10 + 0,
      Math.round(down * forward * 10) / 10 + 0,
    ]),
  };
}
