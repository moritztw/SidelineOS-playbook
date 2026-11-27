import React, { useRef, useState } from 'react';
import { FORMATS, hashShiftYards } from '../domain/formations.ts';
import type { DiagramPlayer, PlayDiagram, RouteKind } from '../domain/types.ts';

interface FieldSvgProps {
  diagram: PlayDiagram;
  interactive?: boolean;
  readOnly?: boolean;
  selectedPlayerId?: string | null;
  drawingMode?: boolean;
  drawingRouteKind?: RouteKind;
  draftWaypoints?: [number, number][];
  printMode?: boolean;
  compact?: boolean;
  onSelectPlayer?: (playerId: string | null) => void;
  onMovePlayer?: (playerId: string, x: number, y: number) => void;
  onFieldClick?: (yardX: number, yardY: number) => void;
}

const SCALE = 20; // SVG-Einheiten pro Yard
const Y_TOP_YARDS = -18;
const Y_BOTTOM_YARDS = 10;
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
  draftWaypoints = [],
  printMode = false,
  compact = false,
  onSelectPlayer,
  onMovePlayer,
  onFieldClick,
}: FieldSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const formatDef = FORMATS[diagram.format] ?? FORMATS['11-man tackle'];
  const halfW = formatDef.width / 2;
  const dir = diagram.primarySide === 'offense' ? 1 : -1;

  // Offense-relative Yards -> SVG-Koordinaten
  const toSvg = (yardX: number, yardY: number): [number, number] => [
    yardX * dir * SCALE,
    yardY * dir * SCALE,
  ];

  // SVG-Koordinaten -> Offense-relative Yards
  const toYards = (svgX: number, svgY: number): [number, number] => [
    (svgX / SCALE) * dir,
    (svgY / SCALE) * dir,
  ];

  const minX = -(halfW + PAD_X_YARDS) * SCALE;
  const widthSvg = (formatDef.width + PAD_X_YARDS * 2) * SCALE;
  const minY = Y_TOP_YARDS * SCALE;
  const heightSvg = (Y_BOTTOM_YARDS - Y_TOP_YARDS) * SCALE;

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

  const handlePointerDownPlayer = (e: React.PointerEvent, player: DiagramPlayer) => {
    if (!interactive) return;
    e.stopPropagation();
    onSelectPlayer?.(player.id);
    if (readOnly || drawingMode || player.side !== diagram.primarySide) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDraggingId(player.id);
  };

  const handlePointerMovePlayer = (e: React.PointerEvent, player: DiagramPlayer) => {
    if (!interactive || readOnly || draggingId !== player.id) return;
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    const clampedX = Math.max(-(halfW - 0.8), Math.min(halfW - 0.8, roundHalfYard(rawYx)));
    const clampedY = Math.max(-16.5, Math.min(9, roundHalfYard(rawYy)));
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

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const svgCoords = clientToSvgCoords(e.clientX, e.clientY);
    if (!svgCoords) return;
    const [rawYx, rawYy] = toYards(svgCoords[0], svgCoords[1]);
    if (drawingMode && !readOnly) {
      const clampedX = Math.max(-(halfW - 0.5), Math.min(halfW - 0.5, roundHalfYard(rawYx)));
      const clampedY = Math.max(-17, Math.min(9.5, roundHalfYard(rawYy)));
      onFieldClick?.(clampedX, clampedY);
      return;
    }
    onSelectPlayer?.(null);
  };

  const yardLines = [-15, -10, -5, 5];
  const hashTicks: number[] = [];
  for (let y = -16; y <= 9; y += 1) {
    if (y % 5 !== 0) hashTicks.push(y);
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
      onClick={handleSvgClick}
      role="img"
      aria-label={`Football-Felddiagramm (${formatDef.labelDe})`}
      className={`w-full h-auto block select-none ${
        interactive && drawingMode ? 'cursor-crosshair' : ''
      }`}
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
      {yardLines.map((yl) => (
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
              {yl < 0 ? `+${Math.abs(yl)} yd` : `-${yl} yd`}
            </text>
          )}
        </g>
      ))}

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

      {/* Routen & Zonen aller Spieler */}
      {sortedPlayers.map((player) => {
        if (!player.route || player.route.points.length < 2) return null;
        const isPrimary = player.side === diagram.primarySide;
        const isSelected = player.id === selectedPlayerId;
        const routeColor =
          player.route.kind === 'motion'
            ? routeMotionColor
            : player.side === 'offense'
              ? isSelected && !printMode
                ? 'var(--sl-accent)'
                : offenseColor
              : defenseColor;

        const screenPts = player.route.points.map(([dx, dy]) =>
          toSvg(player.x + dx, player.y + dy)
        );
        const pathD = buildRoutePath(screenPts, player.route.curved);
        const lastPt = screenPts[screenPts.length - 1];
        const angle = endSegmentAngle(screenPts);
        const strokeW = compact ? 2 : isSelected ? 3.2 : 2.4;

        return (
          <g key={`route-${player.id}`} opacity={isPrimary ? 1 : 0.35}>
            {player.route.kind === 'zone' && (
              <ellipse
                cx={lastPt[0]}
                cy={lastPt[1]}
                rx={(player.route.zoneRadius ?? 4.5) * SCALE}
                ry={(player.route.zoneRadius ?? 4.5) * 0.68 * SCALE}
                fill={zoneFill}
                stroke={routeColor}
                strokeWidth={1.5}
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
              strokeDasharray={
                player.route.kind === 'motion' || player.route.kind === 'zone'
                  ? '7 5'
                  : undefined
              }
            />

            {/* End-Symbol: T-Balken für Block, Pfeilspitze für Pass/Motion */}
            {player.route.kind === 'block' ? (
              <line
                x1={lastPt[0] + Math.cos(angle + Math.PI / 2) * 8}
                y1={lastPt[1] + Math.sin(angle + Math.PI / 2) * 8}
                x2={lastPt[0] + Math.cos(angle - Math.PI / 2) * 8}
                y2={lastPt[1] + Math.sin(angle - Math.PI / 2) * 8}
                stroke={routeColor}
                strokeWidth={strokeW + 0.6}
                strokeLinecap="round"
              />
            ) : player.route.kind !== 'zone' ? (
              <polygon
                points="0,0 -10,-4.5 -10,4.5"
                fill={routeColor}
                transform={`translate(${lastPt[0]}, ${lastPt[1]}) rotate(${(angle * 180) / Math.PI})`}
              />
            ) : null}
          </g>
        );
      })}

      {/* Vorschau für aktuell gezeichnete Custom-Route */}
      {drawingMode && selectedPlayer && draftWaypoints.length > 0 && (
        <g>
          {(() => {
            const pts: [number, number][] = [
              toSvg(selectedPlayer.x, selectedPlayer.y),
              ...draftWaypoints.map(([wx, wy]) => toSvg(wx, wy)),
            ];
            return (
              <>
                <path
                  d={buildRoutePath(pts, false)}
                  fill="none"
                  stroke="var(--sl-accent)"
                  strokeWidth={2.8}
                  strokeDasharray={drawingRouteKind === 'motion' ? '7 5' : '4 3'}
                />
                {pts.slice(1).map(([px, py], idx) => (
                  <circle key={idx} cx={px} cy={py} r={4} fill="var(--sl-accent)" />
                ))}
              </>
            );
          })()}
        </g>
      )}

      {/* Spieler-Symbole */}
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

        return (
          <g
            key={player.id}
            transform={`translate(${cx}, ${cy})`}
            opacity={isPrimary ? 1 : 0.35}
            onPointerDown={(e) => handlePointerDownPlayer(e, player)}
            onPointerMove={(e) => handlePointerMovePlayer(e, player)}
            onPointerUp={handlePointerUpPlayer}
            onClick={(e) => e.stopPropagation()}
            className={
              interactive && !readOnly && isPrimary && !drawingMode
                ? draggingId === player.id
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : interactive && isPrimary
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
