import React, { useEffect, useState } from 'react';
import { Check, GitBranch, Pencil, Plus, RotateCcw, Trash2, User, X } from 'lucide-react';
import {
  DEFENSE_ACTION_KEYS,
  DEFENSE_MAN_ACTION_KEYS,
  depthToStepsHint,
  FOOTBALL_ACTIONS,
  getDefaultRouteDepth,
  getZoneRadii,
  MAN_COVERAGE_TAGS,
  OFFENSE_BLOCK_ACTION_KEYS,
  OFFENSE_MOTION_ACTION_KEYS,
  ROUTE_NAMES,
  ROUTES,
} from '../domain/routes.ts';
import {
  MAX_ROUTE_DEPTH_YARDS,
  MAX_ZONE_RADIUS_X,
  MAX_ZONE_RADIUS_Y,
  MIN_ROUTE_DEPTH_YARDS,
  MIN_ZONE_RADIUS,
  type BlockDirection,
  type DiagramPlayer,
  type ManCoverageTag,
  type PlaySide,
  type RouteKind,
} from '../domain/types.ts';
import type { ZoneUpdatePatch } from './FieldSvg.tsx';

export interface DrawModeOption {
  kind: RouteKind;
  label: string;
  ctaLabel: string;
}

interface RouteToolPanelProps {
  isOffense: boolean;
  primarySide: PlaySide;
  opposingSide: PlaySide;
  opposingFormation?: string;
  selectedPlayer: DiagramPlayer | null;
  selectedJointLabel?: string | null;
  canRemoveSelectedJoint?: boolean;
  maxHalfWidthYards: number;
  minPlayerYYards: number;
  maxPlayerYYards: number;
  drawingMode: boolean;
  drawingRouteKind: RouteKind;
  draftWaypointCount: number;
  drawModeOptions: DrawModeOption[];
  blockDirection: BlockDirection;
  manCoverageTag: ManCoverageTag;
  formatRouteLabel: (player: DiagramPlayer) => string | null;
  t: (key: string) => string;
  onSelectDrawMode: (kind: RouteKind) => void;
  onStartDrawing: () => void;
  onFinishDrawing: () => void;
  onCancelDrawing: () => void;
  onMovePlayerCoords: (playerId: string, x: number, y: number) => void;
  onRenamePlayerLabel: (playerId: string, label: string) => void;
  onApplyRouteTemplate: (
    templateName: string,
    overrideOptions?: { direction?: BlockDirection; depthYards?: number }
  ) => void;
  onChangeRouteDepth: (nextDepth: number) => void;
  onChangeBlockDirection: (nextDir: BlockDirection) => void;
  onClearMotionOnly: () => void;
  onClearPostSnapOnly: () => void;
  onUpdateZone: (playerId: string, patch: ZoneUpdatePatch) => void;
  onChangeManTag: (tag: ManCoverageTag) => void;
  onSetPlayerRotation: (playerId: string, rotation: number | undefined) => void;
  onAddOpposingDummy: () => void;
  onResetOpposingFormation: () => void;
  onRemoveOpposingDummy: (playerId: string) => void;
  onRemoveSelectedJoint?: () => void;
}

function clampAndRoundCoord(value: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped * 10) / 10;
}

function DrawModeMiniIcon({ kind }: { kind: RouteKind }) {
  if (kind === 'block') {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <line x1="8" y1="13" x2="8" y2="4" />
        <line x1="4" y1="4" x2="12" y2="4" />
      </svg>
    );
  }
  if (kind === 'motion') {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <line x1="2.5" y1="8" x2="12" y2="8" strokeDasharray="2.5 2" />
        <polyline points="9.5,5 13,8 9.5,11" />
      </svg>
    );
  }
  if (kind === 'zone') {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6">
        <ellipse cx="8" cy="8" rx="5.5" ry="4" strokeDasharray="2.5 1.8" />
      </svg>
    );
  }
  if (kind === 'man') {
    return (
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="3.5" cy="12" r="1.5" />
        <line x1="4.8" y1="10.7" x2="11.5" y2="4" strokeDasharray="2 1.8" />
        <polyline points="8.5,3.8 12,3.8 12,7.3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="4,13 4,7.5 11.5,3.5" />
      <polyline points="8.5,3 12,3.3 10.6,6.6" />
    </svg>
  );
}

const ROUTE_DISPLAY_LABELS: Record<string, string> = {
  In: 'In / Dig',
};

const QUICK_DEPTH_PRESETS: Array<{ label: string; yards: number }> = [
  { label: '3 St.', yards: 3 },
  { label: '5 yd', yards: 5 },
  { label: '10 yd', yards: 10 },
  { label: '15 yd', yards: 15 },
];

const COMPACT_BLOCK_LABELS: Record<string, string> = {
  Block: 'Drive',
  'Reach Block': 'Reach',
  Pull: 'Pull',
};

/**
 * Kompaktes 24x24 Mini-SVG-Symbol für Standard-Passrouten, Blocks, Motion & Defense-Aktionen.
 */
function RouteTileGlyph({ name }: { name: string }) {
  const common = {
    viewBox: '0 0 24 24',
    className: 'h-5 w-5 shrink-0',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (name) {
    case 'Go':
      return (
        <svg {...common}>
          <line x1="12" y1="20" x2="12" y2="5" />
          <polyline points="8.5,8.5 12,4.5 15.5,8.5" />
        </svg>
      );
    case 'Slant':
      return (
        <svg {...common}>
          <polyline points="8,20 8,14 17,6" />
          <polyline points="13,5.8 17.5,5.5 16.5,9.8" />
        </svg>
      );
    case 'In':
      return (
        <svg {...common}>
          <polyline points="16,20 16,10 6,10" />
          <polyline points="9.5,6.8 5.5,10 9.5,13.2" />
        </svg>
      );
    case 'Out':
      return (
        <svg {...common}>
          <polyline points="8,20 8,10 18,10" />
          <polyline points="14.5,6.8 18.5,10 14.5,13.2" />
        </svg>
      );
    case 'Curl':
      return (
        <svg {...common}>
          <path d="M9 20 V9 C9 6.5 13 6.5 14 9 L15 12" />
          <polyline points="12.2,10.5 15.2,12.5 16.6,9.2" />
        </svg>
      );
    case 'Comeback':
      return (
        <svg {...common}>
          <polyline points="9,20 9,7 16,12" />
          <polyline points="12.5,12.5 16.5,12.5 15.8,8.6" />
        </svg>
      );
    case 'Hitch':
      return (
        <svg {...common}>
          <polyline points="11,20 11,9 15,12" />
          <polyline points="12,12.8 15.6,12.4 14.6,9" />
        </svg>
      );
    case 'Post':
      return (
        <svg {...common}>
          <polyline points="15,20 15,12 7,5" />
          <polyline points="11,5.2 6.8,4.8 7.5,9" />
        </svg>
      );
    case 'Corner':
      return (
        <svg {...common}>
          <polyline points="9,20 9,12 17,5" />
          <polyline points="13,5.2 17.2,4.8 16.5,9" />
        </svg>
      );
    case 'Drag':
      return (
        <svg {...common}>
          <polyline points="19,18 19,14 5,12" />
          <polyline points="8.5,9.5 4.8,12 8.2,15" />
        </svg>
      );
    case 'Flat':
      return (
        <svg {...common}>
          <polyline points="6,18 9,14 18,13" />
          <polyline points="14.8,10.2 18.5,13 15,16" />
        </svg>
      );
    case 'Wheel':
      return (
        <svg {...common}>
          <path d="M6 19 C11 19 16 17 16 12 V5" />
          <polyline points="12.8,8.5 16,4.5 19.2,8.5" />
        </svg>
      );
    case 'Block':
      return (
        <svg {...common}>
          <line x1="12" y1="19" x2="12" y2="7" />
          <line x1="7" y1="7" x2="17" y2="7" />
        </svg>
      );
    case 'Reach Block':
      return (
        <svg {...common}>
          <line x1="8" y1="19" x2="15" y2="8" />
          <line x1="11.5" y1="6" x2="18.5" y2="10" />
        </svg>
      );
    case 'Pull':
      return (
        <svg {...common}>
          <path d="M18 15 C18 19 10 19 8 14 V7" />
          <line x1="4.5" y1="7" x2="11.5" y2="7" />
        </svg>
      );
    case 'Jet Motion':
      return (
        <svg {...common}>
          <line x1="19" y1="13" x2="6" y2="13" strokeDasharray="3 2.2" />
          <polyline points="9.5,9.5 5.5,13 9.5,16.5" />
        </svg>
      );
    case 'Orbit Motion':
      return (
        <svg {...common}>
          <path d="M19 11 C15 19 9 19 5 12" strokeDasharray="3 2.2" />
          <polyline points="4.5,15.5 5,11.5 8.8,13" />
        </svg>
      );
    case 'Blitz':
      return (
        <svg {...common}>
          <polyline points="15,20 12,13 9,5" />
          <polyline points="6.5,8.8 8.8,4.5 12.8,7" />
        </svg>
      );
    case 'Flat Zone':
    case 'Deep Third':
    case 'Hook/Curl':
      return (
        <svg {...common}>
          <ellipse cx="12" cy="9" rx="7" ry="4.5" strokeDasharray="3 2" />
          <line x1="12" y1="20" x2="12" y2="13.5" />
        </svg>
      );
    default:
      // Man Lock, Bracket, QB Spy
      return (
        <svg {...common}>
          <circle cx="7" cy="18" r="2" />
          <line x1="8.6" y1="16.4" x2="16.5" y2="7.5" strokeDasharray="2.5 2" />
          <polyline points="12.8,7 17,7 16.8,11.2" />
        </svg>
      );
  }
}

/**
 * Rechte Sidebar "Spieler & Route":
 * - Ganz oben (Issue #24): Ausgewählter Spieler, Zeichnen-Button, Modus (Route/Block/Motion bzw. Defense/ST) & X/Y-Koordinaten
 * - Danach: Aktive Aktions-Tags, Routentiefe / Depth und Preset-Routenkacheln
 */
export function RouteToolPanel({
  isOffense,
  primarySide,
  opposingSide,
  opposingFormation,
  selectedPlayer,
  selectedJointLabel = null,
  canRemoveSelectedJoint = false,
  maxHalfWidthYards,
  minPlayerYYards,
  maxPlayerYYards,
  drawingMode,
  drawingRouteKind,
  draftWaypointCount,
  drawModeOptions,
  blockDirection,
  manCoverageTag,
  formatRouteLabel,
  t,
  onSelectDrawMode,
  onStartDrawing,
  onFinishDrawing,
  onCancelDrawing,
  onMovePlayerCoords,
  onRenamePlayerLabel,
  onApplyRouteTemplate,
  onChangeRouteDepth,
  onChangeBlockDirection,
  onClearMotionOnly,
  onClearPostSnapOnly,
  onUpdateZone,
  onChangeManTag,
  onSetPlayerRotation,
  onAddOpposingDummy,
  onResetOpposingFormation,
  onRemoveOpposingDummy,
  onRemoveSelectedJoint,
}: RouteToolPanelProps) {
  const [xDraft, setXDraft] = useState(selectedPlayer ? String(selectedPlayer.x) : '');
  const [yDraft, setYDraft] = useState(selectedPlayer ? String(selectedPlayer.y) : '');

  useEffect(() => {
    if (!selectedPlayer) {
      setXDraft('');
      setYDraft('');
      return;
    }
    setXDraft(String(selectedPlayer.x));
    setYDraft(String(selectedPlayer.y));
  }, [selectedPlayer?.id, selectedPlayer?.x, selectedPlayer?.y]);

  const commitCoord = (axis: 'x' | 'y', raw: string) => {
    if (!selectedPlayer) return;
    const normalized = raw.replace(',', '.').trim();
    if (normalized === '' || normalized === '-' || normalized === '+' || normalized === '.') {
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;

    if (axis === 'x') {
      const nextX = clampAndRoundCoord(parsed, -maxHalfWidthYards, maxHalfWidthYards);
      if (nextX !== selectedPlayer.x) {
        onMovePlayerCoords(selectedPlayer.id, nextX, selectedPlayer.y);
      }
    } else {
      const nextY = clampAndRoundCoord(parsed, minPlayerYYards, maxPlayerYYards);
      if (nextY !== selectedPlayer.y) {
        onMovePlayerCoords(selectedPlayer.id, selectedPlayer.x, nextY);
      }
    }
  };

  const isJointOrigin = Boolean(selectedJointLabel);

  if (!selectedPlayer && !isJointOrigin) {
    return (
      <div className="space-y-3">
        <div className="space-y-2 pb-3 border-b border-sl-border">
          <button
            type="button"
            disabled
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sl-accent px-2.5 py-1.5 text-xs font-semibold text-sl-accent-contrast opacity-40"
          >
            <Pencil className="h-3.5 w-3.5" />
            {t('drawActionButton')}
          </button>
        </div>
        <div className="py-6 text-center space-y-1.5">
          <p className="text-xs font-medium text-sl-heading">Kein Spieler ausgewählt</p>
          <p className="text-xs text-sl-muted">
            Klicke einen Spieler, ein Routen-Gelenk oder einen Gegner-Dummy auf dem Spielfeld an.
          </p>
        </div>
      </div>
    );
  }

  const isPrimaryPlayer = isJointOrigin || Boolean(selectedPlayer && selectedPlayer.side === primarySide);

  return (
    <div className="space-y-3">
      {/* 1. Ausgewählter Spieler ODER ausgewähltes Gelenk (identisches Start-Verhalten) */}
      {isJointOrigin ? (
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-sl-border">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sl-accent/15 text-sl-heading">
              <GitBranch className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-sl-muted leading-none">Abzweigepunkt</p>
              <p className="text-xs font-semibold text-sl-heading truncate mt-0.5">
                {selectedJointLabel}
              </p>
            </div>
          </div>
          {canRemoveSelectedJoint && onRemoveSelectedJoint && (
            <button
              type="button"
              onClick={onRemoveSelectedJoint}
              title={t('removeJoint')}
              aria-label={t('removeJoint')}
              className="shrink-0 inline-flex items-center justify-center rounded-md border border-sl-border bg-sl-canvas p-1.5 text-sl-danger-text hover:bg-sl-elevated transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : (
        selectedPlayer && (
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-sl-border">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sl-accent/15 text-sl-heading">
                <User className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-sl-muted leading-none">
                  {isPrimaryPlayer ? t('selectedPlayerLabel') : t('dummyPanelTitle')}
                </p>
                <p className="text-xs font-semibold text-sl-heading truncate mt-0.5">
                  {selectedPlayer.assignmentKey} ({selectedPlayer.label})
                </p>
              </div>
            </div>
            <input
              type="text"
              aria-label="Spieler-Label"
              value={selectedPlayer.label}
              onChange={(e) => onRenamePlayerLabel(selectedPlayer.id, e.target.value)}
              className="w-12 shrink-0 rounded-md border border-sl-border bg-sl-canvas px-1.5 py-1 text-center font-mono text-[11px] font-semibold text-sl-heading focus:border-sl-accent focus:outline-none"
            />
          </div>
        )
      )}

      {/* 2. Zeichnen-Button, Zeichenmodus (Route/Block/Motion) & Spieler-Koordinaten ganz oben (Issue #24) */}
      <div className="space-y-2 pb-3 border-b border-sl-border">
        {isPrimaryPlayer && (
          <>
            {drawingMode ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onFinishDrawing}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sl-accent px-2.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t('finishDrawing')} ({draftWaypointCount})
                </button>
                <button
                  type="button"
                  onClick={onCancelDrawing}
                  title={t('cancel')}
                  aria-label={t('cancel')}
                  className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-canvas p-1.5 text-sl-muted hover:text-sl-primary transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onStartDrawing}
                title="Freie Wegpunkte direkt auf das Spielfeld zeichnen"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sl-accent px-2.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t('drawActionButton')}
              </button>
            )}

            <div
              role="group"
              aria-label="Zeichenmodus"
              className={`grid gap-1 rounded-lg border border-sl-border bg-sl-canvas p-0.5 ${
                drawModeOptions.length >= 4 ? 'grid-cols-2' : 'grid-cols-3'
              }`}
            >
              {drawModeOptions.map((opt) => {
                const active = drawingRouteKind === opt.kind;
                return (
                  <button
                    key={opt.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectDrawMode(opt.kind)}
                    className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sl-elevated text-sl-heading'
                        : 'text-sl-muted hover:text-sl-primary'
                    }`}
                  >
                    <DrawModeMiniIcon kind={opt.kind} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Direkt editierbare Spieler-Koordinaten (nur bei ausgewähltem Spieler) */}
        {!isJointOrigin && selectedPlayer && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-sl-muted shrink-0">Position</span>
            <div className="flex items-center gap-1.5">
              <label className="inline-flex items-center gap-1 text-[11px] text-sl-muted">
                <span>X</span>
                <input
                  type="number"
                  aria-label="Spieler X-Koordinate in Yards"
                  step={0.5}
                  min={-maxHalfWidthYards}
                  max={maxHalfWidthYards}
                  value={xDraft}
                  onChange={(e) => {
                    setXDraft(e.target.value);
                    commitCoord('x', e.target.value);
                  }}
                  onBlur={() => setXDraft(String(selectedPlayer.x))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitCoord('x', xDraft);
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  className="w-14 rounded-md border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
                />
              </label>
              <label className="inline-flex items-center gap-1 text-[11px] text-sl-muted">
                <span>Y</span>
                <input
                  type="number"
                  aria-label="Spieler Y-Koordinate in Yards (signiert)"
                  step={0.5}
                  min={minPlayerYYards}
                  max={maxPlayerYYards}
                  value={yDraft}
                  onChange={(e) => {
                    setYDraft(e.target.value);
                    commitCoord('y', e.target.value);
                  }}
                  onBlur={() => setYDraft(String(selectedPlayer.y))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitCoord('y', yDraft);
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  className="w-14 rounded-md border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
                />
              </label>
              <span className="font-mono text-[10px] text-sl-muted">yd</span>
            </div>
          </div>
        )}
      </div>

      {isPrimaryPlayer ? (
        <>
          {/* Aktive Aktion / Verkettungs-Übersicht (Motion → Route, nur bei Spieler-Fokus) */}
          {!isJointOrigin && selectedPlayer && (selectedPlayer.preSnapMotion || selectedPlayer.route) && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {selectedPlayer.preSnapMotion && (
                <span className="inline-flex items-center gap-1 rounded-md border border-sl-border-strong bg-sl-canvas px-2 py-0.5 font-medium text-sl-primary">
                  Motion: {selectedPlayer.preSnapMotion.name ?? 'Custom'}
                  <button
                    type="button"
                    onClick={onClearMotionOnly}
                    title={t('clearMotionOnly')}
                    className="text-sl-muted hover:text-sl-danger-text"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {selectedPlayer.preSnapMotion && selectedPlayer.route && (
                <span className="text-sl-muted" aria-hidden="true">
                  →
                </span>
              )}
              {selectedPlayer.route && (
                <span className="inline-flex items-center gap-1 rounded-md border border-sl-accent/60 bg-sl-elevated px-2 py-0.5 font-medium text-sl-heading">
                  {formatRouteLabel(selectedPlayer)}
                  <button
                    type="button"
                    onClick={onClearPostSnapOnly}
                    title={t('clearPostSnapOnly')}
                    className="text-sl-muted hover:text-sl-danger-text"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          )}

          {isOffense ? (
            <>
              {/* 1. Routentiefe / Depth direkt unter dem Spieler (nur im Spieler-Modus) */}
              {!isJointOrigin && selectedPlayer && (() => {
                const activePassName =
                  selectedPlayer.route?.name && ROUTES[selectedPlayer.route.name]
                    ? selectedPlayer.route.name
                    : null;
                const defaultDepth = getDefaultRouteDepth(activePassName ?? undefined) ?? 8;
                const currentDepth = selectedPlayer.route?.depthYards ?? defaultDepth;
                const isCustomDepth =
                  activePassName !== null && Math.abs(currentDepth - defaultDepth) >= 0.05;

                return (
                  <div className={`space-y-2.5 pb-3.5 border-b border-sl-border ${activePassName ? '' : 'opacity-60'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="route-depth-slider" className="text-xs font-medium text-sl-heading">
                        {t('routeDepthLabel')}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] tabular-nums text-sl-muted">
                          {activePassName
                            ? `${currentDepth} yd · ${depthToStepsHint(currentDepth)}`
                            : 'Route wählen'}
                        </span>
                        {isCustomDepth && (
                          <button
                            type="button"
                            onClick={() => onChangeRouteDepth(defaultDepth)}
                            title={t('routeDepthReset')}
                            className="inline-flex items-center text-sl-muted hover:text-sl-primary"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {QUICK_DEPTH_PRESETS.map((preset) => {
                        const isActive =
                          activePassName !== null && Math.abs(currentDepth - preset.yards) < 0.05;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={!activePassName}
                            onClick={() => onChangeRouteDepth(preset.yards)}
                            className={`rounded-md border py-1 text-[11px] font-medium tabular-nums transition-colors whitespace-nowrap disabled:cursor-not-allowed ${
                              isActive
                                ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                                : 'border-sl-border bg-sl-canvas text-sl-primary hover:bg-sl-elevated'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      id="route-depth-slider"
                      type="range"
                      disabled={!activePassName}
                      min={MIN_ROUTE_DEPTH_YARDS}
                      max={Math.min(20, MAX_ROUTE_DEPTH_YARDS)}
                      step={1}
                      value={Math.min(20, currentDepth)}
                      onChange={(e) => onChangeRouteDepth(Number.parseFloat(e.target.value))}
                      className="w-full accent-sl-accent h-1.5 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                );
              })()}

              {/* 2. Route-Wahl als kompakte 2-Spalten-Kacheln mit Mini-SVG-Symbolen */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-sl-heading">{t('routeChoiceTitle')}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {ROUTE_NAMES.map((rName) => {
                    const active = !isJointOrigin && selectedPlayer?.route?.name === rName;
                    return (
                      <button
                        key={rName}
                        type="button"
                        onClick={() => onApplyRouteTemplate(rName)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast shadow-sm'
                            : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-border-strong hover:bg-sl-elevated'
                        }`}
                      >
                        <RouteTileGlyph name={rName} />
                        <span className="whitespace-nowrap">
                          {ROUTE_DISPLAY_LABELS[rName] ?? rName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Pre-Snap Motion */}
              <div className="space-y-2 border-t border-sl-border pt-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-sl-heading">{t('preSnapMotionTitle')}</p>
                  {!isJointOrigin && selectedPlayer?.preSnapMotion && (
                    <button
                      type="button"
                      onClick={onClearMotionOnly}
                      className="text-[11px] text-sl-muted hover:text-sl-danger-text"
                    >
                      {t('clearMotionOnly')}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {OFFENSE_MOTION_ACTION_KEYS.map((mKey) => {
                    const tpl = FOOTBALL_ACTIONS[mKey];
                    const active = !isJointOrigin && selectedPlayer?.preSnapMotion?.name === mKey;
                    return (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => onApplyRouteTemplate(mKey)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                            : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-border-strong hover:bg-sl-elevated'
                        }`}
                      >
                        <RouteTileGlyph name={mKey} />
                        <span className="whitespace-nowrap">{tpl.labelDe}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Offense-Blocks inkl. Links/Rechts-Richtung */}
              <div className="space-y-2 border-t border-sl-border pt-3">
                <div className="flex items-center justify-between gap-1.5">
                  <p className="text-xs font-medium text-sl-heading">Blocks</p>
                  <div className="inline-flex rounded-md border border-sl-border bg-sl-canvas p-0.5">
                    {(['auto', 'left', 'right'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => onChangeBlockDirection(dir)}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                          blockDirection === dir
                            ? 'bg-sl-elevated text-sl-heading'
                            : 'text-sl-muted hover:text-sl-primary'
                        }`}
                      >
                        {dir === 'auto'
                          ? t('dirAuto')
                          : dir === 'left'
                            ? t('dirLeft')
                            : t('dirRight')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {OFFENSE_BLOCK_ACTION_KEYS.map((aName) => {
                    const tpl = FOOTBALL_ACTIONS[aName];
                    const active = !isJointOrigin && selectedPlayer?.route?.name === aName;
                    return (
                      <button
                        key={aName}
                        type="button"
                        onClick={() => onApplyRouteTemplate(aName)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                            : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-border-strong hover:bg-sl-elevated'
                        }`}
                      >
                        <RouteTileGlyph name={aName} />
                        <span className="whitespace-nowrap">
                          {COMPACT_BLOCK_LABELS[aName] ?? tpl.labelDe}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* DEFENSE-KONTEXT: Coverage-Zonen, Blitz & Man-to-Man als 2-Spalten-Kacheln */
            <div className="space-y-3.5">
              <div className="space-y-2">
                <p className="text-xs font-medium text-sl-heading">Coverage & Blitz</p>
                <div className="grid grid-cols-2 gap-2">
                  {DEFENSE_ACTION_KEYS.map((aName) => {
                    const tpl = FOOTBALL_ACTIONS[aName];
                    const active = !isJointOrigin && selectedPlayer?.route?.name === aName;
                    return (
                      <button
                        key={aName}
                        type="button"
                        onClick={() => onApplyRouteTemplate(aName)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2.5 py-2.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                            : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-border-strong hover:bg-sl-elevated'
                        }`}
                      >
                        <RouteTileGlyph name={aName} />
                        <span className="whitespace-nowrap">{tpl.labelDe}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isJointOrigin && selectedPlayer?.route?.kind === 'zone' && (() => {
                const [rx, ry] = getZoneRadii(selectedPlayer.route);
                return (
                  <div className="space-y-2.5 border-t border-sl-border pt-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-sl-heading">{t('zoneSizeTitle')}</span>
                      <span className="font-mono text-[11px] tabular-nums text-sl-muted">
                        {rx} × {ry} yd
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label htmlFor="zone-width-slider" className="text-sl-muted">
                          {t('zoneWidthLabel')}
                        </label>
                        <span className="font-mono tabular-nums text-sl-primary">{rx} yd</span>
                      </div>
                      <input
                        id="zone-width-slider"
                        type="range"
                        min={MIN_ZONE_RADIUS}
                        max={MAX_ZONE_RADIUS_X}
                        step={0.5}
                        value={rx}
                        onChange={(e) =>
                          onUpdateZone(selectedPlayer.id, {
                            zoneRadius: Number.parseFloat(e.target.value),
                          })
                        }
                        className="w-full accent-sl-accent h-1.5 cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label htmlFor="zone-depth-slider" className="text-sl-muted">
                          {t('zoneDepthLabel')}
                        </label>
                        <span className="font-mono tabular-nums text-sl-primary">{ry} yd</span>
                      </div>
                      <input
                        id="zone-depth-slider"
                        type="range"
                        min={MIN_ZONE_RADIUS}
                        max={MAX_ZONE_RADIUS_Y}
                        step={0.5}
                        value={ry}
                        onChange={(e) =>
                          onUpdateZone(selectedPlayer.id, {
                            zoneRadiusY: Number.parseFloat(e.target.value),
                          })
                        }
                        className="w-full accent-sl-accent h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-2.5 border-t border-sl-border pt-3.5">
                <p className="text-xs font-medium text-sl-heading">{t('manCoverageTitle')}</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {DEFENSE_MAN_ACTION_KEYS.map((mName) => {
                    const tpl = FOOTBALL_ACTIONS[mName];
                    const active = !isJointOrigin && selectedPlayer?.route?.name === mName;
                    return (
                      <button
                        key={mName}
                        type="button"
                        onClick={() => onApplyRouteTemplate(mName)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                            : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-border-strong hover:bg-sl-elevated'
                        }`}
                      >
                        <RouteTileGlyph name={mName} />
                        <span className="whitespace-nowrap">{tpl.labelDe}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-sl-muted">{t('manTagLabel')}</span>
                  <div className="grid grid-cols-5 gap-1">
                    {MAN_COVERAGE_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onChangeManTag(tag)}
                        className={`rounded-md border py-1 font-mono text-[10px] font-semibold transition-colors ${
                          manCoverageTag === tag
                            ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                            : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : selectedPlayer ? (
        /* Dediziertes Panel für ausgewählten Gegner-Dummy */
        <div className="space-y-3.5">
          <p className="text-xs text-sl-muted">
            Gegner-Dummy auf dem Spielfeld ziehen, um Front, Shade oder Coverage-Look anzupassen.
          </p>

          <div className="space-y-1.5">
            <p className="text-[11px] text-sl-muted">Schnell-Position</p>
            <div className="grid grid-cols-4 gap-1.5">
              {(opposingSide === 'defense'
                ? ['NT', '3T', 'DE', 'DT', 'LB', 'NB', 'CB', 'S']
                : ['QB', 'RB', 'WR', 'TE', 'LT', 'C', 'RG', 'RT']
              ).map((presetLbl) => (
                <button
                  key={presetLbl}
                  type="button"
                  onClick={() => onRenamePlayerLabel(selectedPlayer.id, presetLbl)}
                  className={`rounded-lg border px-2 py-1.5 font-mono text-xs font-medium transition-colors ${
                    selectedPlayer.label === presetLbl
                      ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                      : 'border-sl-border bg-sl-canvas text-sl-primary hover:bg-sl-elevated'
                  }`}
                >
                  {presetLbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-sl-border pt-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="dummy-rotation-slider" className="text-sl-muted">
                {t('dummyRotationLabel')}
              </label>
              <span className="font-mono text-[11px] tabular-nums text-sl-heading">
                {typeof selectedPlayer.rotation === 'number'
                  ? `${selectedPlayer.rotation > 0 ? '+' : ''}${selectedPlayer.rotation}°`
                  : t('dummyRotationOff')}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: t('dummyRotationOff'), value: undefined },
                { label: '-45°', value: -45 },
                { label: '0°', value: 0 },
                { label: '+45°', value: 45 },
              ].map((preset) => {
                const active =
                  preset.value === undefined
                    ? selectedPlayer.rotation === undefined
                    : selectedPlayer.rotation === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onSetPlayerRotation(selectedPlayer.id, preset.value)}
                    className={`rounded-lg border py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                        : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <input
              id="dummy-rotation-slider"
              type="range"
              min={-180}
              max={180}
              step={15}
              value={selectedPlayer.rotation ?? 0}
              onChange={(e) =>
                onSetPlayerRotation(selectedPlayer.id, Number.parseInt(e.target.value, 10))
              }
              className="w-full accent-sl-accent h-1.5 cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-sl-border pt-3">
            <button
              type="button"
              onClick={onAddOpposingDummy}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Dummy
            </button>

            {opposingFormation && (
              <button
                type="button"
                onClick={onResetOpposingFormation}
                className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-muted hover:text-sl-primary transition-colors"
                title={t('resetOpposingFormation')}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onRemoveOpposingDummy(selectedPlayer.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-muted hover:text-sl-danger-text transition-colors"
              title={t('removeDummy')}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('removeDummy')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
