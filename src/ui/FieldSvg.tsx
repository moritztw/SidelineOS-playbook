import React, { useRef, useState } from 'react';
import {
  computeFieldViewport,
  FORMATS,
  hashShiftYards,
  MAX_VIEW_OFFSET_Y,
} from '../domain/formations.ts';
import { getRouteOrigin } from '../domain/routes.ts';
import {
  DEFAULT_ROUTE_STROKE_WIDTH,
  type DiagramPlayer,
  type PlayDiagram,
  type RouteKind,
} from '../domain/types.ts';

interface FieldSvgProps {
  diagram: PlayDiagram;
  interactive?: boolean;
  readOnly?: boolean;
  selectedPlayerId?: string | null;
  drawingMode?: boolean;
  drawingRouteKind?: RouteKind;
  drawingStrokeWidth?: number;
  draftWaypoints?: [number, number][];
  printMode?: boolean;
  compact?: boolean;
  className?: string;
  onSelectPlayer?: (playerId: string | null) => void;
  onMovePlayer?: (playerId: string, x: number, y: number) => void;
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

export function FieldSvg({
  diagram,
  interactive = false,
  readOnly = false,
  selectedPlayerId = null,
  drawingMode = false,
  drawingRouteKind = 'pass',
  drawingStrokeWidth = DEFAULT_ROUTE_STROKE_WIDTH,
  draftWaypoints = [],
  printMode = false,
  compact = false,
  className = '',
  onSelectPlayer,
  onMovePlayer,
  onFieldClick,
  onPanView,
}: FieldSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const panStateRef = useRef<{
    pointerId: number;
    startClientY: number;
    startOffsetY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const formatDef = FORMATS[diagram.format] ?? FORMATS['11-man tackle'];
  const halfW = formatDef.width / 2;
  const { dirX, dirY, topYards, bottomYards, viewOffsetY } = computeFieldViewport(diagram);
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
  const widthSvg = (formatDef.width + PAD_X_YARDS * 2) * SCALE;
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
    const screenY = rawYardY * dirY;
    const clampedScreenY = Math.max(topYards + margin, Math.min(bottomYards - margin, screenY));
    return roundHalfYard(clampedScreenY * dirY);
  };

  const handlePointerDownPlayer = (e: React.PointerEvent, player: DiagramPlayer) => {
    if (!interactive) return;
    e.stopPropagation();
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

  const handlePointerDownField = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || readOnly || drawingMode || !onPanView || draggingId) return;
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
      -MAX_VIEW_OFFSET_Y,
      Math.min(MAX_VIEW_OFFSET_Y, roundHalfYard(pan.startOffsetY - deltaYards))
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
    if (drawingMode && !readOnly) {
      const clampedX = Math.max(-(halfW - 0.5), Math.min(halfW - 0.5, roundHalfYard(rawYx)));
      const clampedY = clampYardY(rawYy, 0.5);
      onFieldClick?.(clampedX, clampedY);
      return;
    }
    onSelectPlayer?.(null);
  };

  // Dynamische 5-Yard-Linien & 1-Yard-Hash-Ticks passend zum aktuellen Sichtfenster
  const firstYard = Math.ceil(topYards);
  const lastYard = Math.floor(bottomYards);
  const yardLines: number[] = [];
  const hashTicks: number[] = [];
  for (let y = firstYard; y <= lastYard; y += 1) {
    if (y === 0) continue;
    if (y % 5 === 0) {
      yardLines.push(y);
    } else {
      hashTicks.push(y);
    }
  }

  // Farben angepasst für Screen (SidelineOS-Tokens) vs. Druck (Schwarz/Weiß)
  const fieldBg = printMode ? '#ffffff' : 'var(--sl-bg-canvas)';
  const fieldSurface = printMode ? '#ffffff' : 'var(--sl-bg-surface)';
  const lineColor = printMode ? '#cbd5e1' : 'var(--sl-border-strong)';
  const losColor = printMode ? '#0f172a' : 'var(--sl-accent)';
  const offenseColor = printMode ? '#111827' : 'var(--sl-text-heading)';
  const defenseColor = printMode ? '#b91c1c' : '#ef4444';
  const routeMotionColor = printMode ? '#475569' : 'var(--sl-text-muted)';
  const zoneFill = printMode ? 'rgba(185, 28, 28, 0.12)' : 'rgba(239, 68, 68, 0.16)';

  const playerRadius = compact ? 13 : 15;
  const labelFontSize = compact ? 10 : 11;

  const sortedPlayers = [...diagram.players].sort((a, b) => {
    const aPrimary = a.side === diagram.primarySide ? 1 : 0;
    const bPrimary = b.side === diagram.primarySide ? 1 : 0;
    return aPrimary - bPrimary;
  });

  const selectedPlayer = selectedPlayerId
    ? diagram.players.find((p) => p.id === selectedPlayerId) ?? null
    : null;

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
      aria-label={`Football-Felddiagramm (${formatDef.labelDe})`}
      className={`w-full h-auto block select-none ${
        interactive && drawingMode
          ? 'cursor-crosshair'
          : interactive && !readOnly && onPanView
            ? panning
              ? 'cursor-grabbing'
              : 'cursor-ns-resize'
            : ''
      } ${className}`}
    >
      {/* Außenbereich & Spielfeld */}
      <rect x={minX} y={minY} width={widthSvg} height={heightSvg} fill={fieldBg} />
      <rect
        x={-halfW * SCALE}
        y={minY}
        width={formatDef.width * SCALE}
        height={heightSvg}
        fill={fieldSurface}
        stroke={lineColor}
        strokeWidth={2}
      />

      {/* 5-Yard-Linien */}
      {yardLines.map((yl) => {
        const offenseYard = yl * dirY;
        const labelText =
          offenseYard < 0 ? `+${Math.abs(offenseYard)} yd` : `-${offenseYard} yd`;
        return (
          <g key={yl}>
            <line
              x1={-halfW * SCALE}
              y1={yl * SCALE}
              x2={halfW * SCALE}
              y2={yl * SCALE}
              stroke={lineColor}
              strokeWidth={1}
              strokeOpacity={printMode ? 0.8 : 0.55}
            />
            {!compact && (
              <text
                x={-halfW * SCALE + 10}
                y={yl * SCALE - 4}
                fill={printMode ? '#64748b' : 'var(--sl-text-subtle)'}
                fontSize={10}
                fontFamily="var(--font-mono)"
              >
                {labelText}
              </text>
            )}
          </g>
        );
      })}

      {/* Hashmarks (nur bei Formaten mit Hash) */}
      {formatDef.hash && (
        <g stroke={lineColor} strokeWidth={1.1} strokeOpacity={printMode ? 0.8 : 0.5}>
          {hashTicks.map((yt) => (
            <React.Fragment key={yt}>
              <line
                x1={-formatDef.hash! * SCALE - 5}
                y1={yt * SCALE}
                x2={-formatDef.hash! * SCALE + 5}
                y2={yt * SCALE}
              />
              <line
                x1={formatDef.hash! * SCALE - 5}
                y1={yt * SCALE}
                x2={formatDef.hash! * SCALE + 5}
                y2={yt * SCALE}
              />
            </React.Fragment>
          ))}
        </g>
      )}

      {/* Line of Scrimmage */}
      <line
        x1={-halfW * SCALE}
        y1={0}
        x2={halfW * SCALE}
        y2={0}
        stroke={losColor}
        strokeWidth={2}
        strokeDasharray="8 5"
        strokeOpacity={0.85}
      />

      {/* Football an der aktiven Hash */}
      <g transform={`translate(${ballSvgX}, ${ballSvgY})`}>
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

      {/* Pre-Snap Motions, Routen & Zonen aller Spieler (Issues #5, #6, #15) */}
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
          const baseMotionStroke = m.strokeWidth ?? DEFAULT_ROUTE_STROKE_WIDTH;
          const motionStrokeW = compact
            ? Math.max(1.5, baseMotionStroke * 0.85)
            : isSelected && !printMode
              ? baseMotionStroke + 0.5
              : baseMotionStroke;
          const motionColor = isSelected && !printMode ? 'var(--sl-accent)' : routeMotionColor;

          return (
            <g key={`motion-${player.id}`} opacity={isPrimary ? 1 : 0.45}>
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
                /* Snap-Punkt-Übergang: kleiner Kreis + Richtungspfeil in den Übergang */
                <circle
                  cx={motionLastPt[0]}
                  cy={motionLastPt[1]}
                  r={compact ? 3 : 4}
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

        // 2. Post-Snap Route / Block / Zone (startet bei vorhandener Pre-Snap Motion am Snap-Punkt)
        const routeNode = (() => {
          if (!hasRoute || !player.route) return null;
          const r = player.route;
          const routeColor =
            r.kind === 'motion'
              ? routeMotionColor
              : player.side === 'offense'
                ? isSelected && !printMode
                  ? 'var(--sl-accent)'
                  : offenseColor
                : defenseColor;

          const screenPts = r.points.map(([dx, dy]) => toSvg(originX + dx, originY + dy));
          const pathD = buildRoutePath(screenPts, r.curved);
          const lastPt = screenPts[screenPts.length - 1];
          const angle = endSegmentAngle(screenPts);
          const baseStroke = r.strokeWidth ?? DEFAULT_ROUTE_STROKE_WIDTH;
          const strokeW = compact
            ? Math.max(1.6, baseStroke * 0.85)
            : isSelected && !printMode
              ? baseStroke + 0.6
              : baseStroke;

          return (
            <g key={`route-${player.id}`} opacity={isPrimary ? 1 : 0.45}>
              {r.kind === 'zone' && (
                <ellipse
                  cx={lastPt[0]}
                  cy={lastPt[1]}
                  rx={(r.zoneRadius ?? 4.5) * SCALE}
                  ry={(r.zoneRadius ?? 4.5) * 0.68 * SCALE}
                  fill={zoneFill}
                  stroke={routeColor}
                  strokeWidth={Math.max(1.5, strokeW * 0.7)}
                  strokeDasharray="5 4"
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
                />
              ) : r.kind !== 'zone' ? (
                <polygon
                  points="0,0 -10,-4.5 -10,4.5"
                  fill={routeColor}
                  transform={`translate(${lastPt[0]}, ${lastPt[1]}) rotate(${(angle * 180) / Math.PI}) scale(${Math.max(0.85, strokeW / DEFAULT_ROUTE_STROKE_WIDTH)})`}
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

      {/* Vorschau für aktuell gezeichnete Custom-Route, Motion oder Zone (Issues #5, #6, #15) */}
      {drawingMode && selectedPlayer && draftWaypoints.length > 0 && (
        <g>
          {(() => {
            const [startX, startY] =
              drawingRouteKind === 'motion'
                ? [selectedPlayer.x, selectedPlayer.y]
                : getRouteOrigin(selectedPlayer);
            const pts: [number, number][] = [
              toSvg(startX, startY),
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
                <path
                  d={buildRoutePath(pts, false)}
                  fill="none"
                  stroke="var(--sl-accent)"
                  strokeWidth={drawingStrokeWidth}
                  strokeDasharray={
                    drawingRouteKind === 'motion' || drawingRouteKind === 'zone'
                      ? '7 5'
                      : '4 3'
                  }
                />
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
        const isCenter = player.side === 'offense' && player.label.toUpperCase() === 'C';
        const strokeColor = player.side === 'offense' ? offenseColor : defenseColor;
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
            opacity={isPrimary ? 1 : printMode ? 0.5 : isSelected ? 0.94 : 0.58}
            onPointerDown={(e) => handlePointerDownPlayer(e, player)}
            onPointerMove={(e) => handlePointerMovePlayer(e, player)}
            onPointerUp={handlePointerUpPlayer}
            onClick={(e) => e.stopPropagation()}
            className={
              interactive && !readOnly && !drawingMode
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
              fontSize={player.label.length >= 3 ? labelFontSize - 1.5 : labelFontSize}
              fontWeight={700}
              fontFamily="var(--font-mono)"
            >
              {player.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
