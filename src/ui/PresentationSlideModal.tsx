import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize2,
  Minimize2,
  Square,
  X,
} from 'lucide-react';
import type { BoardBlock, PlayRecord } from '../domain/types.ts';
import { resolveSurface } from '../domain/sportPacks.ts';
import { FieldSvg } from './FieldSvg.tsx';

interface PresentationSlideModalProps {
  open: boolean;
  title?: string;
  plays: PlayRecord[];
  initialIndex?: number;
  locale?: string;
  t: (key: string) => string;
  onClose: () => void;
}

function ReadOnlyBlockCard({
  block,
  play,
}: {
  block: BoardBlock;
  play: PlayRecord;
}) {
  return (
    <div className="rounded-lg border border-sl-border bg-sl-canvas p-3 space-y-1.5">
      {block.title && (
        <h4 className="text-xs font-semibold uppercase tracking-wide text-sl-heading">
          {block.title}
        </h4>
      )}

      {block.kind === 'football_meta' && (
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
          <dt className="text-sl-muted">Formation</dt>
          <dd className="font-medium text-sl-primary truncate">{play.formationName || '—'}</dd>
          <dt className="text-sl-muted">Play-Type</dt>
          <dd className="font-medium text-sl-primary truncate">{play.playType || '—'}</dd>
          {play.tags.length > 0 && (
            <>
              <dt className="text-sl-muted">Tags</dt>
              <dd className="font-medium text-sl-primary truncate">{play.tags.join(', ')}</dd>
            </>
          )}
        </dl>
      )}

      {block.kind === 'assignments' && (
        <div className="space-y-1">
          {play.assignments.filter((a) => a.text.trim().length > 0).length === 0 ? (
            <p className="text-xs text-sl-muted">—</p>
          ) : (
            play.assignments
              .filter((a) => a.text.trim().length > 0)
              .map((a) => (
                <div key={a.playerId} className="flex items-start gap-2 text-xs">
                  <span className="rounded bg-sl-elevated px-1.5 py-0.5 font-semibold text-sl-heading shrink-0">
                    {a.position}
                  </span>
                  <span className="text-sl-primary leading-snug">{a.text}</span>
                </div>
              ))
          )}
        </div>
      )}

      {block.kind === 'richtext' && (
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-sl-primary">
          {block.content.trim() || '—'}
        </p>
      )}

      {block.kind === 'table' && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                {block.columns.map((col, i) => (
                  <th
                    key={i}
                    className="border-b border-sl-border px-2 py-1 text-left font-semibold text-sl-heading"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, ri) => (
                <tr key={ri} className="border-b border-sl-border/50 last:border-b-0">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2 py-1 text-sl-primary">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {block.kind === 'checklist' && (
        <ul className="space-y-1">
          {block.items.map((item) => (
            <li key={item.id} className="flex items-start gap-1.5 text-xs text-sl-primary">
              {item.done ? (
                <CheckSquare className="mt-0.5 h-3.5 w-3.5 text-sl-accent shrink-0" />
              ) : (
                <Square className="mt-0.5 h-3.5 w-3.5 text-sl-muted shrink-0" />
              )}
              <span className={item.done ? 'line-through text-sl-muted' : ''}>{item.text}</span>
            </li>
          ))}
        </ul>
      )}

      {block.kind === 'meta' && (
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
          {block.entries.map((entry, i) => (
            <React.Fragment key={i}>
              <dt className="text-sl-muted truncate">{entry.key}</dt>
              <dd className="font-medium text-sl-primary truncate">{entry.value || '—'}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * Ablenkungsfreier Vollbild-Präsentations- / Folienmodus für Spiel- & Trainingsbesprechungen.
 * Nutzt ein sicheres Fixed-Overlay mit optionalem Fullscreen-API-Upgrade (iframe-sicher).
 */
export function PresentationSlideModal({
  open,
  title,
  plays,
  initialIndex = 0,
  locale,
  t,
  onClose,
}: PresentationSlideModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState(0);
  const [showText, setShowText] = useState(true);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const clamped = Math.max(0, Math.min(plays.length - 1, initialIndex));
    setIndex(clamped);
  }, [open, initialIndex, plays.length]);

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      }
    } catch {
      // Im restriktiven iFrame-Kontext bleibt das Fixed-Vollbild-Overlay aktiv
    }
  }, []);

  const handleClose = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [onClose]);

  const goPrev = useCallback(() => {
    setIndex((prev) => (prev > 0 ? prev - 1 : plays.length - 1));
  }, [plays.length]);

  const goNext = useCallback(() => {
    setIndex((prev) => (prev < plays.length - 1 ? prev + 1 : 0));
  }, [plays.length]);

  useEffect(() => {
    if (!open || plays.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setShowText((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, plays.length, goNext, goPrev, handleClose, toggleFullscreen]);

  if (!open || plays.length === 0) return null;

  const currentPlay = plays[Math.max(0, Math.min(plays.length - 1, index))];
  const surface = resolveSurface(currentPlay.surfaceId ?? currentPlay.diagram.surfaceId, currentPlay.diagram.format);
  const surfaceLabel = locale === 'en' ? surface.labelEn : surface.labelDe;
  const blocks = currentPlay.blocks ?? [];
  const hasLegacyContent =
    blocks.length === 0 &&
    (currentPlay.notes.trim().length > 0 ||
      currentPlay.assignments.some((a) => a.text.trim().length > 0));

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('presentTitle')}
      className="fixed inset-0 z-50 flex flex-col bg-sl-canvas text-sl-primary"
    >
      {/* Kopfzeile */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-sl-border bg-sl-surface px-4 py-2.5 shrink-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-sl-heading truncate">{currentPlay.name}</h2>
            {currentPlay.formationName && (
              <span className="rounded-md bg-sl-elevated px-2 py-0.5 text-xs font-medium text-sl-primary">
                {currentPlay.formationName}
              </span>
            )}
            {currentPlay.playType && (
              <span className="rounded-md border border-sl-border px-2 py-0.5 text-xs text-sl-muted">
                {currentPlay.playType}
              </span>
            )}
            <span className="rounded-md border border-sl-border px-2 py-0.5 text-xs text-sl-muted">
              {surfaceLabel}
            </span>
          </div>
          {title && <p className="text-xs text-sl-muted truncate">{title}</p>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded-md bg-sl-canvas border border-sl-border px-2.5 py-1 text-xs font-semibold text-sl-heading tabular-nums">
            {index + 1} / {plays.length}
          </span>

          <button
            type="button"
            onClick={() => setShowText((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showText
                ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('presentToggleText')}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title={isNativeFullscreen ? t('presentExitFullscreen') : t('presentToggleFullscreen')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors"
          >
            {isNativeFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden md:inline">
              {isNativeFullscreen ? t('presentExitFullscreen') : t('presentToggleFullscreen')}
            </span>
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1 rounded-lg bg-sl-elevated px-2.5 py-1.5 text-xs font-semibold text-sl-heading hover:bg-sl-accent hover:text-sl-accent-contrast transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('presentClose')}</span>
          </button>
        </div>
      </header>

      {/* Hauptbühne */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="relative flex flex-1 items-center justify-center p-4 sm:p-6 min-w-0 overflow-hidden">
          {plays.length > 1 && (
            <button
              type="button"
              onClick={goPrev}
              aria-label={t('presentPrev')}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 rounded-full border border-sl-border bg-sl-surface/90 p-2 text-sl-heading shadow hover:bg-sl-elevated transition-colors"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          <div className="w-full max-w-5xl max-h-full flex items-center justify-center">
            <FieldSvg
              diagram={currentPlay.diagram}
              selectedPlayerId={null}
              interactive={false}
              className="w-full max-h-[calc(100vh-170px)] rounded-xl border border-sl-border shadow-lg"
            />
          </div>

          {plays.length > 1 && (
            <button
              type="button"
              onClick={goNext}
              aria-label={t('presentNext')}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 rounded-full border border-sl-border bg-sl-surface/90 p-2 text-sl-heading shadow hover:bg-sl-elevated transition-colors"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Optionale Coaching-Notizen / Textmodule-Spalte */}
        {showText && (
          <aside className="w-80 xl:w-96 border-l border-sl-border bg-sl-surface p-4 overflow-y-auto space-y-3 shrink-0 hidden md:block">
            {blocks.length > 0 ? (
              blocks.map((block) => (
                <ReadOnlyBlockCard key={block.id} block={block} play={currentPlay} />
              ))
            ) : hasLegacyContent ? (
              <>
                {currentPlay.assignments.some((a) => a.text.trim().length > 0) && (
                  <ReadOnlyBlockCard
                    block={{ id: 'legacy-assign', kind: 'assignments', title: t('assignments') }}
                    play={currentPlay}
                  />
                )}
                {currentPlay.notes.trim().length > 0 && (
                  <ReadOnlyBlockCard
                    block={{
                      id: 'legacy-notes',
                      kind: 'richtext',
                      title: t('coachingNotes'),
                      content: currentPlay.notes,
                    }}
                    play={currentPlay}
                  />
                )}
              </>
            ) : (
              <p className="text-xs text-sl-muted">{t('presentNoTextModules')}</p>
            )}
          </aside>
        )}
      </div>

      {/* Fußzeile: Folien-Leiste + Hotkey-Hinweis */}
      <footer className="flex items-center justify-between gap-3 border-t border-sl-border bg-sl-surface px-4 py-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-[70%] py-0.5">
          {plays.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setIndex(idx)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                idx === index
                  ? 'bg-sl-accent text-sl-accent-contrast'
                  : 'bg-sl-canvas text-sl-muted hover:bg-sl-elevated hover:text-sl-primary'
              }`}
            >
              {idx + 1}. {p.name}
            </button>
          ))}
        </div>
        <span className="hidden lg:inline text-[11px] text-sl-muted whitespace-nowrap">
          {t('presentHotkeysHint')}
        </span>
      </footer>
    </div>
  );
}
