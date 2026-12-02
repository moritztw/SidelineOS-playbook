import React from 'react';
import { Check, Eraser, Pencil, Redo2, Undo2, X } from 'lucide-react';
import type { DiagramPlayer, RouteKind } from '../domain/types.ts';

export interface DrawModeOption {
  kind: RouteKind;
  label: string;
  ctaLabel: string;
}

interface CanvasDrawBarProps {
  isOffense: boolean;
  readOnly: boolean;
  selectedPlayer: DiagramPlayer | null;
  primarySide: 'offense' | 'defense';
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
 * Einzeilige Zeichen-, Modus- und Undo/Redo-Leiste direkt unterhalb des Spielfelds.
 */
export function CanvasDrawBar({
  isOffense,
  readOnly,
  selectedPlayer,
  primarySide,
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
}: CanvasDrawBarProps) {
  const canDrawForSelected = Boolean(selectedPlayer && selectedPlayer.side === primarySide);
  const canClear = Boolean(
    selectedPlayer?.route || selectedPlayer?.preSnapMotion || drawingMode
  );

  if (readOnly) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-sl-border bg-sl-surface px-3.5 py-2 text-xs text-sl-muted">
        <span className="truncate">{t('readOnlyHint')}</span>
        {selectedPlayer && (
          <span className="font-mono tabular-nums text-sl-primary shrink-0">
            {selectedPlayer.label} ({selectedPlayer.x >= 0 ? `+${selectedPlayer.x}` : selectedPlayer.x} yd,{' '}
            {Math.abs(selectedPlayer.y)} yd)
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sl-border bg-sl-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Freihand-/Wegpunkt-Zeichnen starten oder abschließen */}
        {drawingMode ? (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={onFinishDrawing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Pencil className="h-3.5 w-3.5" />
            Zeichnen
          </button>
        )}

        <div className="mx-0.5 h-5 w-px bg-sl-border hidden sm:block" aria-hidden="true" />

        {/* Kontext-getrennte Zeichenmodi (Offense: Route/Block/Motion · Defense: Blitz/Zone/Man) */}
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
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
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

      {/* Rechter kompakter Kontexthinweis / Spielerkoordinaten */}
      <div className="flex items-center gap-2 text-xs text-sl-muted min-w-0">
        <span className="truncate hidden xl:inline">
          {drawingMode
            ? drawingRouteKind === 'zone'
              ? 'Zielpunkt für Zone klicken, dann Fertig.'
              : drawingRouteKind === 'man'
                ? 'Gegner-Spieler oder Zielpunkt klicken.'
                : 'Wegpunkte auf dem Feld klicken, dann Fertig.'
            : isOffense
              ? 'Spieler ziehen · Fläche ziehen verschiebt LOS'
              : 'Spieler & Zonen ziehen · Fläche ziehen verschiebt LOS'}
        </span>
        {selectedPlayer && (
          <span className="font-mono tabular-nums text-[11px] text-sl-primary shrink-0">
            {selectedPlayer.label} ({selectedPlayer.x >= 0 ? `+${selectedPlayer.x}` : selectedPlayer.x} yd,{' '}
            {Math.abs(selectedPlayer.y)} yd)
          </span>
        )}
      </div>
    </div>
  );
}
