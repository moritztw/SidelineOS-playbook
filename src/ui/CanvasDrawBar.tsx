import React, { useEffect, useState } from 'react';
import { Check, Eraser, Pencil, Redo2, Undo2, X } from 'lucide-react';
import type { DiagramPlayer, PlaySide, RouteKind } from '../domain/types.ts';

export interface DrawModeOption {
  kind: RouteKind;
  label: string;
  ctaLabel: string;
}

interface CanvasDrawBarProps {
  readOnly: boolean;
  selectedPlayer: DiagramPlayer | null;
  primarySide: PlaySide;
  maxHalfWidthYards: number;
  maxAbsYYards?: number;
  drawingMode: boolean;
  drawingRouteKind: RouteKind;
  draftWaypointCount: number;
  drawModeOptions: DrawModeOption[];
  canUndo: boolean;
  canRedo: boolean;
  t: (key: string) => string;
  onSelectDrawMode: (kind: RouteKind) => void;
  onStartDrawing: () => void;
  onFinishDrawing: () => void;
  onCancelDrawing: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onClearRoute: () => void;
  onMovePlayerCoords: (playerId: string, x: number, y: number) => void;
}

const DEFAULT_MAX_ABS_Y_YARDS = 25;

function clampAndRound(value: number, min: number, max: number): number {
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

/**
 * Einzeilige Zeichen-, Modus-, Undo/Redo- und Koordinatenleiste direkt unterhalb des Spielfelds.
 * Spieler-Koordinaten X/Y sind direkt als rohe signierte Yards-Werte (0.5 yd Schritte) editierbar.
 */
export function CanvasDrawBar({
  readOnly,
  selectedPlayer,
  primarySide,
  maxHalfWidthYards,
  maxAbsYYards = DEFAULT_MAX_ABS_Y_YARDS,
  drawingMode,
  drawingRouteKind,
  draftWaypointCount,
  drawModeOptions,
  canUndo,
  canRedo,
  t,
  onSelectDrawMode,
  onStartDrawing,
  onFinishDrawing,
  onCancelDrawing,
  onUndo,
  onRedo,
  onClearRoute,
  onMovePlayerCoords,
}: CanvasDrawBarProps) {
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

  const canDrawForSelected = Boolean(selectedPlayer && selectedPlayer.side === primarySide);
  const canClear = Boolean(
    selectedPlayer?.route || selectedPlayer?.preSnapMotion || drawingMode
  );

  const commitCoord = (axis: 'x' | 'y', raw: string) => {
    if (!selectedPlayer || readOnly) return;
    const normalized = raw.replace(',', '.').trim();
    if (normalized === '' || normalized === '-' || normalized === '+' || normalized === '.') {
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;

    if (axis === 'x') {
      const nextX = clampAndRound(parsed, -maxHalfWidthYards, maxHalfWidthYards);
      if (nextX !== selectedPlayer.x) {
        onMovePlayerCoords(selectedPlayer.id, nextX, selectedPlayer.y);
      }
    } else {
      const nextY = clampAndRound(parsed, -maxAbsYYards, maxAbsYYards);
      if (nextY !== selectedPlayer.y) {
        onMovePlayerCoords(selectedPlayer.id, selectedPlayer.x, nextY);
      }
    }
  };

  if (readOnly) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-sl-border bg-sl-surface px-3 py-2 text-xs text-sl-muted">
        <span className="truncate">{t('readOnlyHint')}</span>
        {selectedPlayer && (
          <span className="font-mono tabular-nums text-sl-primary shrink-0">
            {selectedPlayer.label} (X: {selectedPlayer.x}, Y: {selectedPlayer.y} yd)
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sl-border bg-sl-surface px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Freihand-/Wegpunkt-Zeichnen starten oder abschließen */}
        {drawingMode ? (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={onFinishDrawing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-2.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              {t('finishDrawing')} ({draftWaypointCount})
            </button>
            <button
              type="button"
              onClick={onCancelDrawing}
              title={t('cancel')}
              className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-canvas p-1.5 text-sl-muted hover:text-sl-primary transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!canDrawForSelected}
            onClick={onStartDrawing}
            title={
              canDrawForSelected
                ? 'Freie Wegpunkte direkt auf das Spielfeld zeichnen'
                : 'Zuerst einen eigenen Spieler auf dem Feld auswählen'
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-2.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Pencil className="h-3.5 w-3.5" />
            Zeichnen
          </button>
        )}

        <div className="mx-0.5 h-5 w-px bg-sl-border hidden sm:block" aria-hidden="true" />

        {/* Kontext-getrennte Zeichenmodi */}
        <div
          role="group"
          aria-label="Zeichenmodus"
          className="inline-flex items-center rounded-lg border border-sl-border bg-sl-canvas p-0.5 gap-0.5"
        >
          {drawModeOptions.map((opt) => {
            const active = drawingRouteKind === opt.kind;
            return (
              <button
                key={opt.kind}
                type="button"
                aria-pressed={active}
                disabled={!canDrawForSelected}
                onClick={() => onSelectDrawMode(opt.kind)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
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

        <div className="mx-0.5 h-5 w-px bg-sl-border hidden sm:block" aria-hidden="true" />

        {/* Undo / Redo + Aktion entfernen */}
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={`${t('undo')} (Strg+Z)`}
            aria-label={t('undo')}
            className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-canvas p-1.5 text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={`${t('redo')} (Strg+Umschalt+Z)`}
            aria-label={t('redo')}
            className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-canvas p-1.5 text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canClear}
            onClick={onClearRoute}
            title={t('clearRoute')}
            aria-label={t('clearRoute')}
            className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-canvas p-1.5 text-sl-muted hover:text-sl-danger-text transition-colors disabled:opacity-35"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Rechts: direkt editierbare signierte Spieler-Koordinaten (X / Y in Yards) */}
      {selectedPlayer && (
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-mono text-[11px] font-semibold text-sl-heading">
            {selectedPlayer.label}
          </span>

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
              className="w-16 rounded-md border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
            />
          </label>

          <label className="inline-flex items-center gap-1 text-[11px] text-sl-muted">
            <span>Y</span>
            <input
              type="number"
              aria-label="Spieler Y-Koordinate in Yards (signiert)"
              step={0.5}
              min={-maxAbsYYards}
              max={maxAbsYYards}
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
              className="w-16 rounded-md border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
            />
          </label>

          <span className="font-mono text-[10px] text-sl-muted">yd</span>
        </div>
      )}
    </div>
  );
}
