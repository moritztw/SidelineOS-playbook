/**
 * Standard-Passrouten sowie Football-Aktionen (Block, Pull, Motion, Zone).
 * Passrouten-Geometrie portiert aus "obsidian-football-playbook" von Adrián Meléndez (MIT-Lizenz).
 * Quelle: https://github.com/AdrianMelendez/obsidian-football-playbook
 */

import {
  DEFAULT_ROUTE_STROKE_WIDTH,
  MAX_ROUTE_DEPTH_YARDS,
  MAX_ROUTE_STROKE_WIDTH,
  MAX_ZONE_RADIUS_X,
  MAX_ZONE_RADIUS_Y,
  MIN_ROUTE_DEPTH_YARDS,
  MIN_ROUTE_STROKE_WIDTH,
  MIN_ZONE_RADIUS,
  type AnnotationPathKind,
  type AnnotationStrokeStyle,
  type BlockDirection,
  type DiagramPlayer,
  type DiagramRoute,
  type ManCoverageTag,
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
  zoneRadiusY?: number;
  manTag?: ManCoverageTag;
}

export interface PassRouteDef {
  points: [number, number][];
  curved?: boolean;
  /** Standard-Break- bzw. Gesamttiefe in Yards (Issue #7) */
  defaultDepth: number;
  /**
   * 'stem': Punkt [1] ist der Break-Punkt; Folgepunkte behalten ihren exakten Break-Winkel bei.
   * 'scale': Vertikale Komponenten skalieren proportional zur Zieltiefe (Go, Flat, Wheel).
   */
  depthMode: 'stem' | 'scale';
}

/** Standard-Passrouten in Yards: [zur eigenen Seitenlinie, downfield] */
export const ROUTES: Record<string, PassRouteDef> = {
  Go: { points: [[0, 0], [0, 5], [0, 10], [0, 15]], defaultDepth: 15, depthMode: 'scale' },
  Slant: { points: [[0, 0], [0, 3], [-5, 8]], defaultDepth: 3, depthMode: 'stem' },
  Hitch: { points: [[0, 0], [0, 6], [-1, 4.5]], defaultDepth: 6, depthMode: 'stem' },
  Out: { points: [[0, 0], [0, 6], [5, 6]], defaultDepth: 6, depthMode: 'stem' },
  In: { points: [[0, 0], [0, 8], [-7, 8]], defaultDepth: 8, depthMode: 'stem' },
  Curl: { points: [[0, 0], [0, 10], [-1.5, 8.5]], defaultDepth: 10, depthMode: 'stem' },
  Comeback: { points: [[0, 0], [0, 12], [2, 10]], defaultDepth: 12, depthMode: 'stem' },
  Post: { points: [[0, 0], [0, 10], [-5, 15]], defaultDepth: 10, depthMode: 'stem' },
  Corner: { points: [[0, 0], [0, 10], [5, 15]], defaultDepth: 10, depthMode: 'stem' },
  Drag: { points: [[0, 0], [0, 2], [-6, 2.5], [-12, 3]], defaultDepth: 2, depthMode: 'stem' },
  Flat: { points: [[0, 0], [1, 1], [5, 1.5]], defaultDepth: 2, depthMode: 'scale' },
  Wheel: { points: [[0, 0], [4, 1], [6, 3], [6.5, 12]], curved: true, defaultDepth: 12, depthMode: 'scale' },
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
    points: [[0, 0], [-4.5, -0.2], [-9, -0.4]],
  },
  'Orbit Motion': {
    name: 'Orbit Motion',
    labelDe: 'Orbit Motion',
    kind: 'motion',
    side: 'offense',
    directional: true,
    points: [[0, 0], [-3, -2.5], [-7, -3.5], [-11, -1.5]],
    curved: true,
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
  'Man Lock': {
    name: 'Man Lock',
    labelDe: 'Man Lock',
    kind: 'man',
    side: 'defense',
    points: [[0, 0], [0, 5.5]],
    manTag: 'LOCK',
  },
  Bracket: {
    name: 'Bracket',
    labelDe: 'Bracket',
    kind: 'man',
    side: 'defense',
    points: [[0, 0], [3, 5.5]],
    manTag: 'BRACKET',
  },
  'QB Spy': {
    name: 'QB Spy',
    labelDe: 'QB Spy',
    kind: 'man',
    side: 'defense',
    points: [[0, 0], [0, 4]],
    manTag: 'SPY',
  },
};

export const ROUTE_NAMES = Object.keys(ROUTES);

/** Kontext-spezifische Block-Presets für den Offense-Editor (ohne doppeltes Motion-Preset, Issue #9) */
export const OFFENSE_BLOCK_ACTION_KEYS = ['Block', 'Reach Block', 'Pull'] as const;

/** Pre-Snap Motion Presets (verkettbar mit Post-Snap Routen/Blocks, Issue #6) */
export const OFFENSE_MOTION_ACTION_KEYS = ['Jet Motion', 'Orbit Motion'] as const;

/** Kontext-spezifische Zone-/Blitz-Aktionen für den Defense-Editor (Issue #9) */
export const DEFENSE_ACTION_KEYS = ['Blitz', 'Flat Zone', 'Deep Third', 'Hook/Curl'] as const;

/** Man-to-Man Coverage Presets für den Defense-Editor (Issue #10) */
export const DEFENSE_MAN_ACTION_KEYS = ['Man Lock', 'Bracket', 'QB Spy'] as const;

/** Verfügbare Man-to-Man Coverage-Technik-Tags (Issue #10) */
export const MAN_COVERAGE_TAGS: readonly ManCoverageTag[] = ['LOCK', 'BRACKET', 'SPY', 'PRESS', 'MAN'];

/** Schnellauswahl-Tiefen in Yards für Passrouten (Issue #7) */
export const ROUTE_DEPTH_PRESETS = [3, 5, 8, 10, 12, 15] as const;

export function clampStrokeWidth(raw: number | undefined): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.max(MIN_ROUTE_STROKE_WIDTH, Math.min(MAX_ROUTE_STROKE_WIDTH, Math.round(raw * 10) / 10));
  if (Math.abs(clamped - DEFAULT_ROUTE_STROKE_WIDTH) < 0.05) return undefined;
  return clamped;
}

export function clampRouteDepth(raw: number | undefined): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.max(MIN_ROUTE_DEPTH_YARDS, Math.min(MAX_ROUTE_DEPTH_YARDS, Math.round(raw * 2) / 2));
  return clamped;
}

/** Liefert normalisierte X-/Y-Radien einer defensiven Zone in Yards (Issue #4). */
export function getZoneRadii(
  route: Pick<DiagramRoute, 'zoneRadius' | 'zoneRadiusY'> | undefined
): [rx: number, ry: number] {
  const rx =
    typeof route?.zoneRadius === 'number' && Number.isFinite(route.zoneRadius)
      ? Math.max(MIN_ZONE_RADIUS, Math.min(MAX_ZONE_RADIUS_X, Math.round(route.zoneRadius * 2) / 2))
      : 4.5;
  const ry =
    typeof route?.zoneRadiusY === 'number' && Number.isFinite(route.zoneRadiusY)
      ? Math.max(MIN_ZONE_RADIUS, Math.min(MAX_ZONE_RADIUS_Y, Math.round(route.zoneRadiusY * 2) / 2))
      : Math.round(rx * 0.68 * 10) / 10;
  return [rx, ry];
}

export function getDefaultRouteDepth(routeName: string | undefined): number | undefined {
  if (!routeName) return undefined;
  return ROUTES[routeName]?.defaultDepth;
}

/** Übersetzt Yard-Tiefe in typische Football-Steps (Orientierung für Coaches, Issue #7). */
export function depthToStepsHint(depthYards: number): string {
  if (depthYards <= 3.5) return '1–3 Steps';
  if (depthYards <= 6.5) return '3–5 Steps';
  if (depthYards <= 10.5) return '5-Step';
  if (depthYards <= 14.5) return '7-Step';
  return 'Deep';
}

/**
 * Liefert den effektiven Startpunkt für Post-Snap-Routen eines Spielers.
 * Bei vorhandener Pre-Snap Motion (Issue #6) startet die Route exakt am Endpunkt der Motion.
 */
export function getRouteOrigin(player: Pick<DiagramPlayer, 'x' | 'y' | 'preSnapMotion'>): [number, number] {
  const motionPts = player.preSnapMotion?.points;
  if (!motionPts || motionPts.length < 2) {
    return [player.x, player.y];
  }
  const end = motionPts[motionPts.length - 1];
  return [
    Math.round((player.x + end[0]) * 100) / 100 + 0,
    Math.round((player.y + end[1]) * 100) / 100 + 0,
  ];
}

/** Passt die Basis-Punkte einer Standard-Passroute auf eine Zieltiefe (in Yards) an (Issue #7). */
function applyDepthToPassRoute(def: PassRouteDef, targetDepth: number): [number, number][] {
  if (Math.abs(targetDepth - def.defaultDepth) < 0.05) {
    return def.points;
  }

  if (def.depthMode === 'stem' && def.points.length >= 3) {
    const origStemY = def.points[1][1];
    const deltaY = targetDepth - origStemY;
    return def.points.map(([out, down], idx) => {
      if (idx === 0) return [out, down];
      if (idx === 1) return [out, targetDepth];
      return [out, Math.round((down + deltaY) * 10) / 10 + 0];
    });
  }

  const ratio = def.defaultDepth > 0 ? targetDepth / def.defaultDepth : 1;
  return def.points.map(([out, down], idx) => {
    if (idx === 0) return [out, down];
    return [out, Math.round(down * ratio * 10) / 10 + 0];
  });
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
  yd: number,
  depthYards?: number
): [number, number][] {
  const def = ROUTES[route];
  if (!def) {
    throw new Error(`Unbekannte Route: "${route}"`);
  }
  const clampedDepth = clampRouteDepth(depthYards);
  const basePts =
    clampedDepth !== undefined ? applyDepthToPassRoute(def, clampedDepth) : def.points;
  return basePts.map(([out, down]) => [
    Math.round((x + out * outside * yd) * 100) / 100 + 0,
    Math.round((y + down * forward * yd) * 100) / 100 + 0,
  ]);
}

export interface CreateRouteOptions {
  /** Explizite Richtung Links/Rechts für Reach, Pull oder Motion (Issue #8) */
  direction?: BlockDirection;
  /** Individuelle Linienstärke (Issue #15) */
  strokeWidth?: number;
  /** Individuelle Routen-Tiefe / Break-Tiefe in Yards für Standard-Passrouten (Issue #7) */
  depthYards?: number;
  /** Man-Coverage-Tag (Issue #10) */
  manTag?: ManCoverageTag;
  /** Ziel-Spieler-ID bei Man-to-Man Coverage (Issue #10) */
  targetPlayerId?: string;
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
 * Erzeugt eine DiagramRoute (relative Yard-Offsets ab Startpunkt) für einen Spieler
 * basierend auf seiner Seite (Offense/Defense), horizontalen Position (x)
 * sowie optionaler Block-Richtung, Routen-Tiefe, Man-Tag und Linienstärke.
 */
export function createDiagramRoute(
  templateName: string,
  playerX: number,
  playerSide: PlaySide,
  options?: CreateRouteOptions
): DiagramRoute {
  const outside: 1 | -1 = playerX >= 0 ? 1 : -1;
  // In Offense-relativen Yards bewegen sich Offense & Special Teams Richtung -y (Downfield),
  // die Defense Richtung +y (ins Offense-Backfield).
  const forward: 1 | -1 = playerSide === 'defense' ? 1 : -1;
  const strokeWidth = clampStrokeWidth(options?.strokeWidth);

  if (ROUTES[templateName]) {
    const def = ROUTES[templateName];
    const requestedDepth = clampRouteDepth(options?.depthYards);
    const effectiveDepth = requestedDepth ?? def.defaultDepth;
    const isCustomDepth = Math.abs(effectiveDepth - def.defaultDepth) >= 0.05;
    const basePts = applyDepthToPassRoute(def, effectiveDepth);

    return {
      name: templateName,
      kind: 'pass',
      ...(def.curved ? { curved: true } : {}),
      ...(strokeWidth !== undefined ? { strokeWidth } : {}),
      ...(isCustomDepth ? { depthYards: effectiveDepth } : {}),
      points: basePts.map(([out, down]) => [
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

  const effectiveManTag = action.kind === 'man' ? (options?.manTag ?? action.manTag ?? 'MAN') : undefined;

  return {
    name: action.name,
    kind: action.kind,
    ...(action.curved ? { curved: true } : {}),
    ...(action.zoneRadius !== undefined ? { zoneRadius: action.zoneRadius } : {}),
    ...(action.zoneRadiusY !== undefined ? { zoneRadiusY: action.zoneRadiusY } : {}),
    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
    ...(explicitDir ? { direction: explicitDir } : {}),
    ...(effectiveManTag ? { manTag: effectiveManTag } : {}),
    ...(options?.targetPlayerId ? { targetPlayerId: options.targetPlayerId } : {}),
    points: action.points.map(([out, down]) => [
      Math.round(out * horizSign * 10) / 10 + 0,
      Math.round(down * forward * 10) / 10 + 0,
    ]),
  };
}

export interface BranchTemplateSpec {
  kind: AnnotationPathKind;
  points: [number, number][];
  strokeStyle?: AnnotationStrokeStyle;
  curved?: boolean;
}

/**
 * Erzeugt eine verankerte Abzweigung (absolute Yard-Koordinaten) aus einer Standard-Route oder Aktion
 * direkt ab einem gewählten Gelenkpunkt `(originX, originY)`.
 * - Option 1A (Direkt-Break): Bei Stem+Break-Passrouten entfällt der doppelte einleitende Stem,
 *   sodass der Break (z. B. Out, Post, Corner, Slant, Curl) unmittelbar am Gelenk startet.
 * - Option 3A (Einheitlicher Stil): Übernimmt exakt den Stil der jeweiligen Aktion (Pfeil / T-Linie / gestrichelt).
 */
export function createBranchFromTemplate(
  templateName: string,
  originX: number,
  originY: number,
  side: PlaySide,
  options?: CreateRouteOptions
): BranchTemplateSpec {
  const route = createDiagramRoute(templateName, originX, side, options);
  const passDef = ROUTES[templateName];

  let relPts = route.points;
  if (passDef?.depthMode === 'stem' && route.points.length >= 3) {
    const [stemX, stemY] = route.points[1];
    relPts = route.points
      .slice(1)
      .map(([dx, dy]): [number, number] => [
        Math.round((dx - stemX) * 10) / 10 + 0,
        Math.round((dy - stemY) * 10) / 10 + 0,
      ]);
  }

  const absPoints: [number, number][] = relPts.map(([dx, dy]) => [
    Math.round((originX + dx) * 100) / 100 + 0,
    Math.round((originY + dy) * 100) / 100 + 0,
  ]);

  const kind: AnnotationPathKind = route.kind === 'block' ? 'tbar' : 'arrow';
  const strokeStyle: AnnotationStrokeStyle | undefined =
    route.kind === 'motion' || route.kind === 'man' || route.kind === 'zone' ? 'dashed' : undefined;

  return {
    kind,
    points: absPoints,
    ...(strokeStyle ? { strokeStyle } : {}),
    ...(route.curved ? { curved: true } : {}),
  };
}
