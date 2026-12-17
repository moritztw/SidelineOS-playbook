/**
 * Zentrale Datenmodelle für das SidelineOS Playbook Plugin (SDK v3.0).
 * Koordinatensystem in Offense-relativen Yards:
 * - x = 0 ist Feldmitte (+x = rechts aus Sicht der Offense)
 * - y = 0 ist die Line of Scrimmage (+y = Offense-Backfield, -y = Downfield/Defense)
 */

import type {
  AnnotationAnchor,
  AnnotationKind,
  AnnotationPathKind,
  AnnotationShapeKind,
  AnnotationStrokeStyle,
  DiagramAnnotation,
  EquipmentAnnotation,
  EquipmentKind,
} from './annotations.ts';
import type { BoardBlock, BoardBlockKind } from './blocks.ts';

export type {
  AnnotationAnchor,
  AnnotationKind,
  AnnotationPathKind,
  AnnotationShapeKind,
  AnnotationStrokeStyle,
  BoardBlock,
  BoardBlockKind,
  DiagramAnnotation,
  EquipmentAnnotation,
  EquipmentKind,
};

export type PlayFormatKey = '11-man tackle' | '9-man tackle' | '5v5 flag';
export type PlaySide = 'offense' | 'defense' | 'special_teams';
export type PlayUnit = 'OFFENSE' | 'DEFENSE' | 'SPECIAL_TEAMS';
export type BallHash = 'left' | 'middle' | 'right';
export type RouteKind = 'pass' | 'block' | 'motion' | 'zone' | 'man';
export type BlockDirection = 'auto' | 'left' | 'right';
export type ManCoverageTag = 'MAN' | 'LOCK' | 'BRACKET' | 'SPY' | 'PRESS';
export type FieldZoneMode = 'open' | 'redzone' | 'goalline';

export const DEFAULT_ROUTE_STROKE_WIDTH = 2.4;
export const MIN_ROUTE_STROKE_WIDTH = 1.5;
export const MAX_ROUTE_STROKE_WIDTH = 5.0;

export const MIN_ROUTE_DEPTH_YARDS = 1;
export const MAX_ROUTE_DEPTH_YARDS = 25;

export const MIN_ZONE_RADIUS = 1.5;
export const MAX_ZONE_RADIUS_X = 18;
export const MAX_ZONE_RADIUS_Y = 14;
export const ENDZONE_DEPTH_YARDS = 10;

export const PLAY_FILE_SCHEMA = 'sidelineos-play/v1';
export const PLAY_FILE_SCHEMA_V2 = 'sidelineos-play/v2';

export type PlayerTuple = [label: string, x: number, depth: number];
export type FormationMap = Record<string, PlayerTuple[]>;

export interface FormatDefinition {
  key: PlayFormatKey;
  labelDe: string;
  labelEn: string;
  players: number;
  /** Feldbreite in Yards */
  width: number;
  /** Spielfeldlänge zwischen den beiden Goallines in Yards (100 Tackle, 50 Flag) */
  fieldLengthYards: number;
  /** Tiefe jeder Endzone in Yards (10 yd je Ende) */
  endzoneYards: number;
  /** Abstand der Hashmarks von der Feldmitte in Yards (optional bei Flag) */
  hash?: number;
  offense: FormationMap;
  defense: FormationMap;
  special_teams: FormationMap;
}

export interface DiagramRoute {
  /** Relative Wegpunkte in Offense-Yards ab Startpunkt: [[0,0], [dx, dy], ...] */
  points: [number, number][];
  kind: RouteKind;
  name?: string;
  curved?: boolean;
  /** Optionaler horizontaler Radius in Yards bei Zone-Coverage (Issue #4) */
  zoneRadius?: number;
  /** Optionaler vertikaler Radius in Yards bei Zone-Coverage (Issue #4) */
  zoneRadiusY?: number;
  /** Optionale individuelle Linienstärke in SVG-Einheiten (1.5 bis 5.0, Default 2.4) */
  strokeWidth?: number;
  /** Optionale explizite Block-/Motion-Richtung für Reach/Pull/Motion (Issue #8) */
  direction?: 'left' | 'right';
  /** Optionale benutzerdefinierte Routen-Tiefe / Break-Tiefe in Yards (Issue #7) */
  depthYards?: number;
  /** Man-to-Man Coverage-Technik-Tag (LOCK, BRACKET, SPY, PRESS, MAN) (Issue #10) */
  manTag?: ManCoverageTag;
  /** Optionale Spieler-ID des gedeckten Gegenspielers bei Man-to-Man-Coverage (Issue #10) */
  targetPlayerId?: string;
}

export interface DiagramPlayer {
  id: string;
  label: string;
  /** Eindeutiger Positionsname für Assignment-Tabelle (z. B. "T left") */
  assignmentKey: string;
  side: PlaySide;
  /** x in Yards von der Feldmitte */
  x: number;
  /** y in Yards von der Line of Scrimmage (+ = Offense/ST-Seite, - = Defense/Gegner-Seite) */
  y: number;
  /** Optionale Ausrichtung / Blickrichtung in Grad (-180 bis 180, 0 = Richtung LOS) (Issue #3) */
  rotation?: number;
  /** Optionale Pre-Snap Motion, verkettbar mit anschließender Post-Snap Route/Block (Issue #6) */
  preSnapMotion?: DiagramRoute;
  /** Post-Snap Route, Block, Zone, Man-Coverage oder (Legacy) alleinige Motion */
  route?: DiagramRoute;
}

export interface PlayDiagram {
  format: PlayFormatKey;
  /** Optionale Spielfeld-/Surface-Kennung (z. B. football-11, drill-grid, soccer-full, soccer-half) */
  surfaceId?: string;
  /** Welche Seite unten im Diagramm dargestellt wird (Offense, Defense oder Special Teams) */
  primarySide: PlaySide;
  ballHash: BallHash;
  /** Optional eingeblendete Gegner-Formation (abgeblendet dargestellt) */
  opposingFormation?: string;
  /** Spielfeld-Ausschnitt: Offenes Feld, Redzone oder Goalline (Legacy/Schnellpreset, Issue #11) */
  fieldZone?: FieldZoneMode;
  /** Abstand der Line of Scrimmage zur gegnerischen Goalline in Yards bei Redzone/Goalline (1–25 yd, Legacy) */
  yardLine?: number;
  /** Reale LOS-Position auf dem Spielfeld in Yards ab eigener Goalline (1–99 bei 100-yd-Feld, 1–49 bei 50-yd Flag, Issue #23) */
  losYardLine?: number;
  /** Sichtbare vertikale Spielfeld-Tiefe in Yards (Default 28 yd, vergrößerbar bis Gesamtfeld 120 yd / 70 yd, Issue #21 & #23) */
  fieldSpanYards?: number;
  /** Spiegelt die Darstellung vertikal an der Line of Scrimmage (y = 0) */
  flipVertical?: boolean;
  /** Vertikaler Ausschnitts-Versatz der Sicht in Yards (geclampt auf reale Feldgrenzen) */
  viewOffsetY?: number;
  players: DiagramPlayer[];
  /** Sportart-unabhängige Grafik-Annotationen (Pfeil, Linie, T-Linie, Text, Nr.-Badge, Formen, Equipment) */
  annotations?: DiagramAnnotation[];
}

export interface PlayAssignment {
  playerId: string;
  position: string;
  text: string;
}

export type PlaybookScopeType = 'user' | 'space';
export type PlaybookVisibility = 'private' | 'public_profile' | 'shared_users';
export type BookType = 'playbook' | 'drillbook' | 'tactics';
export type SportId = 'football' | 'soccer' | 'universal';

export interface WorkspaceTarget {
  scopeType: PlaybookScopeType;
  scopeId: string;
  label: string;
  spaceKind?: string;
  depth?: number;
  isCurrent: boolean;
  canWrite: boolean;
}

export interface PlaybookRecord {
  id: string;
  teamId: string;
  scopeType?: PlaybookScopeType;
  scopeId?: string;
  season: string;
  name: string;
  bookType?: BookType;
  sport?: SportId;
  defaultSurface?: string;
  format: PlayFormatKey;
  unit: PlayUnit;
  description: string;
  visibility?: PlaybookVisibility;
  sharedWith?: string[];
  clonedFromId?: string | null;
  ownerUsername?: string;
  playCount?: number;
  storageKey?: string | null;
  contentSha256?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FormationRecord {
  id: string;
  teamId?: string;
  scopeType?: PlaybookScopeType;
  scopeId?: string;
  format: PlayFormatKey;
  side: PlaySide;
  name: string;
  players: PlayerTuple[];
  isBuiltIn: boolean;
  storageKey?: string | null;
  contentSha256?: string | null;
  createdBy?: string;
  updatedAt?: string;
}

export interface PlayRecord {
  id: string;
  playbookId: string;
  teamId: string;
  scopeType?: PlaybookScopeType;
  scopeId?: string;
  season: string;
  name: string;
  side: PlaySide;
  formationName: string;
  playType?: string;
  ballHash: BallHash;
  tags: string[];
  diagram: PlayDiagram;
  notes: string;
  assignments: PlayAssignment[];
  /** Optionale modulare Text-Blöcke (Freitext, Tabelle, Live-Assignments, Checkliste, Steckbrief) */
  blocks?: BoardBlock[];
  /** Spielfeld-/Surface-Kennung (Standard: football-11 / football-9 / football-flag) */
  surfaceId?: string;
  storageKey?: string | null;
  contentSha256?: string | null;
  storageSyncedAt?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const PLAYBOOK_BUNDLE_TYPE = 'sidelineos-football-playbook';
export const PLAYBOOK_BUNDLE_VERSION = 1;

export interface PlaybookExportBundle {
  type: typeof PLAYBOOK_BUNDLE_TYPE;
  version: typeof PLAYBOOK_BUNDLE_VERSION;
  exportedAt: string;
  playbook: {
    name: string;
    bookType?: BookType;
    sport?: SportId;
    defaultSurface?: string;
    format: PlayFormatKey;
    unit: PlayUnit;
    description: string;
  };
  customFormations: Array<{
    side: PlaySide;
    name: string;
    players: PlayerTuple[];
  }>;
  plays: Array<{
    name: string;
    side: PlaySide;
    formationName: string;
    playType?: string;
    ballHash: BallHash;
    tags: string[];
    diagram: PlayDiagram;
    notes: string;
    assignments: PlayAssignment[];
    blocks?: BoardBlock[];
    surfaceId?: string;
  }>;
}
