/**
 * Multi-Sport- & Surface-Registry (Paket 4) für SidelineOS Playbook / Drillbook / Taktiktafel.
 * Zentrale Quelle der Wahrheit für:
 * - Buch-Typen (`playbook`, `drillbook`, `tactics`)
 * - Sport-Packs (`football`, `drillbook`, `soccer` als Architekturbeweis)
 * - Spielfeld-Surfaces (`football-11`, `football-9`, `football-flag`, `drill-grid`, `soccer-half`, `soccer-full`)
 * - Drillbook-Equipment (`cone`, `ball`, `dummy`, `goal`, `fieldgoal`, `bags`)
 * - Fußball-Basisformationen & Drill-Vorlagen
 */

import type { DiagramAnnotation, EquipmentKind } from './annotations.ts';
import { createDefaultBlock, type BoardBlock } from './blocks.ts';
import type {
  BookType,
  DiagramPlayer,
  PlayAssignment,
  PlayDiagram,
  PlayFormatKey,
  PlayerTuple,
  SportId,
} from './types.ts';

export type SportPackId = 'football' | 'drillbook' | 'soccer';
export type SurfaceId =
  | 'football-11'
  | 'football-9'
  | 'football-flag'
  | 'drill-grid'
  | 'soccer-half'
  | 'soccer-full';
export type SurfaceRendererKind = 'football' | 'drill_grid' | 'soccer_half' | 'soccer_full';

export interface SurfaceDefinition {
  id: SurfaceId;
  renderer: SurfaceRendererKind;
  sport: SportId;
  defaultPack: SportPackId;
  labelDe: string;
  labelEn: string;
  /** Breite in logischen Koordinaten-Einheiten (Yards) */
  width: number;
  /** Vertikale Gesamt-Tiefe (Standard-Ausschnitt) */
  defaultSpan: number;
  /** Oberste zulässige Y-Koordinate */
  minY: number;
  /** Unterste zulässige Y-Koordinate */
  maxY: number;
  /** Standard-Football-Format als Fallback für DB-Schema-Kompatibilität */
  compatFormat: PlayFormatKey;
}

export interface EquipmentToolSpec {
  kind: EquipmentKind;
  labelDe: string;
  labelEn: string;
  defaultColor: string;
}

export const BOOK_TYPES: ReadonlyArray<{
  id: BookType;
  labelDe: string;
  labelEn: string;
}> = [
  { id: 'playbook', labelDe: 'Playbook', labelEn: 'Playbook' },
  { id: 'drillbook', labelDe: 'Drillbook', labelEn: 'Drillbook' },
  { id: 'tactics', labelDe: 'Taktikbuch', labelEn: 'Tactics Book' },
];

export const SPORT_OPTIONS: ReadonlyArray<{
  id: SportId;
  labelDe: string;
  labelEn: string;
}> = [
  { id: 'football', labelDe: 'American Football', labelEn: 'American Football' },
  { id: 'soccer', labelDe: 'Fußball', labelEn: 'Soccer' },
  { id: 'universal', labelDe: 'Allgemein / Drillbook', labelEn: 'Universal / Drillbook' },
];

export const SPORT_PACK_TABS: ReadonlyArray<{
  id: SportPackId;
  labelDe: string;
  labelEn: string;
}> = [
  { id: 'football', labelDe: 'Football', labelEn: 'Football' },
  { id: 'drillbook', labelDe: 'Drillbook', labelEn: 'Drillbook' },
  { id: 'soccer', labelDe: 'Fußball', labelEn: 'Soccer' },
];

export const SURFACES: Record<SurfaceId, SurfaceDefinition> = {
  'football-11': {
    id: 'football-11',
    renderer: 'football',
    sport: 'football',
    defaultPack: 'football',
    labelDe: 'Football 11v11',
    labelEn: 'Football 11v11',
    width: 53.3,
    defaultSpan: 28,
    minY: -75,
    maxY: 45,
    compatFormat: '11-man tackle',
  },
  'football-9': {
    id: 'football-9',
    renderer: 'football',
    sport: 'football',
    defaultPack: 'football',
    labelDe: 'Football 9v9',
    labelEn: 'Football 9v9',
    width: 53.3,
    defaultSpan: 28,
    minY: -75,
    maxY: 45,
    compatFormat: '9-man tackle',
  },
  'football-flag': {
    id: 'football-flag',
    renderer: 'football',
    sport: 'football',
    defaultPack: 'football',
    labelDe: 'Flag Football 5v5',
    labelEn: 'Flag Football 5v5',
    width: 25,
    defaultSpan: 28,
    minY: -45,
    maxY: 25,
    compatFormat: '5v5 flag',
  },
  'drill-grid': {
    id: 'drill-grid',
    renderer: 'drill_grid',
    sport: 'universal',
    defaultPack: 'drillbook',
    labelDe: 'Drill-Feld (Raster)',
    labelEn: 'Drill Pitch (Grid)',
    width: 40,
    defaultSpan: 28,
    minY: -14,
    maxY: 14,
    compatFormat: '11-man tackle',
  },
  'soccer-half': {
    id: 'soccer-half',
    renderer: 'soccer_half',
    sport: 'soccer',
    defaultPack: 'soccer',
    labelDe: 'Fußball Halbfeld',
    labelEn: 'Soccer Half Pitch',
    width: 46,
    defaultSpan: 36,
    minY: -18,
    maxY: 18,
    compatFormat: '11-man tackle',
  },
  'soccer-full': {
    id: 'soccer-full',
    renderer: 'soccer_full',
    sport: 'soccer',
    defaultPack: 'soccer',
    labelDe: 'Fußball Gesamtfeld',
    labelEn: 'Soccer Full Pitch',
    width: 46,
    defaultSpan: 64,
    minY: -32,
    maxY: 32,
    compatFormat: '11-man tackle',
  },
};

export const SURFACE_LIST: ReadonlyArray<SurfaceDefinition> = Object.values(SURFACES);

/** Die 6 Drillbook-Werkzeuge (Hütchen, Ball, Dummy, Tor, Fieldgoal, Bags). */
export const DRILL_EQUIPMENT_ITEMS: ReadonlyArray<EquipmentToolSpec> = [
  { kind: 'cone', labelDe: 'Hütchen', labelEn: 'Cone', defaultColor: '#f97316' },
  { kind: 'ball', labelDe: 'Ball', labelEn: 'Ball', defaultColor: '#92400e' },
  { kind: 'dummy', labelDe: 'Dummy', labelEn: 'Dummy', defaultColor: '#38bdf8' },
  { kind: 'goal', labelDe: 'Tor', labelEn: 'Goal', defaultColor: '#ffffff' },
  { kind: 'fieldgoal', labelDe: 'Fieldgoal', labelEn: 'Fieldgoal', defaultColor: '#facc15' },
  { kind: 'bags', labelDe: 'Bags', labelEn: 'Bags', defaultColor: '#ef4444' },
];

/** Fußball-Basisformationen (Architekturbeweis Multi-Sport). Koordinaten für Halbfeld (-18..18) & Gesamtfeld (-32..32). */
export const SOCCER_FORMATIONS: Record<
  string,
  {
    labelDe: string;
    labelEn: string;
    defaultSurface: 'soccer-half' | 'soccer-full';
    players: PlayerTuple[];
  }
> = {
  '4-3-3 (11v11)': {
    labelDe: '4-3-3 (11v11)',
    labelEn: '4-3-3 (11v11)',
    defaultSurface: 'soccer-full',
    players: [
      ['TW', 0, 27],
      ['LV', -15, 19],
      ['IV', -5.5, 20.5],
      ['IV', 5.5, 20.5],
      ['RV', 15, 19],
      ['DM', 0, 11.5],
      ['ZM', -8.5, 6.5],
      ['ZM', 8.5, 6.5],
      ['LA', -14.5, -5.5],
      ['ST', 0, -9.5],
      ['RA', 14.5, -5.5],
    ],
  },
  '4-4-2 (11v11)': {
    labelDe: '4-4-2 (11v11)',
    labelEn: '4-4-2 (11v11)',
    defaultSurface: 'soccer-full',
    players: [
      ['TW', 0, 27],
      ['LV', -15, 19],
      ['IV', -5.5, 20.5],
      ['IV', 5.5, 20.5],
      ['RV', 15, 19],
      ['LM', -15, 7],
      ['ZM', -5.5, 8.5],
      ['ZM', 5.5, 8.5],
      ['RM', 15, 7],
      ['ST', -5.5, -6.5],
      ['ST', 5.5, -6.5],
    ],
  },
  '3-5-2 (11v11)': {
    labelDe: '3-5-2 (11v11)',
    labelEn: '3-5-2 (11v11)',
    defaultSurface: 'soccer-full',
    players: [
      ['TW', 0, 27],
      ['IV', -10.5, 20],
      ['IV', 0, 21],
      ['IV', 10.5, 20],
      ['LAV', -16.5, 8],
      ['DM', 0, 12],
      ['ZM', -7, 5.5],
      ['ZM', 7, 5.5],
      ['RAV', 16.5, 8],
      ['ST', -5.5, -7.5],
      ['ST', 5.5, -7.5],
    ],
  },
  '2-3-1 (7v7)': {
    labelDe: '2-3-1 (7v7 Halbfeld)',
    labelEn: '2-3-1 (7v7 Half)',
    defaultSurface: 'soccer-half',
    players: [
      ['TW', 0, 14.5],
      ['LV', -8.5, 9.5],
      ['RV', 8.5, 9.5],
      ['LM', -13, 2.5],
      ['ZM', 0, 3.5],
      ['RM', 13, 2.5],
      ['ST', 0, -5.5],
    ],
  },
};

export const SOCCER_FORMATION_KEYS = Object.keys(SOCCER_FORMATIONS);

const VALID_BOOK_TYPE_SET = new Set<BookType>(['playbook', 'drillbook', 'tactics']);
const VALID_SPORT_SET = new Set<SportId>(['football', 'soccer', 'universal']);
const VALID_SURFACE_SET = new Set<SurfaceId>(Object.keys(SURFACES) as SurfaceId[]);

export function normalizeBookType(raw: unknown): BookType {
  return VALID_BOOK_TYPE_SET.has(raw as BookType) ? (raw as BookType) : 'playbook';
}

export function normalizeSportId(raw: unknown): SportId {
  return VALID_SPORT_SET.has(raw as SportId) ? (raw as SportId) : 'football';
}

export function isValidSurfaceId(raw: unknown): raw is SurfaceId {
  return typeof raw === 'string' && VALID_SURFACE_SET.has(raw as SurfaceId);
}

export function surfaceForFootballFormat(format: PlayFormatKey): SurfaceId {
  if (format === '5v5 flag') return 'football-flag';
  if (format === '9-man tackle') return 'football-9';
  return 'football-11';
}

export function defaultSurfaceForBook(
  sport: SportId,
  bookType: BookType,
  format: PlayFormatKey = '11-man tackle'
): SurfaceId {
  if (sport === 'soccer') {
    return bookType === 'drillbook' ? 'soccer-half' : 'soccer-full';
  }
  if (sport === 'universal' || bookType === 'drillbook') {
    return sport === 'football' ? surfaceForFootballFormat(format) : 'drill-grid';
  }
  return surfaceForFootballFormat(format);
}

/** Löst eine Surface-Kennung robust auf (inkl. Legacy-Fallbacks auf Football-Format). */
export function resolveSurface(
  surfaceId: string | undefined | null,
  fallbackFormat: PlayFormatKey = '11-man tackle'
): SurfaceDefinition {
  if (surfaceId && isValidSurfaceId(surfaceId)) {
    return SURFACES[surfaceId];
  }
  // Legacy-Alias-Erkennung (z. B. "football:5v5-flag")
  if (typeof surfaceId === 'string') {
    const low = surfaceId.toLowerCase();
    if (low.includes('soccer') && low.includes('half')) return SURFACES['soccer-half'];
    if (low.includes('soccer')) return SURFACES['soccer-full'];
    if (low.includes('drill')) return SURFACES['drill-grid'];
    if (low.includes('flag')) return SURFACES['football-flag'];
    if (low.includes('9')) return SURFACES['football-9'];
  }
  return SURFACES[surfaceForFootballFormat(fallbackFormat)];
}

/** Ermittelt den passenden Standard-Werkzeug-Pack anhand von Surface und Buch-Typ. */
export function resolveDefaultSportPack(
  surfaceId: string | undefined | null,
  bookType?: BookType
): SportPackId {
  if (bookType === 'drillbook') return 'drillbook';
  const surf = resolveSurface(surfaceId);
  return surf.defaultPack;
}

export function bookTypeLabel(bookType: BookType | undefined, locale?: string): string {
  const norm = normalizeBookType(bookType);
  const found = BOOK_TYPES.find((b) => b.id === norm);
  return locale === 'en' ? (found?.labelEn ?? 'Playbook') : (found?.labelDe ?? 'Playbook');
}

export function sportLabel(sport: SportId | undefined, locale?: string): string {
  const norm = normalizeSportId(sport);
  const found = SPORT_OPTIONS.find((s) => s.id === norm);
  return locale === 'en' ? (found?.labelEn ?? 'American Football') : (found?.labelDe ?? 'American Football');
}

export function isNonFootballSurface(surfaceId: string | undefined | null): boolean {
  const surf = resolveSurface(surfaceId);
  return surf.renderer !== 'football';
}

/** Baut eindeutige Spieler- & Assignment-Listen aus einem Tuple-Array (für Fußball / Drillbook). */
export function buildPlayersFromTuples(
  tuples: readonly PlayerTuple[],
  prefix = 's'
): { players: DiagramPlayer[]; assignments: PlayAssignment[] } {
  const counts = new Map<string, number>();
  for (const [label] of tuples) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const players: DiagramPlayer[] = [];
  const assignments: PlayAssignment[] = [];

  for (let i = 0; i < tuples.length; i += 1) {
    const [label, x, y] = tuples[i];
    const total = counts.get(label) ?? 1;
    const idx = (seen.get(label) ?? 0) + 1;
    seen.set(label, idx);
    const assignmentKey = total > 1 ? `${label} ${idx}` : label;
    const id = `${prefix}-${i + 1}`;
    players.push({
      id,
      label,
      assignmentKey,
      side: 'offense',
      x,
      y,
    });
    assignments.push({
      playerId: id,
      position: assignmentKey,
      text: '',
    });
  }
  return { players, assignments };
}

/** Erstellt ein Start-Diagramm für Fußball-Formationen oder Drillbook-Vorlagen. */
export function buildNonFootballDiagram(params: {
  surfaceId: SurfaceId;
  formationName?: string;
  formatFallback?: PlayFormatKey;
}): { diagram: PlayDiagram; assignments: PlayAssignment[]; formationName: string } {
  const surf = SURFACES[params.surfaceId];
  const format = params.formatFallback ?? surf.compatFormat;

  if (surf.renderer === 'soccer_full' || surf.renderer === 'soccer_half') {
    const chosenKey =
      params.formationName && SOCCER_FORMATIONS[params.formationName]
        ? params.formationName
        : surf.renderer === 'soccer_half'
          ? '2-3-1 (7v7)'
          : '4-3-3 (11v11)';
    const tpl = SOCCER_FORMATIONS[chosenKey];
    // Bei Halbfeld-Darstellung einer 11v11-Formation skaliere Y sanft in [-15, +15]
    const tuples: PlayerTuple[] =
      surf.renderer === 'soccer_half' && tpl.defaultSurface === 'soccer-full'
        ? tpl.players.map(([lbl, x, y]) => [lbl, x, Math.round(y * 0.52 * 2) / 2])
        : tpl.players;
    const { players, assignments } = buildPlayersFromTuples(tuples, 'soc');
    return {
      formationName: chosenKey,
      assignments,
      diagram: {
        format,
        surfaceId: params.surfaceId,
        primarySide: 'offense',
        ballHash: 'middle',
        players,
      },
    };
  }

  // Drillbook-Startlayout (Drill-Raster mit Beispiel-Hütchen + Ball + Start-Spieler)
  const { players, assignments } = buildPlayersFromTuples(
    [
      ['P1', -8, 6],
      ['P2', 8, 6],
    ],
    'drl'
  );
  const starterAnnotations: DiagramAnnotation[] = [
    { id: 'eq_cone_1', kind: 'equipment', equipment: 'cone', x: -8, y: -4 },
    { id: 'eq_cone_2', kind: 'equipment', equipment: 'cone', x: 8, y: -4 },
    { id: 'eq_ball_1', kind: 'equipment', equipment: 'ball', x: 0, y: 6 },
  ];
  return {
    formationName: params.formationName || 'Drill-Station',
    assignments,
    diagram: {
      format,
      surfaceId: params.surfaceId,
      primarySide: 'offense',
      ballHash: 'middle',
      players,
      annotations: starterAnnotations,
    },
  };
}

/** Standard-Textmodule je Buch-Typ (Playbook vs. Drillbook vs. Taktikbuch). */
export function buildDefaultBlocksForBook(
  bookType: BookType | undefined,
  sport: SportId | undefined,
  locale: 'de' | 'en' = 'de'
): BoardBlock[] {
  const bt = normalizeBookType(bookType);
  const sp = normalizeSportId(sport);
  if (bt === 'drillbook') {
    const meta = createDefaultBlock('meta', locale);
    const checklist = createDefaultBlock('checklist', locale);
    const richtext = createDefaultBlock('richtext', locale);
    if (meta.kind === 'meta') {
      meta.title = locale === 'en' ? 'Drill Overview' : 'Drill-Steckbrief';
      meta.entries =
        locale === 'en'
          ? [
              { key: 'Duration', value: '10 min' },
              { key: 'Group size', value: '6–12 players' },
              { key: 'Focus', value: 'Footwork / Technique' },
            ]
          : [
              { key: 'Dauer', value: '10 Min.' },
              { key: 'Gruppengröße', value: '6–12 Spieler' },
              { key: 'Schwerpunkt', value: 'Technik / Fußarbeit' },
            ];
    }
    if (checklist.kind === 'checklist') {
      checklist.title = locale === 'en' ? 'Equipment & Setup' : 'Material & Aufbau';
      checklist.items =
        locale === 'en'
          ? [
              { id: 'chk_1', text: '4 cones', done: false },
              { id: 'chk_2', text: '2 balls', done: false },
            ]
          : [
              { id: 'chk_1', text: '4 Hütchen', done: false },
              { id: 'chk_2', text: '2 Bälle', done: false },
            ];
    }
    if (richtext.kind === 'richtext') {
      richtext.title = locale === 'en' ? 'Execution & Coaching Points' : 'Ablauf & Coaching-Punkte';
    }
    return [meta, checklist, richtext];
  }

  if (sp === 'soccer' || bt === 'tactics') {
    const assignments = createDefaultBlock('assignments', locale);
    const richtext = createDefaultBlock('richtext', locale);
    if (richtext.kind === 'richtext') {
      richtext.title = locale === 'en' ? 'Tactical Notes' : 'Spielidee & Coaching-Punkte';
    }
    return [assignments, richtext];
  }

  return [createDefaultBlock('football_meta', locale), createDefaultBlock('assignments', locale)];
}
