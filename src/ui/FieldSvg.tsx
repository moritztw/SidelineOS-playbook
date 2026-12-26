import React, { useId, useRef, useState } from 'react';
import {
  buildWavySvgPath,
  DEFAULT_ANNOTATION_COLOR,
  DEFAULT_ANNOTATION_FONT_SIZE,
  DEFAULT_ANNOTATION_STROKE_WIDTH,
  isPathAnnotation,
  resolveAnchorPoint,
  trimScreenPathStart,
  type AnnotationAnchor,
  type AnnotationPathKind,
  type AnnotationStrokeStyle,
  type DiagramAnnotation,
  type EquipmentAnnotation,
  type ShapeAnnotation,
} from '../domain/annotations.ts';
import {
  computeFieldViewport,
  computePlayerLabelFontSize,
  FORMATS,
  formatYardLineLabel,
  hashShiftYards,
  resolveFieldGeometry,
} from '../domain/formations.ts';
import { getRouteOrigin, getZoneRadii } from '../domain/routes.ts';
import { resolveSurface } from '../domain/sportPacks.ts';
import {
  DEFAULT_ROUTE_STROKE_WIDTH,
  MAX_ZONE_RADIUS_X,
  MAX_ZONE_RADIUS_Y,
  MIN_ZONE_RADIUS,
  type DiagramPlayer,
  type ManCoverageTag,
  type PlayDiagram,
  type RouteKind,
} from '../domain/types.ts';

export interface ZoneUpdatePatch {
  centerX?: number;
  centerY?: number;
  zoneRadius?: number;
  zoneRadiusY?: number;
}

export interface DraftAnnotationPreview {
  kind: AnnotationPathKind;
  strokeStyle: AnnotationStrokeStyle;
  color: string;
  strokeWidth: number;
  points: [number, number][];
  anchor?: AnnotationAnchor | null;
}

export interface ShapeResizePatch {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FieldSvgProps {
  diagram: PlayDiagram;
  interactive?: boolean;
  readOnly?: boolean;
  selectedPlayerId?: string | null;
  selectedAnnotationId?: string | null;
  selectedJoint?: AnnotationAnchor | null;
  drawingMode?: boolean;
  annotationToolActive?: boolean;
  panMode?: boolean;
  drawingRouteKind?: RouteKind;
  drawingStrokeWidth?: number;
  drawingManTag?: ManCoverageTag;
  draftWaypoints?: [number, number][];
  draftAnnotation?: DraftAnnotationPreview | null;
  printMode?: boolean;
  compact?: boolean;
  className?: string;
  onSelectPlayer?: (playerId: string | null) => void;
  onSelectAnnotation?: (annotationId: string | null) => void;
  onSelectJoint?: (joint: AnnotationAnchor | null) => void;
  onMovePlayer?: (playerId: string, x: number, y: number) => void;
  onMoveAnnotation?: (annotationId: string, deltaX: number, deltaY: number) => void;
  onResizeShapeAnnotation?: (annotationId: string, patch: ShapeResizePatch) => void;
  onMoveAnnotationPoint?: (
    annotationId: string,
    pointIndex: number,
    yardX: number,
    yardY: number
  ) => void;
  onInsertAnnotationPoint?: (annotationId: string, yardX: number, yardY: number) => void;
  onMovePlayerRoutePoint?: (
    playerId: string,
    pointIndex: number,
    relX: number,
    relY: number
  ) => void;
  onInsertPlayerRoutePoint?: (playerId: string, relX: number, relY: number) => void;
  onMovePlayerMotionPoint?: (
    playerId: string,
    pointIndex: number,
    relX: number,
    relY: number
  ) => void;
  onInsertPlayerMotionPoint?: (playerId: string, relX: number, relY: number) => void;
  onUpdateZone?: (playerId: string, patch: ZoneUpdatePatch) => void;
  onLinkManTarget?: (targetPlayerId: string) => void;
  onFieldClick?: (yardX: number, yardY: number) => void;
  onPanView?: (viewOffsetY: number) => void;
}

const SCALE = 20; // SVG-Einheiten pro Yard
const PAD_X_YARDS = 1.6;

function roundHalfYard(val: number): number {
  return Math.round(val * 2) / 2;
}

/** Erzeugt SVG-Pfad-String für gerade oder geschwungene (Wheel/Pull) Routen. */
function buildRoutePath(screenPts: [number, number][], curved?: boolean): string {
  if (screenPts.length < 2) return '';
  if (!curved || screenPts.length < 3) {
    return screenPts
      .map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`)
      .join(' ');
  }
  let d = `M ${screenPts[0][0].toFixed(1)} ${screenPts[0][1].toFixed(1)}`;
  for (let i = 1; i < screenPts.length - 1; i += 1) {
    const [cx, cy] = screenPts[i];
    const [nx, ny] = screenPts[i + 1];
    const mx = (cx + nx) / 2;
    const my = (cy + ny) / 2;
    d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = screenPts[screenPts.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

/** Berechnet Endwinkel (Radiant) für Pfeilspitze oder Block-T-Balken. */
function endSegmentAngle(pts: [number, number][]): number {
  if (pts.length < 2) return 0;
  const [x1, y1] = pts[pts.length - 2];
  const [x2, y2] = pts[pts.length - 1];
  return Math.atan2(y2 - y1, x2 - x1);
}

type ZoneDragState = {
  playerId: string;
  mode: 'move' | 'resize-x' | 'resize-y';
  pointerId: number;
};

type AnnotationDragState = {
  annotationId: string;
  pointerId: number;
  lastYardX: number;
  lastYardY: number;
  moved: boolean;
};

type ShapeHandleKey = 'nw' | 'ne' | 'sw' | 'se' | 'top' | 'bl' | 'br';

type ShapeHandleDragState = {
  annotationId: string;
  handle: ShapeHandleKey;
  pointerId: number;
  anchorLeft: number;
  anchorRight: number;
  anchorTop: number;
  anchorBottom: number;
  origX: number;
  origW: number;
};

type JointDragState = {
  kind: AnnotationAnchor['kind'];
  targetId: string;
  pointIndex: number;
  pointerId: number;
  moved: boolean;
};

export function FieldSvg({
  diagram,
  interactive = false,
  readOnly = false,
  selectedPlayerId = null,
  selectedAnnotationId = null,
  selectedJoint = null,
  drawingMode = false,
  annotationToolActive = false,
  panMode = false,
  drawingRouteKind = 'pass',
  drawingStrokeWidth = DEFAULT_ROUTE_STROKE_WIDTH,
  drawingManTag = 'LOCK',
  draftWaypoints = [],
  draftAnnotation = null,
  printMode = false,
  compact = false,
  className = '',
  onSelectPlayer,
  onSelectAnnotation,
  onSelectJoint,
  onMovePlayer,
  onMoveAnnotation,
  onResizeShapeAnnotation,
  onMoveAnnotationPoint,
  onInsertAnnotationPoint,
  onMovePlayerRoutePoint,
  onInsertPlayerRoutePoint,
  onMovePlayerMotionPoint,
  onInsertPlayerMotionPoint,
  onUpdateZone,
  onLinkManTarget,
  onFieldClick,
  onPanView,
}: FieldSvgProps) {
  const patternId = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [zoneDrag, setZoneDrag] = useState<ZoneDragState | null>(null);
  const [annDrag, setAnnDrag] = useState<AnnotationDragState | null>(null);
  const [shapeHandleDrag, setShapeHandleDrag] = useState<ShapeHandleDragState | null>(null);
  const [jointDrag, setJointDrag] = useState<JointDragState | null>(null);
  const [panning, setPanning] = useState(false);
  const panStateRef = useRef<{
    pointerId: number;
    startClientY: number;
    startOffsetY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const surface = resolveSurface(diagram.surfaceId, diagram.format);
  const isFootballSurface = surface.renderer === 'football';
  const formatDef = FORMATS[diagram.format] ?? FORMATS['11-man tackle'];
  const activeFieldWidth = isFootballSurface ? formatDef.width : surface.width;
  const halfW = activeFieldWidth / 2;
  const fieldGeom = resolveFieldGeometry(diagram);
  const footballVp = computeFieldViewport(diagram);
  const dirX = isFootballSurface ? footballVp.dirX : 1;
  const dirY = isFootballSurface ? footballVp.dirY : diagram.flipVertical ? -1 : 1;
  const topYards = isFootballSurface ? footballVp.topYards : surface.minY - 1.8;
  const bottomYards = isFootballSurface ? footballVp.bottomYards : surface.maxY + 1.8;
  const viewOffsetY = isFootballSurface ? footballVp.viewOffsetY : 0;
  const minViewOffsetY = isFootballSurface ? footballVp.minViewOffsetY : 0;
  const maxViewOffsetY = isFootballSurface ? footballVp.maxViewOffsetY : 0;
  const spanYards = bottomYards - topYards;

  // Offense-relative Yards -> SVG-Koordinaten
  const toSvg = (yardX: number, yardY: number): [number, number] => [
    yardX * dirX * SCALE,
    yardY * dirY * SCALE,
  ];

  // SVG-Koordinaten -> Offense-relative Yards
  const toYards = (svgX: number, svgY: number): [number, number] => [
    (svgX / SCALE) * dirX,
    (svgY / SCALE) * dirY,
  ];

  const minX = -(halfW + PAD_X_YARDS) * SCALE;
  const widthSvg = (activeFieldWidth + PAD_X_YARDS * 2) * SCALE;
  const minY = topYards * SCALE;
  const heightSvg = spanYards * SCALE;

  const ballShift = hashShiftYards(formatDef, diagram.ballHash);
  const [ballSvgX, ballSvgY] = toSvg(ballShift, 0);

  const clientToSvgCoords = (clientX: number, clientY: number): [number, number] | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const transformed = pt.matrixTransform(ctm.inverse());
    return [transformed.x, transformed.y];
  };

  const clampYardY = (rawYardY: number, margin: number): number => {
    if (!isFootballSurface) {
      return roundHalfYard(
        Math.max(surface.minY + margin, Math.min(surface.maxY - margin, rawYardY))
      );
    }
    // Spieler bleibt stets innerhalb beider Endzonen-Rücklinien des realen Felds
    const clampedFieldOffY = Math.max(
      fieldGeom.oppEndzoneBackY + 0.5,
      Math.min(fieldGeom.ownEndzoneBackY - 0.5, rawYardY)
    );
    const screenY = clampedFieldOffY * dirY;
    const clampedScreenY = Math.max(topYards + margin, Math.min(bottomYards - margin, screenY));
    return roundHalfYard(clampedScreenY * dirY);
  };

  const selectedPlayer = selectedPlayerId
    ? diagram.players.find((p) => p.id === selectedPlayerId) ?? null
    : null;

  const handlePointerDownPlayer = (e: React.PointerEvent, player: DiagramPlayer) => {
    if (!interactive) return;
    e.stopPropagation();

    // Issue #10: Im Man-to-Man-Zeichenmodus klickt der Coach direkt auf den zu deckenden Gegenspieler
    if (
      !readOnly &&
      drawingMode &&
      drawingRouteKind === 'man' &&
      selectedPlayer &&
      player.side !== selectedPlayer.side &&
      onLinkManTarget
    ) {
      onLinkManTarget(player.id);
      return;
    }

    onSelectPlayer?.(player.id);
    // Issue #3: Sowohl eigene Spieler als auch Gegner-Dummies sind frei verschiebbar
    if (readOnly || drawingMode) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDraggingId(player.id);
  };

  const handlePointerMovePlayer = (e: React.PointerEvent, player: DiagramPlayer) => {
    if (!interactive || readOnly || draggingId !== player.id) return;
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const clampedX = Math.max(-(halfW - 0.8), Math.min(halfW - 0.8, roundHalfYard(rawYx)));
    const clampedY = clampYardY(rawYy, 1);
    onMovePlayer?.(player.id, clampedX, clampedY);
  };

  const handlePointerUpPlayer = (e: React.PointerEvent) => {
    if (draggingId) {
      try {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      } catch {
        // Pointer war bereits freigegeben
      }
      setDraggingId(null);
    }
  };

  // Issue #4: Defensive Zonen direkt auf dem Feld verschieben & über Handles skalieren
  const handlePointerDownZone = (
    e: React.PointerEvent,
    player: DiagramPlayer,
    mode: ZoneDragState['mode']
  ) => {
    if (!interactive || readOnly || drawingMode || !onUpdateZone) return;
    e.stopPropagation();
    onSelectPlayer?.(player.id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setZoneDrag({ playerId: player.id, mode, pointerId: e.pointerId });
  };

  const handlePointerMoveZone = (e: React.PointerEvent, player: DiagramPlayer) => {
    if (!zoneDrag || zoneDrag.playerId !== player.id || !onUpdateZone || !player.route) return;
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const [originX, originY] = getRouteOrigin(player);
    const lastOffset = player.route.points[player.route.points.length - 1] ?? [0, 0];
    const centerX = originX + lastOffset[0];
    const centerY = originY + lastOffset[1];

    if (zoneDrag.mode === 'move') {
      const nextX = Math.max(-(halfW - 1), Math.min(halfW - 1, roundHalfYard(rawYx)));
      const nextY = clampYardY(rawYy, 1);
      onUpdateZone(player.id, { centerX: nextX, centerY: nextY });
    } else if (zoneDrag.mode === 'resize-x') {
      const nextRx = Math.max(
        MIN_ZONE_RADIUS,
        Math.min(MAX_ZONE_RADIUS_X, roundHalfYard(Math.abs(rawYx - centerX)))
      );
      onUpdateZone(player.id, { zoneRadius: nextRx });
    } else if (zoneDrag.mode === 'resize-y') {
      const nextRy = Math.max(
        MIN_ZONE_RADIUS,
        Math.min(MAX_ZONE_RADIUS_Y, roundHalfYard(Math.abs(rawYy - centerY)))
      );
      onUpdateZone(player.id, { zoneRadiusY: nextRy });
    }
  };

  const handlePointerUpZone = (e: React.PointerEvent) => {
    if (!zoneDrag) return;
    suppressClickRef.current = true;
    try {
      (e.currentTarget as Element).releasePointerCapture(zoneDrag.pointerId);
    } catch {
      // Bereits freigegeben
    }
    setZoneDrag(null);
  };

  const handlePointerDownAnnotation = (e: React.PointerEvent, ann: DiagramAnnotation) => {
    if (!interactive || annotationToolActive || drawingMode) return;
    e.stopPropagation();
    onSelectAnnotation?.(ann.id);
    if (readOnly || !onMoveAnnotation) return;
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [yx, yy] = toYards(svgCoords[0], svgCoords[1]);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setAnnDrag({
      annotationId: ann.id,
      pointerId: e.pointerId,
      lastYardX: roundHalfYard(yx),
      lastYardY: roundHalfYard(yy),
      moved: false,
    });
  };

  const handlePointerMoveAnnotation = (e: React.PointerEvent, ann: DiagramAnnotation) => {
    if (!annDrag || annDrag.annotationId !== ann.id || !onMoveAnnotation) return;
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const nextYx = roundHalfYard(rawYx);
    const nextYy = roundHalfYard(rawYy);
    const dx = Math.round((nextYx - annDrag.lastYardX) * 2) / 2;
    const dy = Math.round((nextYy - annDrag.lastYardY) * 2) / 2;
    if (dx !== 0 || dy !== 0) {
      onMoveAnnotation(ann.id, dx, dy);
      setAnnDrag((prev) =>
        prev
          ? { ...prev, lastYardX: nextYx, lastYardY: nextYy, moved: true }
          : null
      );
    }
  };

  const handlePointerUpAnnotation = (e: React.PointerEvent) => {
    if (!annDrag) return;
    if (annDrag.moved) {
      suppressClickRef.current = true;
    }
    try {
      (e.currentTarget as Element).releasePointerCapture(annDrag.pointerId);
    } catch {
      // Bereits freigegeben
    }
    setAnnDrag(null);
  };

  const handlePointerDownShapeHandle = (
    e: React.PointerEvent,
    ann: ShapeAnnotation,
    handle: ShapeHandleKey
  ) => {
    if (!interactive || readOnly || drawingMode || annotationToolActive || !onResizeShapeAnnotation) {
      return;
    }
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setShapeHandleDrag({
      annotationId: ann.id,
      handle,
      pointerId: e.pointerId,
      anchorLeft: ann.x - ann.width / 2,
      anchorRight: ann.x + ann.width / 2,
      anchorTop: ann.y - ann.height / 2,
      anchorBottom: ann.y + ann.height / 2,
      origX: ann.x,
      origW: ann.width,
    });
  };

  const handlePointerMoveShapeHandle = (e: React.PointerEvent, ann: ShapeAnnotation) => {
    if (!shapeHandleDrag || shapeHandleDrag.annotationId !== ann.id || !onResizeShapeAnnotation) {
      return;
    }
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const curX = Math.max(-halfW, Math.min(halfW, roundHalfYard(rawYx)));
    const curY = clampYardY(rawYy, 0.5);
    const { handle, anchorLeft, anchorRight, anchorTop, anchorBottom, origX, origW } =
      shapeHandleDrag;

    const clampW = (w: number) => Math.max(1.5, Math.min(50, roundHalfYard(w)));
    const clampH = (h: number) => Math.max(1.5, Math.min(80, roundHalfYard(h)));

    let nextX = ann.x;
    let nextY = ann.y;
    let nextW = ann.width;
    let nextH = ann.height;

    if (handle === 'nw') {
      nextW = clampW(anchorRight - curX);
      nextH = clampH(anchorBottom - curY);
      nextX = roundHalfYard(anchorRight - nextW / 2);
      nextY = roundHalfYard(anchorBottom - nextH / 2);
    } else if (handle === 'ne') {
      nextW = clampW(curX - anchorLeft);
      nextH = clampH(anchorBottom - curY);
      nextX = roundHalfYard(anchorLeft + nextW / 2);
      nextY = roundHalfYard(anchorBottom - nextH / 2);
    } else if (handle === 'sw' || handle === 'bl') {
      nextW = clampW(anchorRight - curX);
      nextH = clampH(curY - anchorTop);
      nextX = roundHalfYard(anchorRight - nextW / 2);
      nextY = roundHalfYard(anchorTop + nextH / 2);
    } else if (handle === 'se' || handle === 'br') {
      nextW = clampW(curX - anchorLeft);
      nextH = clampH(curY - anchorTop);
      nextX = roundHalfYard(anchorLeft + nextW / 2);
      nextY = roundHalfYard(anchorTop + nextH / 2);
    } else if (handle === 'top') {
      nextW = origW;
      nextH = clampH(anchorBottom - curY);
      nextX = origX;
      nextY = roundHalfYard(anchorBottom - nextH / 2);
    }

    onResizeShapeAnnotation(ann.id, { x: nextX, y: nextY, width: nextW, height: nextH });
  };

  const handlePointerUpShapeHandle = (e: React.PointerEvent) => {
    if (!shapeHandleDrag) return;
    suppressClickRef.current = true;
    try {
      (e.currentTarget as Element).releasePointerCapture(shapeHandleDrag.pointerId);
    } catch {
      // Bereits freigegeben
    }
    setShapeHandleDrag(null);
  };

  const handlePointerDownJoint = (
    e: React.PointerEvent,
    kind: AnnotationAnchor['kind'],
    targetId: string,
    pointIndex: number,
    locked = false
  ) => {
    if (!interactive || drawingMode || annotationToolActive) return;
    e.stopPropagation();
    onSelectJoint?.({ kind, targetId, pointIndex });
    if (readOnly || locked) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setJointDrag({
      kind,
      targetId,
      pointIndex,
      pointerId: e.pointerId,
      moved: false,
    });
  };

  const handlePointerMoveJoint = (e: React.PointerEvent) => {
    if (!jointDrag) return;
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const clampedX = Math.max(-halfW, Math.min(halfW, roundHalfYard(rawYx)));
    const clampedY = clampYardY(rawYy, 0.5);

    if (jointDrag.kind === 'annotation' && onMoveAnnotationPoint) {
      onMoveAnnotationPoint(jointDrag.targetId, jointDrag.pointIndex, clampedX, clampedY);
      if (!jointDrag.moved) {
        setJointDrag((prev) => (prev ? { ...prev, moved: true } : null));
      }
      return;
    }

    if (jointDrag.kind === 'playerRoute' && onMovePlayerRoutePoint) {
      const player = diagram.players.find((p) => p.id === jointDrag.targetId);
      if (!player) return;
      const [ox, oy] = getRouteOrigin(player);
      const relX = roundHalfYard(clampedX - ox);
      const relY = roundHalfYard(clampedY - oy);
      onMovePlayerRoutePoint(jointDrag.targetId, jointDrag.pointIndex, relX, relY);
      if (!jointDrag.moved) {
        setJointDrag((prev) => (prev ? { ...prev, moved: true } : null));
      }
      return;
    }

    if (jointDrag.kind === 'playerMotion' && onMovePlayerMotionPoint) {
      const player = diagram.players.find((p) => p.id === jointDrag.targetId);
      if (!player) return;
      const relX = roundHalfYard(clampedX - player.x);
      const relY = roundHalfYard(clampedY - player.y);
      onMovePlayerMotionPoint(jointDrag.targetId, jointDrag.pointIndex, relX, relY);
      if (!jointDrag.moved) {
        setJointDrag((prev) => (prev ? { ...prev, moved: true } : null));
      }
    }
  };

  const handlePointerUpJoint = (e: React.PointerEvent) => {
    if (!jointDrag) return;
    if (jointDrag.moved) {
      suppressClickRef.current = true;
    }
    try {
      (e.currentTarget as Element).releasePointerCapture(jointDrag.pointerId);
    } catch {
      // Bereits freigegeben
    }
    setJointDrag(null);
  };

  const handleDoubleClickAnnotationPath = (
    e: React.MouseEvent,
    annotationId: string
  ) => {
    if (!interactive || readOnly || drawingMode || annotationToolActive || !onInsertAnnotationPoint) {
      return;
    }
    e.stopPropagation();
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const clampedX = Math.max(-halfW, Math.min(halfW, roundHalfYard(rawYx)));
    const clampedY = clampYardY(rawYy, 0.5);
    onInsertAnnotationPoint(annotationId, clampedX, clampedY);
  };

  const handleDoubleClickPlayerRoute = (e: React.MouseEvent, player: DiagramPlayer) => {
    if (!interactive || readOnly || drawingMode || annotationToolActive || !onInsertPlayerRoutePoint) {
      return;
    }
    e.stopPropagation();
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const clampedX = Math.max(-halfW, Math.min(halfW, roundHalfYard(rawYx)));
    const clampedY = clampYardY(rawYy, 0.5);
    const [ox, oy] = getRouteOrigin(player);
    onInsertPlayerRoutePoint(player.id, roundHalfYard(clampedX - ox), roundHalfYard(clampedY - oy));
  };

  const handleDoubleClickPlayerMotion = (e: React.MouseEvent, player: DiagramPlayer) => {
    if (!interactive || readOnly || drawingMode || annotationToolActive || !onInsertPlayerMotionPoint) {
      return;
    }
    e.stopPropagation();
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const clampedX = Math.max(-halfW, Math.min(halfW, roundHalfYard(rawYx)));
    const clampedY = clampYardY(rawYy, 0.5);
    onInsertPlayerMotionPoint(
      player.id,
      roundHalfYard(clampedX - player.x),
      roundHalfYard(clampedY - player.y)
    );
  };

  const handlePointerDownField = (e: React.PointerEvent<SVGSVGElement>) => {
    if (
      !interactive ||
      readOnly ||
      drawingMode ||
      annotationToolActive ||
      !panMode ||
      !onPanView ||
      draggingId ||
      zoneDrag ||
      annDrag ||
      shapeHandleDrag ||
      jointDrag
    ) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    panStateRef.current = {
      pointerId: e.pointerId,
      startClientY: e.clientY,
      startOffsetY: viewOffsetY,
      moved: false,
    };
    setPanning(true);
  };

  const handlePointerMoveField = (e: React.PointerEvent<SVGSVGElement>) => {
    const pan = panStateRef.current;
    if (!pan || !onPanView) return;
    const deltaPx = e.clientY - pan.startClientY;
    if (!pan.moved && Math.abs(deltaPx) < 4) return;
    pan.moved = true;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return;
    const deltaYards = (deltaPx / rect.height) * spanYards;
    const nextOffset = Math.max(
      minViewOffsetY,
      Math.min(maxViewOffsetY, roundHalfYard(pan.startOffsetY - deltaYards))
    );
    if (nextOffset !== viewOffsetY) {
      onPanView(nextOffset);
    }
  };

  const handlePointerUpField = (e: React.PointerEvent<SVGSVGElement>) => {
    const pan = panStateRef.current;
    if (!pan) return;
    if (pan.moved) {
      suppressClickRef.current = true;
    }
    try {
      e.currentTarget.releasePointerCapture(pan.pointerId);
    } catch {
      // Bereits freigegeben
    }
    panStateRef.current = null;
    setPanning(false);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    if ((drawingMode || annotationToolActive) && !readOnly) {
      const clampedX = Math.max(-(halfW - 0.5), Math.min(halfW - 0.5, roundHalfYard(rawYx)));
      const clampedY = clampYardY(rawYy, 0.5);
      onFieldClick?.(clampedX, clampedY);
      return;
    }
    onSelectPlayer?.(null);
    onSelectAnnotation?.(null);
    onSelectJoint?.(null);
  };

  // Reales Footballfeld (100 yd + 2×10 yd Endzonen bei Tackle; 50 yd + 2×10 yd bei 5v5 Flag)
  const fieldLen = fieldGeom.fieldLengthYards;
  const midfieldYard = fieldLen / 2;
  const losYardLine = fieldGeom.losYardLine;

  const ownGoalSvgY = fieldGeom.ownGoalLineY * dirY * SCALE;
  const ownBackSvgY = fieldGeom.ownEndzoneBackY * dirY * SCALE;
  const oppGoalSvgY = fieldGeom.oppGoalLineY * dirY * SCALE;
  const oppBackSvgY = fieldGeom.oppEndzoneBackY * dirY * SCALE;

  const fieldOuterTopSvg = Math.min(ownBackSvgY, oppBackSvgY);
  const fieldOuterBottomSvg = Math.max(ownBackSvgY, oppBackSvgY);
  const fieldOuterHeightSvg = fieldOuterBottomSvg - fieldOuterTopSvg;

  // Sichtbarer Bereich realer Yardlinien (1..fieldLen-1)
  const visFyA = losYardLine - topYards * dirY;
  const visFyB = losYardLine - bottomYards * dirY;
  const minVisFy = Math.max(1, Math.floor(Math.min(visFyA, visFyB)) - 1);
  const maxVisFy = Math.min(fieldLen - 1, Math.ceil(Math.max(visFyA, visFyB)) + 1);

  const yardLines: Array<{ fieldYard: number; svgY: number; isTen: boolean; isMidfield: boolean }> = [];
  const hashSegments: string[] = [];
  const sidelineTickLen = 7;
  const innerHashHalf = 5;

  for (let fy = minVisFy; fy <= maxVisFy; fy += 1) {
    const offenseY = losYardLine - fy;
    const svgY = offenseY * dirY * SCALE;
    if (fy % 5 === 0) {
      yardLines.push({
        fieldYard: fy,
        svgY,
        isTen: fy % 10 === 0,
        isMidfield: fy === midfieldYard,
      });
    } else {
      const yStr = svgY.toFixed(1);
      // Sideline 1-Yard-Ticks links & rechts
      hashSegments.push(
        `M ${(-halfW * SCALE).toFixed(1)} ${yStr} h ${sidelineTickLen}`,
        `M ${(halfW * SCALE - sidelineTickLen).toFixed(1)} ${yStr} h ${sidelineTickLen}`
      );
      // Innere Hashmarks (11-Man & 9-Man Tackle)
      if (formatDef.hash) {
        const hx = formatDef.hash * SCALE;
        hashSegments.push(
          `M ${(-hx - innerHashHalf).toFixed(1)} ${yStr} h ${innerHashHalf * 2}`,
          `M ${(hx - innerHashHalf).toFixed(1)} ${yStr} h ${innerHashHalf * 2}`
        );
      }
    }
  }
  const hashPathD = hashSegments.join(' ');

  // Klassische Football-Yard-Zahlen (10–50–10 bei Tackle; 10–20–25–20–10 bei Flag)
  const numberYardMarks =
    fieldLen === 100 ? [10, 20, 30, 40, 50, 60, 70, 80, 90] : [10, 20, 25, 30, 40];
  const visibleYardNumbers = numberYardMarks
    .filter((fy) => fy >= minVisFy - 2 && fy <= maxVisFy + 2)
    .map((fy) => {
      const offenseY = losYardLine - fy;
      const svgY = offenseY * dirY * SCALE;
      const displayNum = fy === midfieldYard ? midfieldYard : Math.min(fy, fieldLen - fy);
      // Richtungspfeil zeigt immer zur näheren Goalline (nicht an der Mittellinie)
      const arrowDirY: -1 | 0 | 1 =
        fy === midfieldYard ? 0 : fy < midfieldYard ? (dirY === 1 ? 1 : -1) : dirY === 1 ? -1 : 1;
      return { fieldYard: fy, svgY, displayNum, arrowDirY };
    });

  // Beide 10-Yard-Endzonen (nur rendern, wenn im sichtbaren Viewport)
  const visibleEndzones = [
    {
      key: 'opp',
      goalSvgY: oppGoalSvgY,
      backSvgY: oppBackSvgY,
      top: Math.min(oppGoalSvgY, oppBackSvgY),
      height: Math.abs(oppBackSvgY - oppGoalSvgY),
      inwardSign: oppGoalSvgY < oppBackSvgY ? -1 : 1,
    },
    {
      key: 'own',
      goalSvgY: ownGoalSvgY,
      backSvgY: ownBackSvgY,
      top: Math.min(ownGoalSvgY, ownBackSvgY),
      height: Math.abs(ownBackSvgY - ownGoalSvgY),
      inwardSign: ownGoalSvgY < ownBackSvgY ? -1 : 1,
    },
  ].filter((ez) => ez.top + ez.height >= minY - SCALE && ez.top <= minY + heightSvg + SCALE);

  // Farben angepasst für Screen (SidelineOS-Tokens) vs. Druck (Schwarz/Weiß)
  const fieldBg = printMode ? '#ffffff' : 'var(--sl-bg-canvas)';
  const fieldSurface = printMode ? '#ffffff' : 'var(--sl-bg-surface)';
  const lineColor = printMode ? '#94a3b8' : 'var(--sl-border-strong)';
  const numberColor = printMode ? '#64748b' : 'var(--sl-text-subtle)';
  const goalLineColor = printMode ? '#0f172a' : 'var(--sl-text-heading)';
  const losColor = printMode ? '#0f172a' : 'var(--sl-accent)';
  const offenseColor = printMode ? '#111827' : 'var(--sl-text-heading)';
  const defenseColor = printMode ? '#b91c1c' : '#ef4444';
  const manColor = printMode ? '#991b1b' : '#f97316';
  const routeMotionColor = printMode ? '#475569' : 'var(--sl-text-muted)';
  const zoneFill = printMode ? 'rgba(185, 28, 28, 0.12)' : 'rgba(239, 68, 68, 0.16)';
  const endzoneFill = printMode ? 'rgba(15, 23, 42, 0.05)' : 'rgba(245, 158, 11, 0.08)';
  const endzoneStripe = printMode ? 'rgba(15, 23, 42, 0.09)' : 'rgba(245, 158, 11, 0.14)';

  // Sanfte Skalierung von Spielern/Ball bei weit aufgezogenem Feld (Special Teams / Gesamtfeld)
  const iconScale =
    !compact && spanYards > 45 ? Math.min(1.65, 1 + (spanYards - 45) / 110) : 1;
  const routeScale = !compact && spanYards > 55 ? Math.min(1.45, 1 + (spanYards - 55) / 140) : 1;
  const playerRadius = (compact ? 13 : 15) * iconScale;
  const labelFontSize = (compact ? 10 : 11) * iconScale;
  const numberOffsetX = (halfW > 20 ? halfW - 7.5 : halfW * 0.65) * SCALE;
  const numberFontSize = compact ? 18 : formatDef.width >= 40 ? 30 : 22;

  const sortedPlayers = [...diagram.players].sort((a, b) => {
    const aPrimary = a.side === diagram.primarySide ? 1 : 0;
    const bPrimary = b.side === diagram.primarySide ? 1 : 0;
    return aPrimary - bPrimary;
  });

  const losDisplayLabel = formatYardLineLabel(losYardLine, fieldLen);

  const renderSoccerEnd = (goalYards: number, inwardSign: 1 | -1, keyPrefix: string) => {
    const goalSvgY = goalYards * dirY * SCALE;
    const inSign = (inwardSign * dirY) as 1 | -1;
    const goalHalfW = 3.7 * SCALE;
    const goalDepth = 1.25 * SCALE;
    const goalRectY = inSign > 0 ? goalSvgY - goalDepth : goalSvgY;
    const box6HalfW = 7 * SCALE;
    const box6Depth = 4.2 * SCALE;
    const box16HalfW = 14 * SCALE;
    const box16Depth = 11.5 * SCALE;
    const penSpotY = goalSvgY + inSign * 8 * SCALE;
    const penArcR = 6 * SCALE;
    const penBoxEdgeY = goalSvgY + inSign * box16Depth;
    const penArcDx = Math.sqrt(6 * 6 - 3.5 * 3.5) * SCALE;
    const penArcSweep = inSign > 0 ? 0 : 1;
    const cornerR = 1.25 * SCALE;
    const leftX = -halfW * SCALE;
    const rightX = halfW * SCALE;

    return (
      <g key={`soccer-end-${keyPrefix}`} pointerEvents="none">
        {/* Torrahmen außerhalb der Torlinie */}
        <rect
          x={-goalHalfW}
          y={goalRectY}
          width={goalHalfW * 2}
          height={goalDepth}
          fill={printMode ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.08)'}
          stroke={goalLineColor}
          strokeWidth={2.4}
        />
        {/* 16m-Strafraum */}
        <rect
          x={-box16HalfW}
          y={inSign > 0 ? goalSvgY : goalSvgY - box16Depth}
          width={box16HalfW * 2}
          height={box16Depth}
          fill="none"
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.85 : 0.6}
          strokeWidth={1.8}
        />
        {/* 5m-Torraum */}
        <rect
          x={-box6HalfW}
          y={inSign > 0 ? goalSvgY : goalSvgY - box6Depth}
          width={box6HalfW * 2}
          height={box6Depth}
          fill="none"
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.8 : 0.55}
          strokeWidth={1.6}
        />
        {/* Elfmeterpunkt */}
        <circle
          cx={0}
          cy={penSpotY}
          r={2.8}
          fill={goalLineColor}
          fillOpacity={printMode ? 0.9 : 0.72}
        />
        {/* Strafraum-Teilkreis */}
        <path
          d={`M ${(-penArcDx).toFixed(1)} ${penBoxEdgeY.toFixed(1)} A ${penArcR.toFixed(1)} ${penArcR.toFixed(1)} 0 0 ${penArcSweep} ${penArcDx.toFixed(1)} ${penBoxEdgeY.toFixed(1)}`}
          fill="none"
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.8 : 0.58}
          strokeWidth={1.6}
        />
        {/* Eck-Viertelkreise */}
        <path
          d={`M ${(leftX + cornerR).toFixed(1)} ${goalSvgY.toFixed(1)} A ${cornerR.toFixed(1)} ${cornerR.toFixed(1)} 0 0 ${inSign > 0 ? 1 : 0} ${leftX.toFixed(1)} ${(goalSvgY + inSign * cornerR).toFixed(1)}`}
          fill="none"
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.75 : 0.52}
          strokeWidth={1.4}
        />
        <path
          d={`M ${(rightX - cornerR).toFixed(1)} ${goalSvgY.toFixed(1)} A ${cornerR.toFixed(1)} ${cornerR.toFixed(1)} 0 0 ${inSign > 0 ? 0 : 1} ${rightX.toFixed(1)} ${(goalSvgY + inSign * cornerR).toFixed(1)}`}
          fill="none"
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.75 : 0.52}
          strokeWidth={1.4}
        />
      </g>
    );
  };

  const renderNonFootballPitch = () => {
    const pitchY1 = surface.minY * dirY * SCALE;
    const pitchY2 = surface.maxY * dirY * SCALE;
    const pitchTop = Math.min(pitchY1, pitchY2);
    const pitchHeight = Math.abs(pitchY2 - pitchY1);
    const pitchWidth = surface.width * SCALE;

    if (surface.renderer === 'drill_grid') {
      const vLines: number[] = [];
      for (let x = -Math.floor(halfW / 5) * 5; x <= Math.floor(halfW / 5) * 5; x += 5) {
        vLines.push(x);
      }
      const hLines: number[] = [];
      for (let y = Math.ceil(surface.minY / 5) * 5; y <= Math.floor(surface.maxY / 5) * 5; y += 5) {
        hLines.push(y);
      }
      return (
        <g pointerEvents="none">
          <rect
            x={-halfW * SCALE}
            y={pitchTop}
            width={pitchWidth}
            height={pitchHeight}
            fill={fieldSurface}
            stroke={goalLineColor}
            strokeOpacity={printMode ? 0.85 : 0.55}
            strokeWidth={2.2}
            rx={4}
          />
          {vLines.map((x) => (
            <line
              key={`dg-v-${x}`}
              x1={x * SCALE}
              y1={pitchTop}
              x2={x * SCALE}
              y2={pitchTop + pitchHeight}
              stroke={x === 0 ? goalLineColor : lineColor}
              strokeWidth={x === 0 ? 1.5 : 1}
              strokeDasharray={x === 0 ? '6 4' : undefined}
              strokeOpacity={x === 0 ? (printMode ? 0.6 : 0.38) : printMode ? 0.55 : 0.35}
            />
          ))}
          {hLines.map((y) => (
            <line
              key={`dg-h-${y}`}
              x1={-halfW * SCALE}
              y1={y * dirY * SCALE}
              x2={halfW * SCALE}
              y2={y * dirY * SCALE}
              stroke={y === 0 ? goalLineColor : lineColor}
              strokeWidth={y === 0 ? 1.5 : 1}
              strokeDasharray={y === 0 ? '6 4' : undefined}
              strokeOpacity={y === 0 ? (printMode ? 0.6 : 0.38) : printMode ? 0.55 : 0.35}
            />
          ))}
          {/* Mittelkreuz */}
          <circle
            cx={0}
            cy={0}
            r={4}
            fill="none"
            stroke={goalLineColor}
            strokeOpacity={printMode ? 0.65 : 0.45}
            strokeWidth={1.4}
          />
          {!compact && (
            <text
              x={-halfW * SCALE + 10}
              y={pitchTop + 16}
              fill={numberColor}
              fillOpacity={0.65}
              fontSize={10}
              fontWeight={700}
              fontFamily="var(--font-mono)"
            >
              5-YD RASTER
            </text>
          )}
        </g>
      );
    }

    if (surface.renderer === 'soccer_half') {
      const halfwaySvgY = surface.maxY * dirY * SCALE;
      const centerR = 6 * SCALE;
      // Halbkreis zeigt nach innen ins Halbfeld (-dirY)
      const semiSweep = dirY > 0 ? 1 : 0;
      return (
        <g pointerEvents="none">
          <rect
            x={-halfW * SCALE}
            y={pitchTop}
            width={pitchWidth}
            height={pitchHeight}
            fill={fieldSurface}
            stroke={goalLineColor}
            strokeOpacity={printMode ? 0.9 : 0.65}
            strokeWidth={2.2}
          />
          {renderSoccerEnd(surface.minY, 1, 'half-top')}
          {/* Mittellinie & Anstoß-Halbkreis */}
          <line
            x1={-halfW * SCALE}
            y1={halfwaySvgY}
            x2={halfW * SCALE}
            y2={halfwaySvgY}
            stroke={goalLineColor}
            strokeOpacity={printMode ? 0.9 : 0.65}
            strokeWidth={2}
          />
          <path
            d={`M ${(-centerR).toFixed(1)} ${halfwaySvgY.toFixed(1)} A ${centerR.toFixed(1)} ${centerR.toFixed(1)} 0 0 ${semiSweep} ${centerR.toFixed(1)} ${halfwaySvgY.toFixed(1)}`}
            fill="none"
            stroke={goalLineColor}
            strokeOpacity={printMode ? 0.85 : 0.6}
            strokeWidth={1.8}
          />
          <circle
            cx={0}
            cy={halfwaySvgY}
            r={3}
            fill={goalLineColor}
            fillOpacity={printMode ? 0.9 : 0.72}
          />
        </g>
      );
    }

    // soccer_full
    const centerR = 6 * SCALE;
    return (
      <g pointerEvents="none">
        <rect
          x={-halfW * SCALE}
          y={pitchTop}
          width={pitchWidth}
          height={pitchHeight}
          fill={fieldSurface}
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.9 : 0.65}
          strokeWidth={2.2}
        />
        {/* Mittellinie, Mittelkreis & Anstoßpunkt */}
        <line
          x1={-halfW * SCALE}
          y1={0}
          x2={halfW * SCALE}
          y2={0}
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.85 : 0.6}
          strokeWidth={1.8}
        />
        <circle
          cx={0}
          cy={0}
          r={centerR}
          fill="none"
          stroke={goalLineColor}
          strokeOpacity={printMode ? 0.85 : 0.6}
          strokeWidth={1.8}
        />
        <circle
          cx={0}
          cy={0}
          r={3.2}
          fill={goalLineColor}
          fillOpacity={printMode ? 0.9 : 0.72}
        />
        {renderSoccerEnd(surface.minY, 1, 'full-top')}
        {renderSoccerEnd(surface.maxY, -1, 'full-bottom')}
      </g>
    );
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`${minX} ${minY} ${widthSvg} ${heightSvg}`}
      preserveAspectRatio="xMidYMid meet"
      onClick={handleSvgClick}
      onPointerDown={handlePointerDownField}
      onPointerMove={handlePointerMoveField}
      onPointerUp={handlePointerUpField}
      onPointerCancel={handlePointerUpField}
      role="img"
      aria-label={
        isFootballSurface
          ? `Football-Felddiagramm (${formatDef.labelDe}, LOS ${losDisplayLabel})`
          : `Spielfeld-Diagramm (${surface.labelDe})`
      }
      className={`w-full h-auto block select-none ${
        interactive && (drawingMode || annotationToolActive)
          ? 'cursor-crosshair'
          : interactive && !readOnly && panMode && onPanView && (minViewOffsetY !== 0 || maxViewOffsetY !== 0)
            ? panning
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
      } ${className}`}
    >
      {isFootballSurface && visibleEndzones.length > 0 && (
        <defs>
          <pattern
            id={`ez-hatch-${patternId}`}
            width="18"
            height="18"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="18" height="18" fill={endzoneFill} />
            <line x1="0" y1="0" x2="0" y2="18" stroke={endzoneStripe} strokeWidth="4" />
          </pattern>
        </defs>
      )}

      {/* Außenbereich */}
      <rect x={minX} y={minY} width={widthSvg} height={heightSvg} fill={fieldBg} />

      {!isFootballSurface ? (
        renderNonFootballPitch()
      ) : (
        <>
          {/* Exakte Football-Spielfeldfläche (inkl. beider 10-yd-Endzonen) */}
          <rect
            x={-halfW * SCALE}
            y={fieldOuterTopSvg}
            width={formatDef.width * SCALE}
            height={fieldOuterHeightSvg}
            fill={fieldSurface}
            stroke={goalLineColor}
            strokeOpacity={printMode ? 0.85 : 0.45}
            strokeWidth={2.2}
          />

          {/* Beide 10-Yard-Endzonen mit Schraffur, Goalline, End Line & Eck-Pylons (#23) */}
          {visibleEndzones.map((ez) => (
            <g key={`endzone-${ez.key}`}>
              <rect
                x={-halfW * SCALE}
                y={ez.top}
                width={formatDef.width * SCALE}
                height={ez.height}
                fill={`url(#ez-hatch-${patternId})`}
              />

              <text
                x={0}
                y={ez.top + ez.height / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fill={numberColor}
                fillOpacity={printMode ? 0.45 : 0.32}
                fontSize={compact ? 22 : formatDef.width >= 40 ? 38 : 26}
                fontWeight={800}
                letterSpacing="0.45em"
                fontFamily="var(--font-display, sans-serif)"
              >
                ENDZONE
              </text>

              {/* Goalline */}
              <line
                x1={-halfW * SCALE}
                y1={ez.goalSvgY}
                x2={halfW * SCALE}
                y2={ez.goalSvgY}
                stroke={goalLineColor}
                strokeWidth={3.5}
              />

              {/* End Line (Endzonen-Rücklinie) */}
              <line
                x1={-halfW * SCALE}
                y1={ez.backSvgY}
                x2={halfW * SCALE}
                y2={ez.backSvgY}
                stroke={goalLineColor}
                strokeWidth={3}
              />

              {/* 4 orange Eck-Pylons */}
              {[
                [-halfW * SCALE, ez.goalSvgY],
                [halfW * SCALE, ez.goalSvgY],
                [-halfW * SCALE, ez.backSvgY],
                [halfW * SCALE, ez.backSvgY],
              ].map(([px, py], idx) => (
                <rect
                  key={`pylon-${ez.key}-${idx}`}
                  x={px - 4.5}
                  y={py - 4.5}
                  width={9}
                  height={9}
                  rx={1.5}
                  fill="#f97316"
                  stroke={printMode ? '#111827' : '#fff7ed'}
                  strokeWidth={1.2}
                />
              ))}
            </g>
          ))}

          {/* Durchgehende 5- & 10-Yard-Linien sowie Mittellinie */}
          {yardLines.map(({ fieldYard, svgY, isTen, isMidfield }) => (
            <line
              key={`yl-${fieldYard}`}
              x1={-halfW * SCALE}
              y1={svgY}
              x2={halfW * SCALE}
              y2={svgY}
              stroke={isMidfield ? goalLineColor : lineColor}
              strokeWidth={isMidfield ? 2.2 : isTen ? 1.5 : 1}
              strokeOpacity={
                isMidfield
                  ? printMode
                    ? 0.8
                    : 0.55
                  : isTen
                    ? printMode
                      ? 0.85
                      : 0.65
                    : printMode
                      ? 0.65
                      : 0.42
              }
            />
          ))}

          {/* 1-Yard-Hashmarks (innen + Sideline-Ticks) als einzelner performanter SVG-Pfad */}
          {hashPathD && (
            <path
              d={hashPathD}
              fill="none"
              stroke={lineColor}
              strokeWidth={1.1}
              strokeOpacity={printMode ? 0.78 : 0.52}
            />
          )}

          {/* Echte Football-Yard-Nummern (10–50–10) beidseitig gedreht inkl. Richtungspfeil zur Goalline */}
          {visibleYardNumbers.map(({ fieldYard, svgY, displayNum, arrowDirY }) => (
            <g
              key={`num-${fieldYard}`}
              fill={numberColor}
              fillOpacity={printMode ? 0.5 : 0.36}
              pointerEvents="none"
            >
              {/* Linke Feldseite (nach rechts gedreht) */}
              <text
                x={0}
                y={0}
                transform={`translate(${(-numberOffsetX).toFixed(1)}, ${svgY.toFixed(1)}) rotate(90)`}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={numberFontSize}
                fontWeight={800}
                letterSpacing="0.06em"
                fontFamily="var(--font-mono)"
              >
                {displayNum}
              </text>
              {/* Rechte Feldseite (nach links gedreht) */}
              <text
                x={0}
                y={0}
                transform={`translate(${numberOffsetX.toFixed(1)}, ${svgY.toFixed(1)}) rotate(-90)`}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={numberFontSize}
                fontWeight={800}
                letterSpacing="0.06em"
                fontFamily="var(--font-mono)"
              >
                {displayNum}
              </text>
              {/* Richtungspfeile zur näheren Goalline */}
              {arrowDirY !== 0 && !compact && (
                <>
                  <polygon
                    points={
                      arrowDirY > 0
                        ? `0,${numberFontSize * 0.95} -5,${numberFontSize * 0.72} 5,${numberFontSize * 0.72}`
                        : `0,${-numberFontSize * 0.95} -5,${-numberFontSize * 0.72} 5,${-numberFontSize * 0.72}`
                    }
                    transform={`translate(${(-numberOffsetX).toFixed(1)}, ${svgY.toFixed(1)})`}
                  />
                  <polygon
                    points={
                      arrowDirY > 0
                        ? `0,${numberFontSize * 0.95} -5,${numberFontSize * 0.72} 5,${numberFontSize * 0.72}`
                        : `0,${-numberFontSize * 0.95} -5,${-numberFontSize * 0.72} 5,${-numberFontSize * 0.72}`
                    }
                    transform={`translate(${numberOffsetX.toFixed(1)}, ${svgY.toFixed(1)})`}
                  />
                </>
              )}
            </g>
          ))}

          {/* Line of Scrimmage (LOS) */}
          <line
            x1={-halfW * SCALE}
            y1={0}
            x2={halfW * SCALE}
            y2={0}
            stroke={losColor}
            strokeWidth={2 * Math.min(1.5, routeScale)}
            strokeDasharray="8 5"
            strokeOpacity={0.9}
          />
          {!compact && (
            <text
              x={-halfW * SCALE + 12}
              y={-6 * Math.min(1.4, iconScale)}
              fill={losColor}
              fontSize={10 * Math.min(1.5, iconScale)}
              fontWeight={700}
              fontFamily="var(--font-mono)"
              pointerEvents="none"
            >
              LOS · {losDisplayLabel}
            </text>
          )}

          {/* Football an der aktiven Hash */}
          <g transform={`translate(${ballSvgX}, ${ballSvgY}) scale(${iconScale.toFixed(2)})`}>
            <ellipse
              cx={0}
              cy={0}
              rx={7.5}
              ry={4.5}
              fill={printMode ? '#78350f' : '#b45309'}
              stroke={printMode ? '#111827' : '#fde68a'}
              strokeWidth={1.2}
            />
            <line x1={-3} y1={0} x2={3} y2={0} stroke="#ffffff" strokeWidth={1} />
          </g>
        </>
      )}

      {/* Allgemeine Formen-Annotationen (Rechteck, Dreieck, Ellipse — unter Spielern) */}
      {(diagram.annotations ?? [])
        .filter((ann) => ann.kind === 'rect' || ann.kind === 'triangle' || ann.kind === 'ellipse')
        .map((ann) => {
          if (ann.kind !== 'rect' && ann.kind !== 'triangle' && ann.kind !== 'ellipse') return null;
          const [cx, cy] = toSvg(ann.x, ann.y);
          const wSvg = ann.width * SCALE;
          const hSvg = ann.height * SCALE;
          const isSelected = ann.id === selectedAnnotationId && !printMode;
          const strokeColor = printMode ? '#000000' : ann.color ?? DEFAULT_ANNOTATION_COLOR;
          const sw = (ann.strokeWidth ?? DEFAULT_ANNOTATION_STROKE_WIDTH) * (compact ? 0.85 : 1);
          const dash = ann.strokeStyle === 'dashed' ? '7 5' : undefined;
          const fillVal = ann.filled ? strokeColor : 'transparent';
          const fillOp = ann.filled ? (printMode ? 0.12 : 0.2) : 0;

          const shapeEl = (() => {
            if (ann.kind === 'rect') {
              const x0 = cx - wSvg / 2;
              const y0 = cy - hSvg / 2;
              if (ann.strokeStyle === 'wavy') {
                const pts: [number, number][] = [
                  [x0, y0],
                  [x0 + wSvg, y0],
                  [x0 + wSvg, y0 + hSvg],
                  [x0, y0 + hSvg],
                  [x0, y0],
                ];
                return (
                  <path
                    d={buildWavySvgPath(pts, 2.4, 11)}
                    fill={fillVal}
                    fillOpacity={fillOp}
                    stroke={strokeColor}
                    strokeWidth={sw}
                    strokeLinejoin="round"
                  />
                );
              }
              return (
                <rect
                  x={x0}
                  y={y0}
                  width={wSvg}
                  height={hSvg}
                  rx={4}
                  fill={fillVal}
                  fillOpacity={fillOp}
                  stroke={strokeColor}
                  strokeWidth={sw}
                  strokeDasharray={dash}
                />
              );
            }

            if (ann.kind === 'triangle') {
              const top: [number, number] = [cx, cy - hSvg / 2];
              const br: [number, number] = [cx + wSvg / 2, cy + hSvg / 2];
              const bl: [number, number] = [cx - wSvg / 2, cy + hSvg / 2];
              if (ann.strokeStyle === 'wavy') {
                return (
                  <path
                    d={buildWavySvgPath([top, br, bl, top], 2.4, 11)}
                    fill={fillVal}
                    fillOpacity={fillOp}
                    stroke={strokeColor}
                    strokeWidth={sw}
                    strokeLinejoin="round"
                  />
                );
              }
              return (
                <polygon
                  points={`${top[0].toFixed(1)},${top[1].toFixed(1)} ${br[0].toFixed(1)},${br[1].toFixed(1)} ${bl[0].toFixed(1)},${bl[1].toFixed(1)}`}
                  fill={fillVal}
                  fillOpacity={fillOp}
                  stroke={strokeColor}
                  strokeWidth={sw}
                  strokeLinejoin="round"
                  strokeDasharray={dash}
                />
              );
            }

            const rx = wSvg / 2;
            const ry = hSvg / 2;
            if (ann.strokeStyle === 'wavy') {
              const steps = 36;
              const pts: [number, number][] = [];
              for (let s = 0; s <= steps; s += 1) {
                const a = (s / steps) * Math.PI * 2;
                pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
              }
              return (
                <path
                  d={buildWavySvgPath(pts, 2.2, 11)}
                  fill={fillVal}
                  fillOpacity={fillOp}
                  stroke={strokeColor}
                  strokeWidth={sw}
                />
              );
            }
            return (
              <ellipse
                cx={cx}
                cy={cy}
                rx={rx}
                ry={ry}
                fill={fillVal}
                fillOpacity={fillOp}
                stroke={strokeColor}
                strokeWidth={sw}
                strokeDasharray={dash}
              />
            );
          })();

          return (
            <g
              key={ann.id}
              onPointerDown={(e) => handlePointerDownAnnotation(e, ann)}
              onPointerMove={(e) => handlePointerMoveAnnotation(e, ann)}
              onPointerUp={handlePointerUpAnnotation}
              onClick={(e) => e.stopPropagation()}
              className={
                interactive && !readOnly && !drawingMode && !annotationToolActive
                  ? annDrag?.annotationId === ann.id
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : ''
              }
            >
              {shapeEl}
              {isSelected && (
                <rect
                  x={cx - wSvg / 2 - 4}
                  y={cy - hSvg / 2 - 4}
                  width={wSvg + 8}
                  height={hSvg + 8}
                  rx={4}
                  fill="none"
                  stroke="var(--sl-accent)"
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                  pointerEvents="none"
                />
              )}
            </g>
          );
        })}

      {/* Pre-Snap Motions, Routen, Zonen (#4) & Man-to-Man Coverage (#10) */}
      {sortedPlayers.map((player) => {
        const hasMotion = Boolean(player.preSnapMotion && player.preSnapMotion.points.length >= 2);
        const hasRoute = Boolean(player.route && player.route.points.length >= 2);
        if (!hasMotion && !hasRoute) return null;

        const isPrimary = player.side === diagram.primarySide;
        const isSelected = player.id === selectedPlayerId;
        const [originX, originY] = getRouteOrigin(player);

        // 1. Optionale Pre-Snap Motion (verkettbar mit Post-Snap Route, Issue #6)
        const motionNode = (() => {
          if (!hasMotion || !player.preSnapMotion) return null;
          const m = player.preSnapMotion;
          const motionScreenPts = m.points.map(([dx, dy]) => toSvg(player.x + dx, player.y + dy));
          const motionPathD = buildRoutePath(motionScreenPts, m.curved);
          const motionLastPt = motionScreenPts[motionScreenPts.length - 1];
          const motionAngle = endSegmentAngle(motionScreenPts);
          const baseMotionStroke = (m.strokeWidth ?? DEFAULT_ROUTE_STROKE_WIDTH) * routeScale;
          const motionStrokeW = compact
            ? Math.max(1.5, baseMotionStroke * 0.85)
            : isSelected && !printMode
              ? baseMotionStroke + 0.5
              : baseMotionStroke;
          const motionColor = isSelected && !printMode ? 'var(--sl-accent)' : routeMotionColor;

          const canSelectMotion = interactive && !printMode && !drawingMode && !annotationToolActive;
          return (
            <g
              key={`motion-${player.id}`}
              opacity={isPrimary ? 1 : 0.45}
              onPointerDown={
                canSelectMotion
                  ? (e) => {
                      e.stopPropagation();
                      onSelectPlayer?.(player.id);
                    }
                  : undefined
              }
              onClick={canSelectMotion ? (e) => e.stopPropagation() : undefined}
              onDoubleClick={
                canSelectMotion && !readOnly
                  ? (e) => handleDoubleClickPlayerMotion(e, player)
                  : undefined
              }
              className={canSelectMotion ? 'cursor-pointer' : undefined}
            >
              {canSelectMotion && (
                <>
                  <path d={motionPathD} fill="none" stroke="transparent" strokeWidth={14} />
                  <circle cx={motionLastPt[0]} cy={motionLastPt[1]} r={11} fill="transparent" />
                </>
              )}
              {isSelected && !printMode && (
                <path
                  d={motionPathD}
                  fill="none"
                  stroke="var(--sl-accent)"
                  strokeWidth={motionStrokeW + 5}
                  strokeOpacity={0.32}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}
              <path
                d={motionPathD}
                fill="none"
                stroke={motionColor}
                strokeWidth={motionStrokeW}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="7 5"
              />
              {hasRoute ? (
                <circle
                  cx={motionLastPt[0]}
                  cy={motionLastPt[1]}
                  r={compact ? 3 : 4 * routeScale}
                  fill={fieldSurface}
                  stroke={motionColor}
                  strokeWidth={2}
                />
              ) : (
                <polygon
                  points="0,0 -10,-4.5 -10,4.5"
                  fill={motionColor}
                  transform={`translate(${motionLastPt[0]}, ${motionLastPt[1]}) rotate(${(motionAngle * 180) / Math.PI}) scale(${Math.max(0.85, motionStrokeW / DEFAULT_ROUTE_STROKE_WIDTH)})`}
                />
              )}
            </g>
          );
        })();

        // 2. Post-Snap Route / Block / Zone / Man-to-Man
        const routeNode = (() => {
          if (!hasRoute || !player.route) return null;
          const r = player.route;
          const baseStroke = (r.strokeWidth ?? DEFAULT_ROUTE_STROKE_WIDTH) * routeScale;
          const strokeW = compact
            ? Math.max(1.6, baseStroke * 0.85)
            : isSelected && !printMode
              ? baseStroke + 0.6
              : baseStroke;

          // Issue #10: Man-to-Man Coverage-Verbindungslinie + Tag (LOCK / BRACKET / SPY / PRESS / MAN)
          if (r.kind === 'man') {
            const linkedTarget = r.targetPlayerId
              ? diagram.players.find((p) => p.id === r.targetPlayerId) ?? null
              : null;
            const startSvg = toSvg(originX, originY);
            const rawEndSvg = linkedTarget
              ? toSvg(linkedTarget.x, linkedTarget.y)
              : toSvg(
                  originX + r.points[r.points.length - 1][0],
                  originY + r.points[r.points.length - 1][1]
                );
            const dxSvg = rawEndSvg[0] - startSvg[0];
            const dySvg = rawEndSvg[1] - startSvg[1];
            const dist = Math.hypot(dxSvg, dySvg);
            const trimEnd = linkedTarget && dist > playerRadius + 10 ? playerRadius + 6 : 0;
            const endSvg: [number, number] =
              trimEnd > 0
                ? [rawEndSvg[0] - (dxSvg / dist) * trimEnd, rawEndSvg[1] - (dySvg / dist) * trimEnd]
                : rawEndSvg;
            const angle = Math.atan2(endSvg[1] - startSvg[1], endSvg[0] - startSvg[0]);
            const midX = startSvg[0] + (endSvg[0] - startSvg[0]) * 0.52;
            const midY = startSvg[1] + (endSvg[1] - startSvg[1]) * 0.52;
            const tagText = r.manTag ?? 'MAN';
            const badgeW = Math.max(30, tagText.length * 6.5 + 10);
            const covColor = isSelected && !printMode ? 'var(--sl-accent)' : manColor;

            const canSelectMan = interactive && !printMode && !drawingMode && !annotationToolActive;
            return (
              <g
                key={`route-${player.id}`}
                opacity={isPrimary ? 1 : 0.45}
                onPointerDown={
                  canSelectMan
                    ? (e) => {
                        e.stopPropagation();
                        onSelectPlayer?.(player.id);
                      }
                    : undefined
                }
                onClick={canSelectMan ? (e) => e.stopPropagation() : undefined}
                className={canSelectMan ? 'cursor-pointer' : undefined}
              >
                {canSelectMan && (
                  <line
                    x1={startSvg[0]}
                    y1={startSvg[1]}
                    x2={endSvg[0]}
                    y2={endSvg[1]}
                    stroke="transparent"
                    strokeWidth={14}
                  />
                )}
                {isSelected && !printMode && (
                  <line
                    x1={startSvg[0]}
                    y1={startSvg[1]}
                    x2={endSvg[0]}
                    y2={endSvg[1]}
                    stroke="var(--sl-accent)"
                    strokeWidth={strokeW + 5}
                    strokeOpacity={0.32}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                )}
                <line
                  x1={startSvg[0]}
                  y1={startSvg[1]}
                  x2={endSvg[0]}
                  y2={endSvg[1]}
                  stroke={covColor}
                  strokeWidth={strokeW}
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
                {/* Ziel-Markierung: Halo um gedeckten Spieler oder Ziel-Kreis auf freiem Feld */}
                {linkedTarget ? (
                  <circle
                    cx={rawEndSvg[0]}
                    cy={rawEndSvg[1]}
                    r={playerRadius + 5}
                    fill="none"
                    stroke={covColor}
                    strokeWidth={2}
                    strokeDasharray="3 2"
                  />
                ) : (
                  <circle
                    cx={endSvg[0]}
                    cy={endSvg[1]}
                    r={6}
                    fill="none"
                    stroke={covColor}
                    strokeWidth={2}
                  />
                )}
                <polygon
                  points="0,0 -9,-4 -9,4"
                  fill={covColor}
                  transform={`translate(${endSvg[0]}, ${endSvg[1]}) rotate(${(angle * 180) / Math.PI})`}
                />
                {/* Coverage-Tag-Badge (LOCK / BRACKET / SPY / PRESS / MAN) */}
                {!compact && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-badgeW / 2}
                      y={-8.5}
                      width={badgeW}
                      height={17}
                      rx={4}
                      fill={printMode ? '#ffffff' : 'var(--sl-bg-canvas)'}
                      stroke={covColor}
                      strokeWidth={1.3}
                    />
                    <text
                      x={0}
                      y={0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={covColor}
                      fontSize={9}
                      fontWeight={700}
                      fontFamily="var(--font-mono)"
                    >
                      {tagText}
                    </text>
                  </g>
                )}
              </g>
            );
          }

          const routeColor =
            r.kind === 'motion'
              ? routeMotionColor
              : player.side !== 'defense'
                ? isSelected && !printMode
                  ? 'var(--sl-accent)'
                  : offenseColor
                : defenseColor;

          const screenPts = r.points.map(([dx, dy]) => toSvg(originX + dx, originY + dy));
          const pathD = buildRoutePath(screenPts, r.curved);
          const lastPt = screenPts[screenPts.length - 1];
          const angle = endSegmentAngle(screenPts);
          const [zoneRxYards, zoneRyYards] = getZoneRadii(r);
          const zoneRxPx = zoneRxYards * SCALE;
          const zoneRyPx = zoneRyYards * SCALE;
          const canEditZone = interactive && !readOnly && !drawingMode && isPrimary && Boolean(onUpdateZone);

          return (
            <g key={`route-${player.id}`} opacity={isPrimary ? 1 : 0.45}>
              {r.kind === 'zone' && (
                <>
                  <ellipse
                    cx={lastPt[0]}
                    cy={lastPt[1]}
                    rx={zoneRxPx}
                    ry={zoneRyPx}
                    fill={zoneFill}
                    stroke={isSelected && !printMode ? 'var(--sl-accent)' : routeColor}
                    strokeWidth={Math.max(1.5, strokeW * 0.75)}
                    strokeDasharray="5 4"
                    onPointerDown={
                      canEditZone ? (e) => handlePointerDownZone(e, player, 'move') : undefined
                    }
                    onPointerMove={
                      canEditZone ? (e) => handlePointerMoveZone(e, player) : undefined
                    }
                    onPointerUp={canEditZone ? handlePointerUpZone : undefined}
                    onClick={canEditZone ? (e) => e.stopPropagation() : undefined}
                    className={
                      canEditZone
                        ? zoneDrag?.playerId === player.id && zoneDrag.mode === 'move'
                          ? 'cursor-grabbing'
                          : 'cursor-move'
                        : undefined
                    }
                  />

                  {/* Interaktive Resize-Handles (Breite & Tiefe) bei ausgewähltem Zone-Verteidiger (#4) */}
                  {canEditZone && isSelected && !printMode && (
                    <g>
                      <circle
                        cx={lastPt[0]}
                        cy={lastPt[1]}
                        r={3.5}
                        fill="var(--sl-accent)"
                        pointerEvents="none"
                      />
                      {/* Horizontaler Breiten-Handle (rechts) */}
                      <circle
                        cx={lastPt[0] + zoneRxPx}
                        cy={lastPt[1]}
                        r={6}
                        fill="var(--sl-bg-canvas)"
                        stroke="var(--sl-accent)"
                        strokeWidth={2}
                        className="cursor-ew-resize"
                        onPointerDown={(e) => handlePointerDownZone(e, player, 'resize-x')}
                        onPointerMove={(e) => handlePointerMoveZone(e, player)}
                        onPointerUp={handlePointerUpZone}
                        onClick={(e) => e.stopPropagation()}
                      />
                      {/* Vertikaler Tiefen-Handle (oben) */}
                      <circle
                        cx={lastPt[0]}
                        cy={lastPt[1] - zoneRyPx}
                        r={6}
                        fill="var(--sl-bg-canvas)"
                        stroke="var(--sl-accent)"
                        strokeWidth={2}
                        className="cursor-ns-resize"
                        onPointerDown={(e) => handlePointerDownZone(e, player, 'resize-y')}
                        onPointerMove={(e) => handlePointerMoveZone(e, player)}
                        onPointerUp={handlePointerUpZone}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </g>
                  )}
                </>
              )}

              {/* Dauerhafter 14px-Trefferbereich auf Spieler-Routen/Blocks zum direkten Anklicken & Aktivieren */}
              {interactive && !printMode && !drawingMode && !annotationToolActive && (
                <>
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectPlayer?.(player.id);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={
                      !readOnly && !compact && r.kind !== 'zone'
                        ? (e) => handleDoubleClickPlayerRoute(e, player)
                        : undefined
                    }
                  />
                  {r.kind !== 'zone' && (
                    <circle
                      cx={lastPt[0]}
                      cy={lastPt[1]}
                      r={11}
                      fill="transparent"
                      className="cursor-pointer"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectPlayer?.(player.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                    />
                  )}
                </>
              )}

              {isSelected && !printMode && (
                <path
                  d={pathD}
                  fill="none"
                  stroke="var(--sl-accent)"
                  strokeWidth={strokeW + 5}
                  strokeOpacity={0.32}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}

              <path
                d={pathD}
                fill="none"
                stroke={routeColor}
                strokeWidth={strokeW}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={r.kind === 'motion' || r.kind === 'zone' ? '7 5' : undefined}
                pointerEvents="none"
              />

              {/* End-Symbol: T-Balken für Block, Pfeilspitze für Pass/Motion */}
              {r.kind === 'block' ? (
                <line
                  x1={lastPt[0] + Math.cos(angle + Math.PI / 2) * (7 + strokeW * 0.6)}
                  y1={lastPt[1] + Math.sin(angle + Math.PI / 2) * (7 + strokeW * 0.6)}
                  x2={lastPt[0] + Math.cos(angle - Math.PI / 2) * (7 + strokeW * 0.6)}
                  y2={lastPt[1] + Math.sin(angle - Math.PI / 2) * (7 + strokeW * 0.6)}
                  stroke={routeColor}
                  strokeWidth={strokeW + 0.6}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
              ) : r.kind !== 'zone' ? (
                <polygon
                  points="0,0 -10,-4.5 -10,4.5"
                  fill={routeColor}
                  transform={`translate(${lastPt[0]}, ${lastPt[1]}) rotate(${(angle * 180) / Math.PI}) scale(${Math.max(0.85, strokeW / DEFAULT_ROUTE_STROKE_WIDTH)})`}
                  pointerEvents="none"
                />
              ) : null}
            </g>
          );
        })();

        return (
          <React.Fragment key={`actions-${player.id}`}>
            {motionNode}
            {routeNode}
          </React.Fragment>
        );
      })}

      {/* Vorschau für aktuell gezeichnete Custom-Route, Motion, Zone, Man-Coverage oder Gelenk-Abzweigung */}
      {drawingMode && (selectedJoint || selectedPlayer) && (
        <g>
          {(() => {
            const origin = selectedJoint
              ? resolveAnchorPoint(diagram, selectedJoint)
              : selectedPlayer
                ? drawingRouteKind === 'motion'
                  ? ([selectedPlayer.x, selectedPlayer.y] as [number, number])
                  : getRouteOrigin(selectedPlayer)
                : null;
            if (!origin) return null;
            const [startX, startY] = origin;
            const startSvg = toSvg(startX, startY);
            if (draftWaypoints.length === 0) {
              return selectedJoint ? (
                <circle
                  cx={startSvg[0]}
                  cy={startSvg[1]}
                  r={8}
                  fill="none"
                  stroke="var(--sl-accent)"
                  strokeWidth={2.2}
                  strokeDasharray="3 2"
                />
              ) : null;
            }
            const pts: [number, number][] = [
              startSvg,
              ...draftWaypoints.map(([wx, wy]) => toSvg(wx, wy)),
            ];
            const last = pts[pts.length - 1];
            return (
              <>
                {drawingRouteKind === 'zone' && (
                  <ellipse
                    cx={last[0]}
                    cy={last[1]}
                    rx={4.5 * SCALE}
                    ry={4.5 * 0.68 * SCALE}
                    fill={zoneFill}
                    stroke="var(--sl-accent)"
                    strokeWidth={1.8}
                    strokeDasharray="5 4"
                  />
                )}
                {drawingRouteKind === 'man' && (
                  <circle
                    cx={last[0]}
                    cy={last[1]}
                    r={7}
                    fill="none"
                    stroke="var(--sl-accent)"
                    strokeWidth={2}
                  />
                )}
                <path
                  d={buildRoutePath(pts, false)}
                  fill="none"
                  stroke="var(--sl-accent)"
                  strokeWidth={drawingStrokeWidth}
                  strokeDasharray={
                    drawingRouteKind === 'motion' ||
                    drawingRouteKind === 'zone' ||
                    drawingRouteKind === 'man'
                      ? '7 5'
                      : '4 3'
                  }
                />
                {drawingRouteKind === 'man' && (
                  <text
                    x={(pts[0][0] + last[0]) / 2}
                    y={(pts[0][1] + last[1]) / 2 - 8}
                    textAnchor="middle"
                    fill="var(--sl-accent)"
                    fontSize={10}
                    fontWeight={700}
                    fontFamily="var(--font-mono)"
                  >
                    {drawingManTag}
                  </text>
                )}
                {pts.slice(1).map(([px, py], idx) => (
                  <circle key={idx} cx={px} cy={py} r={4} fill="var(--sl-accent)" />
                ))}
              </>
            );
          })()}
        </g>
      )}

      {/* Spieler-Symbole (inkl. verschiebbarer Gegner-Dummies & Blickrichtungs-Indikator, Issue #3) */}
      {sortedPlayers.map((player) => {
        const [cx, cy] = toSvg(player.x, player.y);
        const isPrimary = player.side === diagram.primarySide;
        const isSelected = player.id === selectedPlayerId && !printMode;
        const isManTargetCandidate =
          interactive &&
          !readOnly &&
          drawingMode &&
          drawingRouteKind === 'man' &&
          selectedPlayer !== null &&
          player.side !== selectedPlayer.side;
        const upperLabel = player.label.toUpperCase();
        const isCenter =
          player.side !== 'defense' && (upperLabel === 'C' || upperLabel === 'LS');
        const strokeColor = player.side !== 'defense' ? offenseColor : defenseColor;
        const fillColor = printMode
          ? '#ffffff'
          : isSelected
            ? 'var(--sl-accent)'
            : 'var(--sl-bg-elevated)';
        const textColor = printMode
          ? strokeColor
          : isSelected
            ? 'var(--sl-accent-contrast)'
            : strokeColor;

        // Optionale Ausrichtung / Blickwinkel in SVG-Screen-Koordinaten umrechnen
        const facingAngleDeg =
          typeof player.rotation === 'number'
            ? (() => {
                const rad = (player.rotation * Math.PI) / 180;
                const vx = Math.sin(rad) * dirX;
                const vy = (player.side === 'defense' ? Math.cos(rad) : -Math.cos(rad)) * dirY;
                return (Math.atan2(vy, vx) * 180) / Math.PI;
              })()
            : null;

        return (
          <g
            key={player.id}
            transform={`translate(${cx}, ${cy})`}
            opacity={
              isPrimary
                ? 1
                : printMode
                  ? 0.5
                  : isSelected || isManTargetCandidate
                    ? 0.94
                    : 0.58
            }
            onPointerDown={(e) => handlePointerDownPlayer(e, player)}
            onPointerMove={(e) => handlePointerMovePlayer(e, player)}
            onPointerUp={handlePointerUpPlayer}
            onClick={(e) => e.stopPropagation()}
            className={
              isManTargetCandidate
                ? 'cursor-crosshair'
                : interactive && !readOnly && !drawingMode
                  ? draggingId === player.id
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : interactive
                    ? 'cursor-pointer'
                    : ''
            }
          >
            {isSelected && (
              <circle
                cx={0}
                cy={0}
                r={playerRadius + 5}
                fill="none"
                stroke="var(--sl-accent)"
                strokeWidth={2}
                strokeDasharray="4 3"
              />
            )}

            {/* Visueller Ziel-Hinweis für anklickbare Offense-Spieler im Man-to-Man-Modus (#10) */}
            {isManTargetCandidate && (
              <circle
                cx={0}
                cy={0}
                r={playerRadius + 6}
                fill="none"
                stroke={manColor}
                strokeWidth={1.6}
                strokeDasharray="3 3"
              />
            )}

            {/* Blickrichtungs-Zeiger (Issue #3) — Text bleibt dabei immer aufrecht lesbar */}
            {facingAngleDeg !== null && (
              <polygon
                points={`${playerRadius + 9},0 ${playerRadius + 1.5},-4.5 ${playerRadius + 1.5},4.5`}
                fill={isSelected ? 'var(--sl-accent)' : strokeColor}
                transform={`rotate(${facingAngleDeg.toFixed(1)})`}
              />
            )}

            {isCenter ? (
              <rect
                x={-playerRadius}
                y={-playerRadius}
                width={playerRadius * 2}
                height={playerRadius * 2}
                rx={3}
                fill={fillColor}
                stroke={isSelected ? 'var(--sl-accent)' : strokeColor}
                strokeWidth={2.2}
                strokeDasharray={isPrimary ? undefined : '4 3'}
              />
            ) : player.side === 'defense' ? (
              <polygon
                points={`0,${-playerRadius - 1} ${playerRadius + 1},0 0,${playerRadius + 1} ${-playerRadius - 1},0`}
                fill={fillColor}
                stroke={isSelected ? 'var(--sl-accent)' : strokeColor}
                strokeWidth={2.2}
                strokeDasharray={isPrimary ? undefined : '4 3'}
              />
            ) : (
              <circle
                cx={0}
                cy={0}
                r={playerRadius}
                fill={fillColor}
                stroke={isSelected ? 'var(--sl-accent)' : strokeColor}
                strokeWidth={2.2}
                strokeDasharray={isPrimary ? undefined : '4 3'}
              />
            )}

            <text
              x={0}
              y={1}
              textAnchor="middle"
              dominantBaseline="central"
              fill={textColor}
              fontSize={computePlayerLabelFontSize(player.label, labelFontSize)}
              fontWeight={700}
              fontFamily="var(--font-mono)"
            >
              {player.label}
            </text>
          </g>
        );
      })}
      {/* Allgemeine Linien-/Pfeil-/T-Linien-, Text- & Badge-Annotationen (über Spielern) */}
      {(diagram.annotations ?? [])
        .filter((ann) => ann.kind !== 'rect' && ann.kind !== 'triangle' && ann.kind !== 'ellipse')
        .map((ann) => {
          const isSelected = ann.id === selectedAnnotationId && !printMode;
          const color = printMode ? '#000000' : ann.color ?? DEFAULT_ANNOTATION_COLOR;
          const dragClass =
            interactive && !readOnly && !drawingMode && !annotationToolActive
              ? annDrag?.annotationId === ann.id
                ? 'cursor-grabbing'
                : 'cursor-grab'
              : '';

          if (ann.kind === 'arrow' || ann.kind === 'line' || ann.kind === 'tbar') {
            const rawScreenPts = ann.points.map(([px, py]) => toSvg(px, py));
            const screenPts =
              ann.anchor?.kind === 'player'
                ? trimScreenPathStart(rawScreenPts, playerRadius + 1.5)
                : rawScreenPts;
            if (screenPts.length < 2) return null;
            const sw = (ann.strokeWidth ?? DEFAULT_ANNOTATION_STROKE_WIDTH) * (compact ? 0.85 : 1);
            const pathD =
              ann.strokeStyle === 'wavy'
                ? buildWavySvgPath(screenPts, 3.6, 12)
                : buildRoutePath(screenPts, Boolean(ann.curved));
            const lastPt = screenPts[screenPts.length - 1];
            const angle = endSegmentAngle(screenPts);
            const dash = ann.strokeStyle === 'dashed' ? '7 5' : undefined;
            const headSize = 8 + sw * 1.1;
            const tHalf = 7 + sw;

            return (
              <g
                key={ann.id}
                onPointerDown={(e) => handlePointerDownAnnotation(e, ann)}
                onPointerMove={(e) => handlePointerMoveAnnotation(e, ann)}
                onPointerUp={handlePointerUpAnnotation}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={
                  interactive && !readOnly && !drawingMode && !annotationToolActive
                    ? (e) => handleDoubleClickAnnotationPath(e, ann.id)
                    : undefined
                }
                className={dragClass || (interactive && !drawingMode && !annotationToolActive ? 'cursor-pointer' : '')}
              >
                {/* Breiter unsichtbarer Klick-Trefferbereich auf Pfad & End-Marker */}
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={16} />
                <circle cx={lastPt[0]} cy={lastPt[1]} r={12} fill="transparent" />
                {isSelected && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="var(--sl-accent)"
                    strokeWidth={sw + 6}
                    strokeOpacity={0.45}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                <path
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth={isSelected ? sw + 0.6 : sw}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={dash}
                />
                {ann.kind === 'arrow' && (
                  <polygon
                    points={`0,0 ${-headSize},${-headSize * 0.55} ${-headSize},${headSize * 0.55}`}
                    fill={color}
                    transform={`translate(${lastPt[0].toFixed(1)}, ${lastPt[1].toFixed(1)}) rotate(${((angle * 180) / Math.PI).toFixed(1)})`}
                  />
                )}
                {ann.kind === 'tbar' && (
                  <line
                    x1={0}
                    y1={-tHalf}
                    x2={0}
                    y2={tHalf}
                    stroke={color}
                    strokeWidth={sw + 0.8}
                    strokeLinecap="round"
                    transform={`translate(${lastPt[0].toFixed(1)}, ${lastPt[1].toFixed(1)}) rotate(${((angle * 180) / Math.PI).toFixed(1)})`}
                  />
                )}
              </g>
            );
          }

          if (ann.kind === 'text') {
            const [cx, cy] = toSvg(ann.x, ann.y);
            const fSize = (ann.fontSize ?? DEFAULT_ANNOTATION_FONT_SIZE) * (compact ? 0.85 : 1);
            const approxW = Math.max(26, ann.text.length * fSize * 0.62 + 12);
            const approxH = fSize + 8;
            const isBlackText = color.toLowerCase() === '#000000';

            return (
              <g
                key={ann.id}
                transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
                onPointerDown={(e) => handlePointerDownAnnotation(e, ann)}
                onPointerMove={(e) => handlePointerMoveAnnotation(e, ann)}
                onPointerUp={handlePointerUpAnnotation}
                onClick={(e) => e.stopPropagation()}
                className={dragClass}
              >
                <rect
                  x={-approxW / 2}
                  y={-approxH / 2}
                  width={approxW}
                  height={approxH}
                  rx={4}
                  fill={printMode || isBlackText ? '#ffffff' : '#0f172a'}
                  fillOpacity={printMode || isBlackText ? 0.92 : 0.72}
                  stroke={isSelected ? 'var(--sl-accent)' : printMode ? '#000000' : color}
                  strokeWidth={isSelected ? 1.8 : 0.8}
                  strokeDasharray={isSelected ? '4 2' : undefined}
                />
                <text
                  x={0}
                  y={0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={color}
                  fontSize={fSize}
                  fontWeight={700}
                  fontFamily="var(--font-sans, sans-serif)"
                >
                  {ann.text}
                </text>
              </g>
            );
          }

          if (ann.kind === 'badge') {
            const [cx, cy] = toSvg(ann.x, ann.y);
            const r = compact ? 8.5 : 11;
            const isBlackBadge = color.toLowerCase() === '#000000';
            const textFill = printMode || isBlackBadge ? '#ffffff' : '#0f172a';
            const badgeFill = printMode ? '#111827' : color;

            return (
              <g
                key={ann.id}
                transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
                onPointerDown={(e) => handlePointerDownAnnotation(e, ann)}
                onPointerMove={(e) => handlePointerMoveAnnotation(e, ann)}
                onPointerUp={handlePointerUpAnnotation}
                onClick={(e) => e.stopPropagation()}
                className={dragClass}
              >
                {isSelected && (
                  <circle
                    cx={0}
                    cy={0}
                    r={r + 4}
                    fill="none"
                    stroke="var(--sl-accent)"
                    strokeWidth={1.8}
                    strokeDasharray="3 2"
                  />
                )}
                <circle
                  cx={0}
                  cy={0}
                  r={r}
                  fill={badgeFill}
                  stroke={printMode ? '#000000' : isBlackBadge ? '#ffffff' : '#0f172a'}
                  strokeWidth={1.6}
                />
                <text
                  x={0}
                  y={0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={textFill}
                  fontSize={compact ? 9 : 11}
                  fontWeight={800}
                  fontFamily="var(--font-mono)"
                >
                  {ann.number}
                </text>
              </g>
            );
          }

          if (ann.kind === 'equipment') {
            const eq = ann as EquipmentAnnotation;
            const [cx, cy] = toSvg(eq.x, eq.y);
            const sc = (eq.scale ?? 1) * (compact ? 0.78 : 1) * Math.min(1.35, iconScale);
            const rot = eq.rotation ?? 0;
            const eqColor = printMode ? '#111827' : eq.color ?? '#f97316';
            const ink = printMode ? '#000000' : '#0f172a';
            const highlight = printMode ? '#ffffff' : '#f8fafc';

            const renderEquipmentShape = () => {
              switch (eq.equipment) {
                case 'cone':
                  return (
                    <>
                      <ellipse cx={0} cy={6.5} rx={8.5} ry={3.2} fill={eqColor} stroke={ink} strokeWidth={1.3} />
                      <polygon points="0,-11 7.5,6 -7.5,6" fill={eqColor} stroke={ink} strokeWidth={1.3} strokeLinejoin="round" />
                      <line x1={-3.8} y1={-1.5} x2={3.8} y2={-1.5} stroke={highlight} strokeWidth={2.2} strokeLinecap="round" />
                    </>
                  );
                case 'ball':
                  if (surface.sport === 'soccer') {
                    return (
                      <>
                        <circle cx={0} cy={0} r={8.5} fill={highlight} stroke={ink} strokeWidth={1.5} />
                        <polygon points="0,-4.2 4,-1.3 2.5,3.4 -2.5,3.4 -4,-1.3" fill={ink} />
                        <line x1={0} y1={-4.2} x2={0} y2={-8.2} stroke={ink} strokeWidth={1.1} />
                        <line x1={4} y1={-1.3} x2={7.8} y2={-2.8} stroke={ink} strokeWidth={1.1} />
                        <line x1={2.5} y1={3.4} x2={5.2} y2={6.8} stroke={ink} strokeWidth={1.1} />
                        <line x1={-2.5} y1={3.4} x2={-5.2} y2={6.8} stroke={ink} strokeWidth={1.1} />
                        <line x1={-4} y1={-1.3} x2={-7.8} y2={-2.8} stroke={ink} strokeWidth={1.1} />
                      </>
                    );
                  }
                  return (
                    <>
                      <ellipse cx={0} cy={0} rx={9.8} ry={5.8} fill={eqColor} stroke={ink} strokeWidth={1.4} />
                      <line x1={-5.5} y1={-4.2} x2={-5.5} y2={4.2} stroke={highlight} strokeWidth={1.4} />
                      <line x1={5.5} y1={-4.2} x2={5.5} y2={4.2} stroke={highlight} strokeWidth={1.4} />
                      <line x1={-3.5} y1={0} x2={3.5} y2={0} stroke={highlight} strokeWidth={1.3} />
                      <line x1={-2} y1={-1.6} x2={-2} y2={1.6} stroke={highlight} strokeWidth={1} />
                      <line x1={0} y1={-1.6} x2={0} y2={1.6} stroke={highlight} strokeWidth={1} />
                      <line x1={2} y1={-1.6} x2={2} y2={1.6} stroke={highlight} strokeWidth={1} />
                    </>
                  );
                case 'dummy':
                  return (
                    <>
                      <rect x={-9} y={6} width={18} height={4.5} rx={2} fill={ink} stroke={eqColor} strokeWidth={1.2} />
                      <rect x={-6.5} y={-11.5} width={13} height={18} rx={5.5} fill={eqColor} stroke={ink} strokeWidth={1.4} />
                      <line x1={-4} y1={-5.5} x2={4} y2={2.5} stroke={ink} strokeWidth={1.6} strokeLinecap="round" />
                      <line x1={4} y1={-5.5} x2={-4} y2={2.5} stroke={ink} strokeWidth={1.6} strokeLinecap="round" />
                    </>
                  );
                case 'goal':
                  return (
                    <>
                      <rect
                        x={-18}
                        y={-6.5}
                        width={36}
                        height={11}
                        fill={printMode ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.14)'}
                        stroke="none"
                      />
                      <path
                        d="M -12 -6.5 V 4.5 M -6 -6.5 V 4.5 M 0 -6.5 V 4.5 M 6 -6.5 V 4.5 M 12 -6.5 V 4.5 M -18 -1 H 18"
                        stroke={eqColor}
                        strokeOpacity={0.5}
                        strokeWidth={0.9}
                      />
                      <path
                        d="M -18 5 V -6.5 H 18 V 5"
                        fill="none"
                        stroke={ink}
                        strokeWidth={4.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M -18 5 V -6.5 H 18 V 5"
                        fill="none"
                        stroke={eqColor}
                        strokeWidth={2.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  );
                case 'fieldgoal':
                  return (
                    <>
                      <path
                        d="M 0 12 V 3 M -11.5 -12 V 3 H 11.5 V -12"
                        fill="none"
                        stroke={ink}
                        strokeWidth={4.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M 0 12 V 3 M -11.5 -12 V 3 H 11.5 V -12"
                        fill="none"
                        stroke={eqColor}
                        strokeWidth={2.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  );
                case 'bags':
                  return (
                    <>
                      {[-10, 0, 10].map((bx) => (
                        <g key={bx}>
                          <rect
                            x={bx - 3.2}
                            y={-9.5}
                            width={6.4}
                            height={19}
                            rx={2.6}
                            fill={eqColor}
                            stroke={ink}
                            strokeWidth={1.3}
                          />
                          <line
                            x1={bx}
                            y1={-5.5}
                            x2={bx}
                            y2={5.5}
                            stroke={highlight}
                            strokeOpacity={0.8}
                            strokeWidth={1.1}
                            strokeLinecap="round"
                          />
                        </g>
                      ))}
                    </>
                  );
              }
            };

            const ringR = eq.equipment === 'goal' ? 21 : eq.equipment === 'bags' ? 16.5 : 14;

            return (
              <g
                key={eq.id}
                transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
                onPointerDown={(e) => handlePointerDownAnnotation(e, eq)}
                onPointerMove={(e) => handlePointerMoveAnnotation(e, eq)}
                onPointerUp={handlePointerUpAnnotation}
                onClick={(e) => e.stopPropagation()}
                className={dragClass}
              >
                {/* Breiter Klickbereich */}
                <circle cx={0} cy={0} r={ringR * sc} fill="transparent" />
                {isSelected && (
                  <circle
                    cx={0}
                    cy={0}
                    r={(ringR + 3) * sc}
                    fill="none"
                    stroke="var(--sl-accent)"
                    strokeWidth={1.8}
                    strokeDasharray="4 2.5"
                  />
                )}
                <g transform={`rotate(${rot}) scale(${sc.toFixed(2)})`}>
                  {renderEquipmentShape()}
                </g>
                {eq.label && !compact && (
                  <text
                    x={0}
                    y={(ringR + 6) * sc}
                    textAnchor="middle"
                    dominantBaseline="hanging"
                    fill={printMode ? '#111827' : 'var(--sl-text-heading)'}
                    fontSize={10}
                    fontWeight={700}
                    fontFamily="var(--font-mono)"
                    pointerEvents="none"
                  >
                    {eq.label}
                  </text>
                )}
              </g>
            );
          }

          return null;
        })}

      {/* Interaktive Eck-Handles für ausgewählte Form (Rechteck, Dreieck, Ellipse) */}
      {interactive &&
        !readOnly &&
        !printMode &&
        !compact &&
        !drawingMode &&
        !annotationToolActive &&
        selectedAnnotationId &&
        (() => {
          const ann = (diagram.annotations ?? []).find((a) => a.id === selectedAnnotationId);
          if (!ann || (ann.kind !== 'rect' && ann.kind !== 'triangle' && ann.kind !== 'ellipse')) {
            return null;
          }
          const left = ann.x - ann.width / 2;
          const right = ann.x + ann.width / 2;
          const top = ann.y - ann.height / 2;
          const bottom = ann.y + ann.height / 2;

          const handles: Array<{ key: ShapeHandleKey; pt: [number, number]; cursor: string }> =
            ann.kind === 'triangle'
              ? [
                  { key: 'top', pt: toSvg(ann.x, top), cursor: 'cursor-ns-resize' },
                  { key: 'bl', pt: toSvg(left, bottom), cursor: 'cursor-nesw-resize' },
                  { key: 'br', pt: toSvg(right, bottom), cursor: 'cursor-nwse-resize' },
                ]
              : [
                  { key: 'nw', pt: toSvg(left, top), cursor: 'cursor-nwse-resize' },
                  { key: 'ne', pt: toSvg(right, top), cursor: 'cursor-nesw-resize' },
                  { key: 'sw', pt: toSvg(left, bottom), cursor: 'cursor-nesw-resize' },
                  { key: 'se', pt: toSvg(right, bottom), cursor: 'cursor-nwse-resize' },
                ];

          return (
            <g>
              {handles.map((h) => (
                <rect
                  key={`shape-h-${ann.id}-${h.key}`}
                  x={h.pt[0] - 5}
                  y={h.pt[1] - 5}
                  width={10}
                  height={10}
                  rx={2}
                  fill="var(--sl-bg-canvas)"
                  stroke="var(--sl-accent)"
                  strokeWidth={2}
                  className={h.cursor}
                  onPointerDown={(e) => handlePointerDownShapeHandle(e, ann, h.key)}
                  onPointerMove={(e) => handlePointerMoveShapeHandle(e, ann)}
                  onPointerUp={handlePointerUpShapeHandle}
                  onClick={(e) => e.stopPropagation()}
                />
              ))}
            </g>
          );
        })()}

      {/* Interaktive Gelenk-Handles für ausgewählte allgemeine Linie/Pfeil/T-Linie */}
      {interactive &&
        !printMode &&
        !compact &&
        !drawingMode &&
        !annotationToolActive &&
        selectedAnnotationId &&
        (() => {
          const ann = (diagram.annotations ?? []).find((a) => a.id === selectedAnnotationId);
          if (!ann || !isPathAnnotation(ann)) return null;
          return (
            <g>
              {ann.points.map(([px, py], idx) => {
                if (idx === 0 && ann.anchor?.kind === 'player') return null;
                const [sx, sy] = toSvg(px, py);
                const isJointSelected =
                  selectedJoint?.kind === 'annotation' &&
                  selectedJoint.targetId === ann.id &&
                  selectedJoint.pointIndex === idx;
                const isLockedAnchorStart = idx === 0 && Boolean(ann.anchor);
                return (
                  <g
                    key={`ann-joint-${ann.id}-${idx}`}
                    onPointerDown={(e) =>
                      handlePointerDownJoint(e, 'annotation', ann.id, idx, isLockedAnchorStart)
                    }
                    onPointerMove={handlePointerMoveJoint}
                    onPointerUp={handlePointerUpJoint}
                    onClick={(e) => e.stopPropagation()}
                    className={
                      readOnly || isLockedAnchorStart ? 'cursor-pointer' : 'cursor-move'
                    }
                  >
                    <circle cx={sx} cy={sy} r={11} fill="transparent" />
                    {isJointSelected && (
                      <circle
                        cx={sx}
                        cy={sy}
                        r={8.5}
                        fill="none"
                        stroke="var(--sl-accent)"
                        strokeWidth={2.2}
                      />
                    )}
                    <circle
                      cx={sx}
                      cy={sy}
                      r={isJointSelected ? 5.2 : 4.6}
                      fill={
                        isJointSelected
                          ? 'var(--sl-accent)'
                          : isLockedAnchorStart
                            ? '#94a3b8'
                            : 'var(--sl-bg-canvas)'
                      }
                      stroke="var(--sl-accent)"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}
            </g>
          );
        })()}

      {/* Interaktive Gelenk-Handles für ausgewählte Spieler-Route & Pre-Snap Motion */}
      {interactive &&
        !printMode &&
        !compact &&
        !drawingMode &&
        !annotationToolActive &&
        selectedPlayerId &&
        (() => {
          const player = diagram.players.find((p) => p.id === selectedPlayerId);
          if (!player) return null;
          const r = player.route;
          const m = player.preSnapMotion;
          const hasRouteHandles = Boolean(r && r.kind !== 'zone' && r.points.length >= 2);
          const hasMotionHandles = Boolean(m && m.points.length >= 2);
          if (!hasRouteHandles && !hasMotionHandles) return null;
          const [ox, oy] = getRouteOrigin(player);
          return (
            <g>
              {hasMotionHandles &&
                m!.points.slice(1).map(([dx, dy], relIdx) => {
                  const pointIndex = relIdx + 1;
                  const [sx, sy] = toSvg(player.x + dx, player.y + dy);
                  const isJointSelected =
                    selectedJoint?.kind === 'playerMotion' &&
                    selectedJoint.targetId === player.id &&
                    selectedJoint.pointIndex === pointIndex;
                  return (
                    <g
                      key={`motion-joint-${player.id}-${pointIndex}`}
                      onPointerDown={(e) =>
                        handlePointerDownJoint(e, 'playerMotion', player.id, pointIndex)
                      }
                      onPointerMove={handlePointerMoveJoint}
                      onPointerUp={handlePointerUpJoint}
                      onClick={(e) => e.stopPropagation()}
                      className={readOnly ? 'cursor-pointer' : 'cursor-move'}
                    >
                      <circle cx={sx} cy={sy} r={11} fill="transparent" />
                      {isJointSelected && (
                        <circle
                          cx={sx}
                          cy={sy}
                          r={8.5}
                          fill="none"
                          stroke="var(--sl-accent)"
                          strokeWidth={2.2}
                        />
                      )}
                      <circle
                        cx={sx}
                        cy={sy}
                        r={isJointSelected ? 5.2 : 4.6}
                        fill={isJointSelected ? 'var(--sl-accent)' : 'var(--sl-bg-canvas)'}
                        stroke="var(--sl-accent)"
                        strokeWidth={2}
                      />
                    </g>
                  );
                })}
              {hasRouteHandles &&
                r!.points.slice(1).map(([dx, dy], relIdx) => {
                  const pointIndex = relIdx + 1;
                  const [sx, sy] = toSvg(ox + dx, oy + dy);
                  const isJointSelected =
                    selectedJoint?.kind === 'playerRoute' &&
                    selectedJoint.targetId === player.id &&
                    selectedJoint.pointIndex === pointIndex;
                  return (
                    <g
                      key={`route-joint-${player.id}-${pointIndex}`}
                      onPointerDown={(e) =>
                        handlePointerDownJoint(e, 'playerRoute', player.id, pointIndex)
                      }
                      onPointerMove={handlePointerMoveJoint}
                      onPointerUp={handlePointerUpJoint}
                      onClick={(e) => e.stopPropagation()}
                      className={readOnly ? 'cursor-pointer' : 'cursor-move'}
                    >
                      <circle cx={sx} cy={sy} r={11} fill="transparent" />
                      {isJointSelected && (
                        <circle
                          cx={sx}
                          cy={sy}
                          r={8.5}
                          fill="none"
                          stroke="var(--sl-accent)"
                          strokeWidth={2.2}
                        />
                      )}
                      <circle
                        cx={sx}
                        cy={sy}
                        r={isJointSelected ? 5.2 : 4.6}
                        fill={isJointSelected ? 'var(--sl-accent)' : 'var(--sl-bg-canvas)'}
                        stroke="var(--sl-accent)"
                        strokeWidth={2}
                      />
                    </g>
                  );
                })}
            </g>
          );
        })()}

      {/* Live-Vorschau beim Zeichnen einer allgemeinen Linie/Pfeil/T-Linie */}
      {!printMode && draftAnnotation && draftAnnotation.points.length >= 1 && (() => {
        const rawScreenPts = draftAnnotation.points.map(([px, py]) => toSvg(px, py));
        const isPlayerAnchored = draftAnnotation.anchor?.kind === 'player';
        const renderPts = isPlayerAnchored
          ? trimScreenPathStart(rawScreenPts, playerRadius + 1.5)
          : rawScreenPts;
        const pathD =
          renderPts.length >= 2
            ? draftAnnotation.strokeStyle === 'wavy'
              ? buildWavySvgPath(renderPts, 3.6, 12)
              : buildRoutePath(renderPts, false)
            : '';
        const dash = draftAnnotation.strokeStyle === 'dashed' ? '7 5' : undefined;
        return (
          <g pointerEvents="none">
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke={draftAnnotation.color}
                strokeWidth={draftAnnotation.strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={dash}
                opacity={0.85}
              />
            )}
            {rawScreenPts.map(([sx, sy], idx) => {
              if (idx === 0 && isPlayerAnchored) return null;
              return (
                <circle
                  key={`draft-ann-${idx}`}
                  cx={sx}
                  cy={sy}
                  r={4}
                  fill={draftAnnotation.color}
                  stroke="#0f172a"
                  strokeWidth={1.4}
                />
              );
            })}
          </g>
        );
      })()}
    </svg>
  );
}
