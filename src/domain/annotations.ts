/**
 * Sportart-unabhängige Grafik-Annotationen für alle Playbooks, Drillbooks & Taktiktafeln.
 * Unterstützt:
 * - Linien/Pfade: Pfeil (`arrow`), Linie (`line`), T-Linie (`tbar`) — jeweils solid / dashed / wavy
 * - Elemente: Frei platzierbares Text-Label (`text`), Nummerierungs-Badge (`badge`)
 * - Formen: Rechteck (`rect`), Dreieck (`triangle`), Ellipse (`ellipse`)
 * Koordinaten liegen im selben Offense-relativen Yard-System wie `PlayDiagram.players`.
 */

export type AnnotationStrokeStyle = 'solid' | 'dashed' | 'wavy';
export type AnnotationPathKind = 'arrow' | 'line' | 'tbar';
export type AnnotationShapeKind = 'rect' | 'triangle' | 'ellipse';
export type EquipmentKind = 'cone' | 'ball' | 'dummy' | 'goal' | 'fieldgoal' | 'bags';
export type AnnotationKind =
  | AnnotationPathKind
  | AnnotationShapeKind
  | 'text'
  | 'badge'
  | 'equipment';

export interface AnnotationAnchor {
  /** Zieltyp des Ursprungs: Spieler direkt, allgemeine Linie, Spieler-Route oder Pre-Snap Motion */
  kind: 'player' | 'annotation' | 'playerRoute' | 'playerMotion';
  /** ID der Ursprungs-Annotation oder des Spielers */
  targetId: string;
  /** Index des Gelenks (Wegpunkts) auf der Ursprungslinie/Route (0 bei `kind: 'player'`) */
  pointIndex: number;
}

export interface PathAnnotation {
  id: string;
  kind: AnnotationPathKind;
  /** Absolute Yard-Wegpunkte: [[x1, y1], [x2, y2], ...] */
  points: [number, number][];
  strokeStyle?: AnnotationStrokeStyle;
  color?: string;
  strokeWidth?: number;
  /** Optionale weiche Kurvenführung (z. B. für Wheel-/Pull-Abzweigungen) */
  curved?: boolean;
  /** Optionale Verknüpfung des Startpunkts (`points[0]`) mit einem Gelenk einer anderen Linie/Route */
  anchor?: AnnotationAnchor;
}

export interface TextAnnotation {
  id: string;
  kind: 'text';
  x: number;
  y: number;
  text: string;
  color?: string;
  fontSize?: number;
}

export interface BadgeAnnotation {
  id: string;
  kind: 'badge';
  x: number;
  y: number;
  number: number;
  color?: string;
}

export interface ShapeAnnotation {
  id: string;
  kind: AnnotationShapeKind;
  /** Mittelpunkt in Yards */
  x: number;
  y: number;
  /** Breite & Höhe in Yards */
  width: number;
  height: number;
  strokeStyle?: AnnotationStrokeStyle;
  color?: string;
  strokeWidth?: number;
  filled?: boolean;
}

export interface EquipmentAnnotation {
  id: string;
  kind: 'equipment';
  equipment: EquipmentKind;
  x: number;
  y: number;
  /** Optionale Größe (0.6 bis 2.4, Default 1) */
  scale?: number;
  /** Optionale Drehung in Grad (-180 bis 180) */
  rotation?: number;
  color?: string;
  label?: string;
}

export type DiagramAnnotation =
  | PathAnnotation
  | TextAnnotation
  | BadgeAnnotation
  | ShapeAnnotation
  | EquipmentAnnotation;

export const MAX_DIAGRAM_ANNOTATIONS = 60;
export const DEFAULT_ANNOTATION_COLOR = '#f59e0b';
export const DEFAULT_ANNOTATION_STROKE_WIDTH = 2.4;
export const DEFAULT_ANNOTATION_FONT_SIZE = 13;

export const ANNOTATION_COLOR_PALETTE: ReadonlyArray<{ value: string; labelDe: string; labelEn: string }> = [
  { value: '#f59e0b', labelDe: 'Amber', labelEn: 'Amber' },
  { value: '#ffffff', labelDe: 'Weiß', labelEn: 'White' },
  { value: '#000000', labelDe: 'Schwarz', labelEn: 'Black' },
  { value: '#ef4444', labelDe: 'Rot', labelEn: 'Red' },
  { value: '#38bdf8', labelDe: 'Blau', labelEn: 'Blue' },
  { value: '#22c55e', labelDe: 'Grün', labelEn: 'Green' },
  { value: '#a855f7', labelDe: 'Violett', labelEn: 'Purple' },
];

const VALID_STROKE_STYLES = new Set<AnnotationStrokeStyle>(['solid', 'dashed', 'wavy']);
const VALID_PATH_KINDS = new Set<AnnotationPathKind>(['arrow', 'line', 'tbar']);
const VALID_SHAPE_KINDS = new Set<AnnotationShapeKind>(['rect', 'triangle', 'ellipse']);
const VALID_EQUIPMENT_KINDS = new Set<EquipmentKind>([
  'cone',
  'ball',
  'dummy',
  'goal',
  'fieldgoal',
  'bags',
]);
const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function round2(v: number): number {
  return Math.round(v * 100) / 100 + 0;
}

function finiteInRange(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const clamped = Math.max(min, Math.min(max, raw));
  return round2(clamped);
}

function cleanAnnotationText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\t\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return SAFE_HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

function sanitizeStrokeWidth(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const clamped = Math.max(1.2, Math.min(6, Math.round(raw * 10) / 10));
  return clamped === DEFAULT_ANNOTATION_STROKE_WIDTH ? undefined : clamped;
}

export function createAnnotationId(prefix = 'ann'): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Ermittelt die nächste freie Badge-Nummer (1, 2, 3, …) im Diagramm. */
export function nextBadgeNumber(annotations: readonly DiagramAnnotation[] | undefined): number {
  if (!annotations || annotations.length === 0) return 1;
  let maxNum = 0;
  for (const ann of annotations) {
    if (ann.kind === 'badge' && ann.number > maxNum) {
      maxNum = ann.number;
    }
  }
  return Math.min(99, maxNum + 1);
}

/**
 * Bereinigt beliebige JSON-Annotationen mit harten Sicherheits- & Koordinatengrenzen.
 */
export function sanitizeAnnotations(raw: unknown): DiagramAnnotation[] {
  if (!Array.isArray(raw)) return [];
  const out: DiagramAnnotation[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (out.length >= MAX_DIAGRAM_ANNOTATIONS) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind as AnnotationKind;
    let id = cleanAnnotationText(rec.id, 40) || createAnnotationId('ann');
    if (seenIds.has(id)) {
      id = `${id}_${out.length + 1}`.slice(0, 40);
    }
    seenIds.add(id);

    const color = sanitizeColor(rec.color);

    if (VALID_PATH_KINDS.has(kind as AnnotationPathKind)) {
      if (!Array.isArray(rec.points) || rec.points.length < 2 || rec.points.length > 32) continue;
      const points: [number, number][] = [];
      let valid = true;
      for (const pt of rec.points) {
        if (!Array.isArray(pt) || pt.length !== 2) {
          valid = false;
          break;
        }
        const px = finiteInRange(pt[0], -60, 60);
        const py = finiteInRange(pt[1], -120, 120);
        if (px === null || py === null) {
          valid = false;
          break;
        }
        points.push([px, py]);
      }
      if (!valid || points.length < 2) continue;
      const strokeStyle = VALID_STROKE_STYLES.has(rec.strokeStyle as AnnotationStrokeStyle)
        ? (rec.strokeStyle as AnnotationStrokeStyle)
        : undefined;
      const strokeWidth = sanitizeStrokeWidth(rec.strokeWidth);
      let anchor: AnnotationAnchor | undefined;
      if (rec.anchor && typeof rec.anchor === 'object') {
        const a = rec.anchor as Record<string, unknown>;
        const aKind =
          a.kind === 'player' ||
          a.kind === 'annotation' ||
          a.kind === 'playerRoute' ||
          a.kind === 'playerMotion'
            ? a.kind
            : null;
        const aTarget = cleanAnnotationText(a.targetId, 64);
        const aIdx =
          typeof a.pointIndex === 'number' &&
          Number.isInteger(a.pointIndex) &&
          a.pointIndex >= 0 &&
          a.pointIndex <= 31
            ? a.pointIndex
            : null;
        if (aKind && aTarget && aIdx !== null && !(aKind === 'annotation' && aTarget === id)) {
          anchor = { kind: aKind, targetId: aTarget, pointIndex: aIdx };
        }
      }
      out.push({
        id,
        kind: kind as AnnotationPathKind,
        points,
        ...(strokeStyle && strokeStyle !== 'solid' ? { strokeStyle } : {}),
        ...(color ? { color } : {}),
        ...(strokeWidth !== undefined ? { strokeWidth } : {}),
        ...(rec.curved === true ? { curved: true } : {}),
        ...(anchor ? { anchor } : {}),
      });
      continue;
    }

    if (kind === 'text') {
      const x = finiteInRange(rec.x, -60, 60);
      const y = finiteInRange(rec.y, -120, 120);
      const text = cleanAnnotationText(rec.text, 80);
      if (x === null || y === null || !text) continue;
      const fontSize = finiteInRange(rec.fontSize, 9, 28) ?? undefined;
      out.push({
        id,
        kind: 'text',
        x,
        y,
        text,
        ...(color ? { color } : {}),
        ...(fontSize !== undefined && fontSize !== DEFAULT_ANNOTATION_FONT_SIZE
          ? { fontSize: Math.round(fontSize) }
          : {}),
      });
      continue;
    }

    if (kind === 'badge') {
      const x = finiteInRange(rec.x, -60, 60);
      const y = finiteInRange(rec.y, -120, 120);
      const rawNum = finiteInRange(rec.number, 1, 99);
      if (x === null || y === null || rawNum === null) continue;
      out.push({
        id,
        kind: 'badge',
        x,
        y,
        number: Math.round(rawNum),
        ...(color ? { color } : {}),
      });
      continue;
    }

    if (VALID_SHAPE_KINDS.has(kind as AnnotationShapeKind)) {
      const x = finiteInRange(rec.x, -60, 60);
      const y = finiteInRange(rec.y, -120, 120);
      const width = finiteInRange(rec.width, 1, 50);
      const height = finiteInRange(rec.height, 1, 80);
      if (x === null || y === null || width === null || height === null) continue;
      const strokeStyle = VALID_STROKE_STYLES.has(rec.strokeStyle as AnnotationStrokeStyle)
        ? (rec.strokeStyle as AnnotationStrokeStyle)
        : undefined;
      const strokeWidth = sanitizeStrokeWidth(rec.strokeWidth);
      out.push({
        id,
        kind: kind as AnnotationShapeKind,
        x,
        y,
        width,
        height,
        ...(strokeStyle && strokeStyle !== 'solid' ? { strokeStyle } : {}),
        ...(color ? { color } : {}),
        ...(strokeWidth !== undefined ? { strokeWidth } : {}),
        ...(rec.filled === true ? { filled: true } : {}),
      });
      continue;
    }

    if (kind === 'equipment') {
      const equipment = rec.equipment as EquipmentKind;
      if (!VALID_EQUIPMENT_KINDS.has(equipment)) continue;
      const x = finiteInRange(rec.x, -60, 60);
      const y = finiteInRange(rec.y, -120, 120);
      if (x === null || y === null) continue;
      const rawScale = finiteInRange(rec.scale, 0.6, 2.4);
      const scale = rawScale !== null && rawScale !== 1 ? Math.round(rawScale * 10) / 10 : undefined;
      const rawRot = finiteInRange(rec.rotation, -180, 180);
      const rotation = rawRot !== null && rawRot !== 0 ? Math.round(rawRot) : undefined;
      const label = cleanAnnotationText(rec.label, 16) || undefined;
      out.push({
        id,
        kind: 'equipment',
        equipment,
        x,
        y,
        ...(scale !== undefined ? { scale } : {}),
        ...(rotation !== undefined ? { rotation } : {}),
        ...(color ? { color } : {}),
        ...(label ? { label } : {}),
      });
    }
  }

  return out;
}

/** Type-Guard für pfadbasierte Annotationen (Pfeil, Linie, T-Linie). */
export function isPathAnnotation(ann: DiagramAnnotation): ann is PathAnnotation {
  return ann.kind === 'arrow' || ann.kind === 'line' || ann.kind === 'tbar';
}

/** Type-Guard für Trainings-Equipment (Hütchen, Ball, Dummy, Tor, Fieldgoal, Bags). */
export function isEquipmentAnnotation(ann: DiagramAnnotation): ann is EquipmentAnnotation {
  return ann.kind === 'equipment';
}

/** Spiegelt alle Annotationen an der Feldmitte (x = 0) inkl. Links/Rechts-Texten. */
export function mirrorAnnotations(
  annotations: readonly DiagramAnnotation[] | undefined,
  swapText: (text: string) => string = (s) => s
): DiagramAnnotation[] | undefined {
  if (!annotations || annotations.length === 0) return undefined;
  const flipX = (v: number) => round2(-v);
  return annotations.map((ann): DiagramAnnotation => {
    if (isPathAnnotation(ann)) {
      return {
        ...ann,
        points: ann.points.map(([px, py]) => [flipX(px), py]),
      };
    }
    if (ann.kind === 'text') {
      return {
        ...ann,
        x: flipX(ann.x),
        text: swapText(ann.text),
      };
    }
    if (ann.kind === 'equipment') {
      const mirroredRotation =
        typeof ann.rotation === 'number'
          ? Math.abs(ann.rotation) === 180
            ? 180
            : round2(-ann.rotation)
          : undefined;
      return {
        ...ann,
        x: flipX(ann.x),
        ...(mirroredRotation !== undefined ? { rotation: mirroredRotation } : {}),
        ...(ann.label ? { label: swapText(ann.label) } : {}),
      };
    }
    return {
      ...ann,
      x: flipX(ann.x),
    };
  });
}

/**
 * Erzeugt einen sauberen gewellten SVG-Pfad (Sinus-Zickzack/Welle) entlang einer Polylinie
 * für den Linienstil `wavy` (z. B. Dribbling, Motion, Scramble, Zonen-Markierung).
 */
export function buildWavySvgPath(
  screenPts: readonly [number, number][],
  amplitude = 3.8,
  wavelength = 12
): string {
  if (screenPts.length < 2) return '';
  let d = `M ${screenPts[0][0].toFixed(1)} ${screenPts[0][1].toFixed(1)}`;

  for (let i = 0; i < screenPts.length - 1; i += 1) {
    const [x1, y1] = screenPts[i];
    const [x2, y2] = screenPts[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;

    const ux = dx / len;
    const uy = dy / len;
    // Normalenvektor senkrecht zum Segment
    const nx = -uy;
    const ny = ux;

    const halfWaves = Math.max(2, Math.round(len / (wavelength / 2)));
    const step = len / halfWaves;
    for (let w = 0; w < halfWaves; w += 1) {
      const sign = w % 2 === 0 ? 1 : -1;
      const midDist = (w + 0.5) * step;
      const endDist = (w + 1) * step;
      const cx = x1 + ux * midDist + nx * amplitude * sign;
      const cy = y1 + uy * midDist + ny * amplitude * sign;
      const ex = x1 + ux * endDist;
      const ey = y1 + uy * endDist;
      d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    }
  }

  return d;
}

type AnchorablePlayerLike = {
  id: string;
  x: number;
  y: number;
  preSnapMotion?: { points: [number, number][] };
  route?: { points: [number, number][] };
};

type AnchorableDiagramLike = {
  players: readonly AnchorablePlayerLike[];
  annotations?: DiagramAnnotation[];
};

function playerRouteOriginCoords(player: AnchorablePlayerLike): [number, number] {
  const mPts = player.preSnapMotion?.points;
  if (mPts && mPts.length >= 2) {
    const [dx, dy] = mPts[mPts.length - 1];
    return [round2(player.x + dx), round2(player.y + dy)];
  }
  return [player.x, player.y];
}

/** Ermittelt die absoluten Yard-Koordinaten eines verankerten Gelenks im Diagramm. */
export function resolveAnchorPoint(
  diagram: AnchorableDiagramLike,
  anchor: AnnotationAnchor
): [number, number] | null {
  if (anchor.kind === 'player') {
    const player = diagram.players.find((p) => p.id === anchor.targetId);
    if (!player) return null;
    return [player.x, player.y];
  }
  if (anchor.kind === 'annotation') {
    const target = (diagram.annotations ?? []).find((a) => a.id === anchor.targetId);
    if (!target || !isPathAnnotation(target)) return null;
    const pt = target.points[anchor.pointIndex];
    return pt ? [pt[0], pt[1]] : null;
  }
  if (anchor.kind === 'playerMotion') {
    const player = diagram.players.find((p) => p.id === anchor.targetId);
    const mPts = player?.preSnapMotion?.points;
    if (!player || !mPts || anchor.pointIndex < 0 || anchor.pointIndex >= mPts.length) return null;
    const [dx, dy] = mPts[anchor.pointIndex];
    return [round2(player.x + dx), round2(player.y + dy)];
  }
  const player = diagram.players.find((p) => p.id === anchor.targetId);
  const rPts = player?.route?.points;
  if (!player || !rPts || anchor.pointIndex < 0 || anchor.pointIndex >= rPts.length) return null;
  const [ox, oy] = playerRouteOriginCoords(player);
  const [dx, dy] = rPts[anchor.pointIndex];
  return [round2(ox + dx), round2(oy + dy)];
}

/**
 * Führt Startpunkte (`points[0]`) aller angehängten Abzweigungen nach, wenn Ursprungs-Gelenke
 * oder Spieler verschoben wurden (inkl. mehrstufiger Verzweigungen bis Tiefe 3).
 */
export function syncAnchoredAnnotations<T extends AnchorableDiagramLike>(diagram: T): T {
  const list = diagram.annotations;
  if (!list || list.length === 0) return diagram;
  if (!list.some((a) => isPathAnnotation(a) && Boolean(a.anchor))) return diagram;

  let current = list;
  let anyChanged = false;
  for (let pass = 0; pass < 3; pass += 1) {
    let passChanged = false;
    const next = current.map((ann): DiagramAnnotation => {
      if (!isPathAnnotation(ann) || !ann.anchor || ann.points.length < 2) return ann;
      const resolved = resolveAnchorPoint(
        { players: diagram.players, annotations: current },
        ann.anchor
      );
      if (!resolved) return ann;
      const [sx, sy] = ann.points[0];
      if (sx === resolved[0] && sy === resolved[1]) return ann;
      passChanged = true;
      anyChanged = true;
      return {
        ...ann,
        points: [resolved, ...ann.points.slice(1)],
      };
    });
    current = next;
    if (!passChanged) break;
  }
  return anyChanged ? { ...diagram, annotations: current } : diagram;
}

/**
 * Löscht Annotationen kaskadierend: Wird eine Ursprungslinie entfernt, werden alle direkt
 * oder indirekt an ihr verankerten Abzweigungen ebenfalls gelöscht.
 */
export function cascadeDeleteAnnotations(
  annotations: readonly DiagramAnnotation[] | undefined,
  initialRemovedIds: Iterable<string>
): DiagramAnnotation[] | undefined {
  if (!annotations || annotations.length === 0) return undefined;
  const removed = new Set<string>(initialRemovedIds);
  if (removed.size === 0) return [...annotations];

  let added = true;
  while (added) {
    added = false;
    for (const ann of annotations) {
      if (
        !removed.has(ann.id) &&
        isPathAnnotation(ann) &&
        ann.anchor?.kind === 'annotation' &&
        removed.has(ann.anchor.targetId)
      ) {
        removed.add(ann.id);
        added = true;
      }
    }
  }

  const remaining = annotations.filter((a) => !removed.has(a.id));
  return remaining.length > 0 ? remaining : undefined;
}

/**
 * Entfernt kaskadierend alle Abzweigungen, die an der Route und/oder Pre-Snap Motion eines Spielers verankert sind.
 */
export function cascadeDeletePlayerRouteBranches(
  annotations: readonly DiagramAnnotation[] | undefined,
  playerId: string,
  scope: 'playerRoute' | 'playerMotion' | 'all' = 'playerRoute'
): DiagramAnnotation[] | undefined {
  if (!annotations || annotations.length === 0) return undefined;
  const rootIds: string[] = [];
  for (const ann of annotations) {
    if (!isPathAnnotation(ann) || !ann.anchor || ann.anchor.targetId !== playerId) continue;
    const matches =
      scope === 'all'
        ? ann.anchor.kind === 'player' ||
          ann.anchor.kind === 'playerRoute' ||
          ann.anchor.kind === 'playerMotion'
        : ann.anchor.kind === scope;
    if (matches) {
      rootIds.push(ann.id);
    }
  }
  if (rootIds.length === 0) return [...annotations];
  return cascadeDeleteAnnotations(annotations, rootIds);
}

/** Passt Anchor-Indizes an, wenn ein neues Gelenk an `insertedIndex` eingefügt wurde. */
export function adjustAnchorsForPointInsert(
  annotations: readonly DiagramAnnotation[] | undefined,
  targetKind: AnnotationAnchor['kind'],
  targetId: string,
  insertedIndex: number
): DiagramAnnotation[] | undefined {
  if (!annotations || annotations.length === 0) return undefined;
  return annotations.map((ann) => {
    if (
      isPathAnnotation(ann) &&
      ann.anchor?.kind === targetKind &&
      ann.anchor.targetId === targetId &&
      ann.anchor.pointIndex >= insertedIndex
    ) {
      return {
        ...ann,
        anchor: { ...ann.anchor, pointIndex: ann.anchor.pointIndex + 1 },
      };
    }
    return ann;
  });
}

/**
 * Passt Anchors an, wenn ein Gelenk an `removedIndex` gelöscht wurde:
 * Abzweigungen genau an diesem Gelenk werden kaskadierend gelöscht, spätere Indizes dekrementiert.
 */
export function adjustAnchorsForPointRemove(
  annotations: readonly DiagramAnnotation[] | undefined,
  targetKind: AnnotationAnchor['kind'],
  targetId: string,
  removedIndex: number
): DiagramAnnotation[] | undefined {
  if (!annotations || annotations.length === 0) return undefined;
  const toDelete: string[] = [];
  for (const ann of annotations) {
    if (
      isPathAnnotation(ann) &&
      ann.anchor?.kind === targetKind &&
      ann.anchor.targetId === targetId &&
      ann.anchor.pointIndex === removedIndex
    ) {
      toDelete.push(ann.id);
    }
  }
  const afterDelete =
    toDelete.length > 0 ? cascadeDeleteAnnotations(annotations, toDelete) : [...annotations];
  if (!afterDelete) return undefined;
  return afterDelete.map((ann) => {
    if (
      isPathAnnotation(ann) &&
      ann.anchor?.kind === targetKind &&
      ann.anchor.targetId === targetId &&
      ann.anchor.pointIndex > removedIndex
    ) {
      return {
        ...ann,
        anchor: { ...ann.anchor, pointIndex: ann.anchor.pointIndex - 1 },
      };
    }
    return ann;
  });
}

/**
 * Fügt einen neuen Punkt exakt an der geklickten Position in das nächstgelegene Segment
 * einer Polylinie ein.
 */
export function insertPointOnPolyline(
  points: readonly [number, number][],
  clickPt: [number, number],
  maxPoints = 32
): { points: [number, number][]; insertedIndex: number } | null {
  if (points.length < 2 || points.length >= maxPoints) return null;
  const [px, py] = clickPt;
  let bestSeg = 0;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    const t =
      lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq)) : 0;
    const projX = ax + t * vx;
    const projY = ay + t * vy;
    const dSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSeg = i;
    }
  }

  const insertedIndex = bestSeg + 1;
  const nextPoints: [number, number][] = [
    ...points.slice(0, insertedIndex),
    [round2(px), round2(py)],
    ...points.slice(insertedIndex),
  ];
  return { points: nextPoints, insertedIndex };
}

/**
 * Kürzt den Beginn einer SVG-Polylinie exakt bis zum Rand eines Kreises um `points[0]`
 * (z. B. Spielerkreis-Rand bei `anchor.kind === 'player'`). Liegt der gesamte Pfad noch
 * innerhalb des Radius, wird ein leeres Array zurückgegeben.
 */
export function trimScreenPathStart(
  points: readonly [number, number][],
  radius: number
): [number, number][] {
  if (points.length < 2 || !Number.isFinite(radius) || radius <= 0) {
    return points.map(([x, y]) => [x, y]);
  }
  const [ox, oy] = points[0];
  const rSq = radius * radius;

  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const bDistSq = (bx - ox) * (bx - ox) + (by - oy) * (by - oy);
    if (bDistSq <= rSq) continue;

    const dx = bx - ax;
    const dy = by - ay;
    const a = dx * dx + dy * dy;
    if (a <= 1e-9) continue;

    const fx = ax - ox;
    const fy = ay - oy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - rSq;
    const disc = Math.max(0, b * b - 4 * a * c);
    const t = Math.max(0, Math.min(1, (-b + Math.sqrt(disc)) / (2 * a)));
    const startPt: [number, number] = [ax + t * dx, ay + t * dy];
    return [startPt, ...points.slice(i + 1).map(([x, y]): [number, number] => [x, y])];
  }

  return [];
}


