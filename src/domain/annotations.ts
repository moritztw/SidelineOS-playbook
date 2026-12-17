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
export type AnnotationKind = AnnotationPathKind | AnnotationShapeKind | 'text' | 'badge';

export interface PathAnnotation {
  id: string;
  kind: AnnotationPathKind;
  /** Absolute Yard-Wegpunkte: [[x1, y1], [x2, y2], ...] */
  points: [number, number][];
  strokeStyle?: AnnotationStrokeStyle;
  color?: string;
  strokeWidth?: number;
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

export type DiagramAnnotation =
  | PathAnnotation
  | TextAnnotation
  | BadgeAnnotation
  | ShapeAnnotation;

export const MAX_DIAGRAM_ANNOTATIONS = 60;
export const DEFAULT_ANNOTATION_COLOR = '#f59e0b';
export const DEFAULT_ANNOTATION_STROKE_WIDTH = 2.4;
export const DEFAULT_ANNOTATION_FONT_SIZE = 13;

export const ANNOTATION_COLOR_PALETTE: ReadonlyArray<{ value: string; labelDe: string; labelEn: string }> = [
  { value: '#f59e0b', labelDe: 'Amber', labelEn: 'Amber' },
  { value: '#ffffff', labelDe: 'Weiß', labelEn: 'White' },
  { value: '#ef4444', labelDe: 'Rot', labelEn: 'Red' },
  { value: '#38bdf8', labelDe: 'Blau', labelEn: 'Blue' },
  { value: '#22c55e', labelDe: 'Grün', labelEn: 'Green' },
  { value: '#a855f7', labelDe: 'Violett', labelEn: 'Purple' },
];

const VALID_STROKE_STYLES = new Set<AnnotationStrokeStyle>(['solid', 'dashed', 'wavy']);
const VALID_PATH_KINDS = new Set<AnnotationPathKind>(['arrow', 'line', 'tbar']);
const VALID_SHAPE_KINDS = new Set<AnnotationShapeKind>(['rect', 'triangle', 'ellipse']);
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
      out.push({
        id,
        kind: kind as AnnotationPathKind,
        points,
        ...(strokeStyle && strokeStyle !== 'solid' ? { strokeStyle } : {}),
        ...(color ? { color } : {}),
        ...(strokeWidth !== undefined ? { strokeWidth } : {}),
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
    }
  }

  return out;
}

/** Type-Guard für pfadbasierte Annotationen (Pfeil, Linie, T-Linie). */
export function isPathAnnotation(ann: DiagramAnnotation): ann is PathAnnotation {
  return ann.kind === 'arrow' || ann.kind === 'line' || ann.kind === 'tbar';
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
