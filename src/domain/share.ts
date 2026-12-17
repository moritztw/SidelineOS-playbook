/**
 * Validierter JSON-Import & -Export für Playbooks.
 * Schützt vor fehlerhaften/manipulierten Dateien, übergroßen Payloads und unsicheren Strings.
 */

import { sanitizeAnnotations } from './annotations.ts';
import { sanitizeBlocks } from './blocks.ts';
import {
  clampFieldSpanYards,
  clampLosYardLine,
  isValidFormat,
  MAX_VIEW_OFFSET_Y,
} from './formations.ts';
import { clampRouteDepth, clampStrokeWidth } from './routes.ts';
import { isValidSurfaceId, normalizeBookType, normalizeSportId } from './sportPacks.ts';
import { parseTags } from './tags.ts';
import {
  MAX_ZONE_RADIUS_X,
  MAX_ZONE_RADIUS_Y,
  MIN_ZONE_RADIUS,
  PLAYBOOK_BUNDLE_TYPE,
  PLAYBOOK_BUNDLE_VERSION,
  type BallHash,
  type DiagramPlayer,
  type DiagramRoute,
  type FieldZoneMode,
  type FormationRecord,
  type ManCoverageTag,
  type PlayAssignment,
  type PlayDiagram,
  type PlayFormatKey,
  type PlayRecord,
  type PlaySide,
  type PlayUnit,
  type PlaybookExportBundle,
  type PlaybookRecord,
  type PlayerTuple,
  type RouteKind,
} from './types.ts';

const MAX_IMPORT_BYTES = 1.5 * 1024 * 1024; // Sicherheitsabstand unter SidelineOS 2-MB-JSON-Limit
const MAX_PLAYS_PER_BUNDLE = 250;
const MAX_FORMATIONS_PER_BUNDLE = 100;

const VALID_SIDES = new Set<PlaySide>(['offense', 'defense', 'special_teams']);
const VALID_UNITS = new Set<PlayUnit>(['OFFENSE', 'DEFENSE', 'SPECIAL_TEAMS']);
const VALID_HASHES = new Set<BallHash>(['left', 'middle', 'right']);
const VALID_ROUTE_KINDS = new Set<RouteKind>(['pass', 'block', 'motion', 'zone', 'man']);
const VALID_MAN_TAGS = new Set<ManCoverageTag>(['MAN', 'LOCK', 'BRACKET', 'SPY', 'PRESS']);
const VALID_FIELD_ZONES = new Set<FieldZoneMode>(['open', 'redzone', 'goalline']);

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function finiteNumber(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw < min || raw > max) return null;
  return Math.round(raw * 100) / 100 + 0;
}

function sanitizeRoute(raw: unknown): DiagramRoute | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const kind: RouteKind = VALID_ROUTE_KINDS.has(r.kind as RouteKind)
    ? (r.kind as RouteKind)
    : 'pass';
  if (!Array.isArray(r.points) || r.points.length < 2 || r.points.length > 32) {
    return undefined;
  }
  const points: [number, number][] = [];
  for (const pt of r.points) {
    if (!Array.isArray(pt) || pt.length !== 2) return undefined;
    const dx = finiteNumber(pt[0], -60, 60);
    const dy = finiteNumber(pt[1], -120, 120);
    if (dx === null || dy === null) return undefined;
    points.push([dx, dy]);
  }
  const name = cleanText(r.name, 40) || undefined;
  const zoneRadius = finiteNumber(r.zoneRadius, MIN_ZONE_RADIUS, MAX_ZONE_RADIUS_X) ?? undefined;
  const zoneRadiusY = finiteNumber(r.zoneRadiusY, MIN_ZONE_RADIUS, MAX_ZONE_RADIUS_Y) ?? undefined;
  const strokeWidth =
    typeof r.strokeWidth === 'number' ? clampStrokeWidth(r.strokeWidth) : undefined;
  const direction = r.direction === 'left' || r.direction === 'right' ? r.direction : undefined;
  const depthYards =
    typeof r.depthYards === 'number' ? clampRouteDepth(r.depthYards) : undefined;
  const manTag =
    kind === 'man' && VALID_MAN_TAGS.has(r.manTag as ManCoverageTag)
      ? (r.manTag as ManCoverageTag)
      : undefined;
  const targetPlayerId =
    kind === 'man' ? cleanText(r.targetPlayerId, 32) || undefined : undefined;

  return {
    points,
    kind,
    ...(name ? { name } : {}),
    ...(r.curved === true ? { curved: true } : {}),
    ...(zoneRadius !== undefined ? { zoneRadius } : {}),
    ...(zoneRadiusY !== undefined ? { zoneRadiusY } : {}),
    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
    ...(direction ? { direction } : {}),
    ...(depthYards !== undefined ? { depthYards } : {}),
    ...(manTag ? { manTag } : {}),
    ...(targetPlayerId ? { targetPlayerId } : {}),
  };
}

export function sanitizeDiagram(raw: unknown, fallbackFormat: PlayFormatKey): PlayDiagram | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const format: PlayFormatKey = isValidFormat(d.format) ? d.format : fallbackFormat;
  const primarySide: PlaySide = VALID_SIDES.has(d.primarySide as PlaySide)
    ? (d.primarySide as PlaySide)
    : 'offense';
  const ballHash: BallHash = VALID_HASHES.has(d.ballHash as BallHash)
    ? (d.ballHash as BallHash)
    : 'middle';
  const surfaceId = isValidSurfaceId(d.surfaceId) ? d.surfaceId : undefined;
  const annotations = sanitizeAnnotations(d.annotations);
  if (!Array.isArray(d.players) || d.players.length > 30) {
    return null;
  }
  const allowEmptyPlayers = annotations.length > 0 || Boolean(surfaceId && surfaceId.startsWith('drill-'));
  if (d.players.length === 0 && !allowEmptyPlayers) {
    return null;
  }
  const players: DiagramPlayer[] = [];
  for (let i = 0; i < d.players.length; i += 1) {
    const item = d.players[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const side: PlaySide = VALID_SIDES.has(item.side as PlaySide)
      ? (item.side as PlaySide)
      : primarySide;
    const x = finiteNumber(item.x, -35, 35);
    const y = finiteNumber(item.y, -110, 110);
    if (x === null || y === null) continue;
    const label = cleanText(item.label, 8) || `P${i + 1}`;
    const id = cleanText(item.id, 32) || `${side[0]}-${i + 1}`;
    const assignmentKey = cleanText(item.assignmentKey, 32) || label;
    const rotation = finiteNumber(item.rotation, -180, 180) ?? undefined;
    const rawPreSnap = sanitizeRoute(item.preSnapMotion);
    const preSnapMotion: DiagramRoute | undefined = rawPreSnap
      ? { ...rawPreSnap, kind: 'motion' }
      : undefined;
    const route = sanitizeRoute(item.route);
    players.push({
      id,
      label,
      assignmentKey,
      side,
      x,
      y,
      ...(rotation !== undefined ? { rotation } : {}),
      ...(preSnapMotion ? { preSnapMotion } : {}),
      ...(route ? { route } : {}),
    });
  }
  if (players.length === 0 && !allowEmptyPlayers) return null;
  const opposingFormation = cleanText(d.opposingFormation, 80) || undefined;
  const rawFieldZone = VALID_FIELD_ZONES.has(d.fieldZone as FieldZoneMode)
    ? (d.fieldZone as FieldZoneMode)
    : undefined;
  const fieldZone = rawFieldZone && rawFieldZone !== 'open' ? rawFieldZone : undefined;
  const rawYardLine = finiteNumber(d.yardLine, 1, 25);
  const yardLine = fieldZone && rawYardLine !== null ? Math.round(rawYardLine) : undefined;
  const losYardLine =
    typeof d.losYardLine === 'number' ? clampLosYardLine(d.losYardLine, format) : undefined;
  const fieldSpanYards =
    typeof d.fieldSpanYards === 'number' ? clampFieldSpanYards(d.fieldSpanYards, format) : undefined;
  const flipVertical = d.flipVertical === true ? true : undefined;
  const rawOffset = finiteNumber(d.viewOffsetY, -MAX_VIEW_OFFSET_Y, MAX_VIEW_OFFSET_Y);
  const viewOffsetY = rawOffset !== null && rawOffset !== 0 ? rawOffset : undefined;
  return {
    format,
    ...(surfaceId ? { surfaceId } : {}),
    primarySide,
    ballHash,
    ...(opposingFormation ? { opposingFormation } : {}),
    ...(fieldZone ? { fieldZone } : {}),
    ...(yardLine !== undefined ? { yardLine } : {}),
    ...(losYardLine !== undefined ? { losYardLine } : {}),
    ...(fieldSpanYards !== undefined ? { fieldSpanYards } : {}),
    ...(flipVertical ? { flipVertical } : {}),
    ...(viewOffsetY !== undefined ? { viewOffsetY } : {}),
    players,
    ...(annotations.length > 0 ? { annotations } : {}),
  };
}

export function createPlaybookBundle(params: {
  playbook: PlaybookRecord;
  plays: readonly PlayRecord[];
  customFormations: readonly FormationRecord[];
}): PlaybookExportBundle {
  return {
    type: PLAYBOOK_BUNDLE_TYPE,
    version: PLAYBOOK_BUNDLE_VERSION,
    exportedAt: new Date().toISOString(),
    playbook: {
      name: params.playbook.name,
      ...(params.playbook.bookType ? { bookType: params.playbook.bookType } : {}),
      ...(params.playbook.sport ? { sport: params.playbook.sport } : {}),
      ...(params.playbook.defaultSurface ? { defaultSurface: params.playbook.defaultSurface } : {}),
      format: params.playbook.format,
      unit: params.playbook.unit,
      description: params.playbook.description,
    },
    customFormations: params.customFormations
      .filter((f) => !f.isBuiltIn && f.format === params.playbook.format)
      .map((f) => ({
        side: f.side,
        name: f.name,
        players: f.players,
      })),
    plays: params.plays.map((p) => ({
      name: p.name,
      side: p.side,
      formationName: p.formationName,
      ...(p.playType ? { playType: p.playType } : {}),
      ballHash: p.ballHash,
      tags: p.tags,
      diagram: p.diagram,
      notes: p.notes,
      assignments: p.assignments,
      ...(p.blocks && p.blocks.length > 0 ? { blocks: p.blocks } : {}),
      ...(p.surfaceId ? { surfaceId: p.surfaceId } : {}),
    })),
  };
}

export function parsePlaybookBundle(
  rawText: string
): { bundle: PlaybookExportBundle; skipped: number } {
  if (typeof rawText !== 'string' || rawText.length === 0) {
    throw new Error('Die Import-Datei ist leer.');
  }
  if (rawText.length > MAX_IMPORT_BYTES) {
    throw new Error('Die Playbook-Datei überschreitet das Limit von 1,5 MB.');
  }
  if (rawText.includes('excalidraw-onload-script')) {
    throw new Error('Die Datei enthält nicht erlaubte Skript-Inhalte.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Ungültiges JSON-Format. Keine gültige Playbook-Datei.');
  }

  if (parsed?.type !== PLAYBOOK_BUNDLE_TYPE) {
    throw new Error('Unbekannter Dateityp. Erwartet wird ein SidelineOS-Playbook-Export.');
  }
  if (typeof parsed.version !== 'number' || parsed.version > PLAYBOOK_BUNDLE_VERSION) {
    throw new Error('Diese Playbook-Version ist neuer als das installierte Plugin.');
  }

  const pbRaw = parsed.playbook as Record<string, unknown> | undefined;
  const name = cleanText(pbRaw?.name, 100);
  if (!name) {
    throw new Error('Das Playbook enthält keinen gültigen Namen.');
  }
  if (!isValidFormat(pbRaw?.format)) {
    throw new Error(`Unbekanntes Football-Format "${String(pbRaw?.format)}".`);
  }
  const format = pbRaw.format;
  const unit: PlayUnit = VALID_UNITS.has(pbRaw?.unit as PlayUnit)
    ? (pbRaw.unit as PlayUnit)
    : 'OFFENSE';
  const description = cleanText(pbRaw?.description, 600);
  const bookType = pbRaw?.bookType ? normalizeBookType(pbRaw.bookType) : undefined;
  const sport = pbRaw?.sport ? normalizeSportId(pbRaw.sport) : undefined;
  const defaultSurface = isValidSurfaceId(pbRaw?.defaultSurface) ? pbRaw.defaultSurface : undefined;

  let skipped = 0;

  const customFormations: PlaybookExportBundle['customFormations'] = [];
  if (Array.isArray(parsed.customFormations)) {
    for (const rawForm of parsed.customFormations.slice(0, MAX_FORMATIONS_PER_BUNDLE)) {
      const f = rawForm as Record<string, unknown> | null;
      const fName = cleanText(f?.name, 80);
      const side = f?.side as PlaySide;
      if (!fName || !VALID_SIDES.has(side) || !Array.isArray(f?.players)) {
        skipped += 1;
        continue;
      }
      const tuples: PlayerTuple[] = [];
      for (const tup of f.players) {
        if (!Array.isArray(tup) || tup.length !== 3) continue;
        const lbl = cleanText(tup[0], 8);
        const x = finiteNumber(tup[1], -35, 35);
        const depth = finiteNumber(tup[2], 0, 55);
        if (lbl && x !== null && depth !== null) {
          tuples.push([lbl, x, depth]);
        }
      }
      if (tuples.length > 0) {
        customFormations.push({ side, name: fName, players: tuples });
      } else {
        skipped += 1;
      }
    }
  }

  const plays: PlaybookExportBundle['plays'] = [];
  if (Array.isArray(parsed.plays)) {
    for (const rawPlay of parsed.plays.slice(0, MAX_PLAYS_PER_BUNDLE)) {
      if (!rawPlay || typeof rawPlay !== 'object') {
        skipped += 1;
        continue;
      }
      const p = rawPlay as Record<string, unknown>;
      const pName = cleanText(p.name, 100);
      const diagram = sanitizeDiagram(p.diagram, format);
      if (!pName || !diagram) {
        skipped += 1;
        continue;
      }
      const side: PlaySide = VALID_SIDES.has(p.side as PlaySide)
        ? (p.side as PlaySide)
        : diagram.primarySide;
      const ballHash: BallHash = VALID_HASHES.has(p.ballHash as BallHash)
        ? (p.ballHash as BallHash)
        : diagram.ballHash;
      const formationName = cleanText(p.formationName, 80) || 'Custom';
      const playType = cleanText(p.playType, 40) || undefined;
      const tags = Array.isArray(p.tags)
        ? parseTags(p.tags.filter((t): t is string => typeof t === 'string').join(','))
        : [];
      const notes = cleanText(p.notes, 2000);
      const assignments: PlayAssignment[] = Array.isArray(p.assignments)
        ? p.assignments
            .map((a): PlayAssignment | null => {
              if (!a || typeof a !== 'object') return null;
              const rec = a as Record<string, unknown>;
              const playerId = cleanText(rec.playerId, 32);
              const position = cleanText(rec.position, 32);
              if (!playerId || !position) return null;
              return { playerId, position, text: cleanText(rec.text, 240) };
            })
            .filter((x): x is PlayAssignment => x !== null)
        : [];

      const blocks = sanitizeBlocks(p.blocks);
      const surfaceId = cleanText(p.surfaceId, 48) || undefined;

      plays.push({
        name: pName,
        side,
        formationName,
        ...(playType ? { playType } : {}),
        ballHash,
        tags,
        diagram,
        notes,
        assignments,
        ...(blocks.length > 0 ? { blocks } : {}),
        ...(surfaceId ? { surfaceId } : {}),
      });
    }
  }

  return {
    bundle: {
      type: PLAYBOOK_BUNDLE_TYPE,
      version: PLAYBOOK_BUNDLE_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      playbook: {
        name,
        ...(bookType ? { bookType } : {}),
        ...(sport ? { sport } : {}),
        ...(defaultSurface ? { defaultSurface } : {}),
        format,
        unit,
        description,
      },
      customFormations,
      plays,
    },
    skipped,
  };
}
