import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EntityEmbedProps, ResolvedEntitySummary } from '@sidelineos/plugin-sdk';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  FlipHorizontal2,
  Layers,
  Lock,
  Radio,
} from 'lucide-react';
import { buildPlaybookEntityUri } from '../domain/entities.ts';
import { mirrorDiagram } from '../domain/mirror.ts';
import { resolveSurface } from '../domain/sportPacks.ts';
import type { PlayRecord, PlaybookRecord } from '../domain/types.ts';
import { playbookApi, type EntityEmbedDataResponse } from '../services/playbookApi.ts';
import { FieldSvg } from './FieldSvg.tsx';

function readLiveBoolean(state: Record<string, unknown> | undefined, key: string, fallback: boolean): boolean {
  return typeof state?.[key] === 'boolean' ? (state[key] as boolean) : fallback;
}

function readLiveNumber(state: Record<string, unknown> | undefined, key: string, fallback: number): number {
  const val = state?.[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function renderEntityIcon(entityType: string, iconName?: string, accessible = true) {
  if (!accessible) return <Lock className="h-3.5 w-3.5 shrink-0 text-sl-muted" />;
  if (entityType === 'playbook' || iconName === 'layers') {
    return <Layers className="h-3.5 w-3.5 shrink-0 text-sl-accent" />;
  }
  if (iconName === 'clock') {
    return <Clock className="h-3.5 w-3.5 shrink-0 text-sl-accent" />;
  }
  return <BookOpen className="h-3.5 w-3.5 shrink-0 text-sl-accent" />;
}

/**
 * Einheitliche SDK-v3.0-Komponente `EntityEmbed` für alle 4 Darstellungsmodi:
 * - `'chip'`: kompakte einzeilige Referenz
 * - `'card'`: reichhaltige Vorschaukarte (Anhänge, Mein Bereich & Space-Hub)
 * - `'embed'`: interaktiver Play-/Playbook-Viewer mit Spiegelung, Folien & Notizen
 * - `'stage'`: maximierte Live-Bühne (z. B. `SidelineOS-rooms`) inkl. `liveSession`-Synchronisierung
 */
export function PlaybookEntityEmbed({
  uri,
  entityType,
  id,
  mode,
  summary: initialSummary,
  config,
  subjectMode,
  subjectUserUuid,
  liveSession,
  onOpen,
  ctx,
}: EntityEmbedProps) {
  const effectiveSubjectMode =
    subjectMode ??
    (typeof config?.subjectMode === 'string'
      ? (config.subjectMode as EntityEmbedProps['subjectMode'])
      : undefined);
  const effectiveSubjectUserUuid =
    subjectUserUuid ??
    (typeof config?.subjectUserUuid === 'string' ? config.subjectUserUuid : null);

  const [embedData, setEmbedData] = useState<EntityEmbedDataResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(mode !== 'chip' || !initialSummary);
  const [error, setError] = useState<string | null>(null);

  // Interaktive Viewer- & Bühnen-Zustände
  const [localSlideIndex, setLocalSlideIndex] = useState(0);
  const [localMirrored, setLocalMirrored] = useState(false);
  const [localShowNotes, setLocalShowNotes] = useState(mode === 'stage');

  const apiFetchRef = useRef(ctx.apiFetch);
  apiFetchRef.current = ctx.apiFetch;
  const lastTrackedPlayIdRef = useRef<string | null>(null);

  const shouldFetchDetails = mode !== 'chip' || !initialSummary;

  useEffect(() => {
    if (!shouldFetchDetails || !uri) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    void playbookApi
      .getEntityEmbedData(apiFetchRef.current, {
        uri,
        subjectMode: effectiveSubjectMode,
        subjectUserUuid: effectiveSubjectUserUuid,
      })
      .then((res) => {
        if (cancelled) return;
        setEmbedData(res);
        setLocalSlideIndex(0);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Inhalt konnte nicht geladen werden.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shouldFetchDetails, uri, effectiveSubjectMode, effectiveSubjectUserUuid]);

  const summary: ResolvedEntitySummary | null = embedData?.summary ?? initialSummary ?? null;
  const accessible = summary ? summary.accessible : true;

  const deck: PlayRecord[] = useMemo(() => {
    if (embedData?.kind === 'play' && embedData.play) return [embedData.play];
    if (embedData?.kind === 'playbook' && Array.isArray(embedData.plays)) return embedData.plays;
    return [];
  }, [embedData]);

  const isSpectator = mode === 'stage' && liveSession?.role === 'spectator';
  const isPresenter = mode === 'stage' && liveSession?.role === 'presenter';

  const activeSlideIndex = useMemo(() => {
    if (deck.length === 0) return 0;
    const raw = isSpectator
      ? readLiveNumber(liveSession?.state, 'slideIndex', localSlideIndex)
      : localSlideIndex;
    return Math.max(0, Math.min(deck.length - 1, Math.floor(raw)));
  }, [deck.length, isSpectator, liveSession?.state, localSlideIndex]);

  const activeMirrored = isSpectator
    ? readLiveBoolean(liveSession?.state, 'mirrored', localMirrored)
    : localMirrored;
  const activeShowNotes = isSpectator
    ? readLiveBoolean(liveSession?.state, 'showNotes', localShowNotes)
    : localShowNotes;

  const currentPlay: PlayRecord | null = deck[activeSlideIndex] ?? null;
  const currentPlaybook: PlaybookRecord | null = embedData?.playbook ?? null;

  // Persönliche Ansichtshistorie (`last-viewed-play`) bei interaktiver Anzeige fortschreiben
  useEffect(() => {
    if ((mode !== 'embed' && mode !== 'stage') || !currentPlay?.id) return;
    if (lastTrackedPlayIdRef.current === currentPlay.id) return;
    lastTrackedPlayIdRef.current = currentPlay.id;
    void playbookApi.recordPlayView(apiFetchRef.current, currentPlay.id).catch(() => {});
  }, [mode, currentPlay?.id]);

  const emitLivePatch = useCallback(
    (patch: { slideIndex?: number; mirrored?: boolean; showNotes?: boolean }) => {
      if (!isPresenter || !liveSession?.onStateChange) return;
      const nextIndex = patch.slideIndex ?? activeSlideIndex;
      const nextPlay = deck[nextIndex];
      liveSession.onStateChange({
        ...patch,
        ...(nextPlay ? { playId: nextPlay.id } : {}),
      });
    },
    [isPresenter, liveSession, activeSlideIndex, deck]
  );

  const handleSlideChange = useCallback(
    (nextIndex: number) => {
      if (deck.length === 0 || isSpectator) return;
      const clamped = ((nextIndex % deck.length) + deck.length) % deck.length;
      setLocalSlideIndex(clamped);
      emitLivePatch({ slideIndex: clamped });
    },
    [deck.length, isSpectator, emitLivePatch]
  );

  const handleToggleMirror = useCallback(() => {
    if (isSpectator) return;
    const next = !activeMirrored;
    setLocalMirrored(next);
    emitLivePatch({ mirrored: next });
  }, [isSpectator, activeMirrored, emitLivePatch]);

  const handleToggleNotes = useCallback(() => {
    if (isSpectator) return;
    const next = !activeShowNotes;
    setLocalShowNotes(next);
    emitLivePatch({ showNotes: next });
  }, [isSpectator, activeShowNotes, emitLivePatch]);

  const resolvedPlayId =
    currentPlay?.id ??
    (summary?.entityType === 'play' ? summary.id : entityType === 'play' ? id : null);
  const resolvedPlaybookId =
    currentPlaybook?.id ??
    (summary?.entityType === 'playbook' ? summary.id : entityType === 'playbook' ? id : null);

  const targetOpenUri =
    summary?.resolvedTargetUri ??
    (resolvedPlayId
      ? buildPlaybookEntityUri('play', resolvedPlayId)
      : resolvedPlaybookId
        ? buildPlaybookEntityUri('playbook', resolvedPlaybookId)
        : uri);

  const handleOpenEntity = useCallback(() => {
    if (!accessible) return;
    if (resolvedPlayId && !onOpen && !ctx.navigateToUri) {
      ctx.navigateToView(`editor?playId=${encodeURIComponent(resolvedPlayId)}`);
      return;
    }
    if (resolvedPlaybookId && !resolvedPlayId && !onOpen && !ctx.navigateToUri) {
      ctx.navigateToView(`playbooks?bookId=${encodeURIComponent(resolvedPlaybookId)}`);
      return;
    }
    if (onOpen && targetOpenUri) {
      onOpen(targetOpenUri);
      return;
    }
    if (ctx.navigateToUri && targetOpenUri) {
      ctx.navigateToUri(targetOpenUri);
      return;
    }
    if (resolvedPlayId) {
      ctx.navigateToView(`editor?playId=${encodeURIComponent(resolvedPlayId)}`);
    } else if (resolvedPlaybookId) {
      ctx.navigateToView(`playbooks?bookId=${encodeURIComponent(resolvedPlaybookId)}`);
    }
  }, [accessible, targetOpenUri, onOpen, ctx, resolvedPlayId, resolvedPlaybookId]);

  const renderedDiagram = useMemo(() => {
    if (!currentPlay) return null;
    return activeMirrored ? mirrorDiagram(currentPlay.diagram) : currentPlay.diagram;
  }, [currentPlay, activeMirrored]);

  // ------------------------------------------------------------------
  // Modus 1: 'chip' (Kompakte einzeilige Referenz)
  // ------------------------------------------------------------------
  if (mode === 'chip') {
    const label = summary?.title || (entityType === 'playbook' ? 'Playbook' : 'Play');
    if (!accessible) {
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-md border border-sl-border bg-sl-elevated px-2 py-0.5 text-xs text-sl-muted"
          title={summary?.title ?? 'Geschützter Inhalt'}
        >
          <Lock className="h-3 w-3 shrink-0" />
          <span className="truncate max-w-[180px]">{summary?.title ?? 'Geschützter Inhalt'}</span>
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={handleOpenEntity}
        className="inline-flex items-center gap-1.5 rounded-md border border-sl-border bg-sl-surface px-2.5 py-1 text-xs font-medium text-sl-primary hover:border-sl-accent hover:bg-sl-elevated transition-colors max-w-full"
        title={summary?.subtitle ? `${label} — ${summary.subtitle}` : label}
      >
        {renderEntityIcon(summary?.entityType ?? entityType, summary?.icon, true)}
        <span className="truncate max-w-[200px] text-sl-heading">{label}</span>
        {summary?.badge && (
          <span className="rounded bg-sl-elevated px-1.5 py-0.5 text-[10px] font-medium text-sl-muted shrink-0">
            {summary.badge}
          </span>
        )}
      </button>
    );
  }

  // ------------------------------------------------------------------
  // Zero-Leak-Sperr- / Fehlerzustand für card, embed & stage
  // ------------------------------------------------------------------
  if (!accessible) {
    return (
      <section className="rounded-xl border border-sl-border bg-sl-surface p-4 flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sl-elevated text-sl-muted">
          <Lock className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-sl-heading truncate">
            {summary?.title ?? 'Geschützter Inhalt'}
          </p>
          <p className="text-xs text-sl-muted">
            {summary?.unavailableReason === 'NOT_FOUND'
              ? 'Dieser Inhalt existiert nicht mehr.'
              : 'Für diesen Inhalt liegt keine Leseberechtigung vor.'}
          </p>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-xl border border-sl-danger bg-sl-surface p-4 text-xs text-sl-danger-text">
        {error}
      </section>
    );
  }

  // ------------------------------------------------------------------
  // Leerzustand für dynamische Presets (`latest-play`, `last-viewed-play`)
  // ------------------------------------------------------------------
  if (!loading && embedData?.kind === 'empty') {
    return (
      <section className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderEntityIcon(entityType, summary?.icon, true)}
            <h3 className="text-sm font-semibold text-sl-heading truncate">
              {summary?.title ?? (id === 'last-viewed-play' ? 'Zuletzt angesehenes Play' : 'Neuestes Play')}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => ctx.navigateToView('playbooks')}
            className="rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors shrink-0"
          >
            Playbooks öffnen
          </button>
        </div>
        <p className="text-xs text-sl-muted">
          {summary?.subtitle ?? 'Noch kein passendes Play in diesem Bereich vorhanden.'}
        </p>
      </section>
    );
  }

  // ------------------------------------------------------------------
  // Modus 2: 'card' (Kompakte Vorschaukarte für Anhänge & Startseiten-Pins)
  // ------------------------------------------------------------------
  if (mode === 'card') {
    const fields = summary?.summaryFields ?? [];
    return (
      <article
        role="button"
        tabIndex={0}
        onClick={handleOpenEntity}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenEntity();
          }
        }}
        className="cursor-pointer rounded-xl border border-sl-border bg-sl-surface hover:border-sl-accent overflow-hidden flex flex-col transition-colors focus:outline-none focus:ring-2 focus:ring-sl-accent"
      >
        <header className="flex items-start justify-between gap-2 px-3.5 py-2.5 border-b border-sl-border">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {renderEntityIcon(summary?.entityType ?? entityType, summary?.icon, true)}
              <h3 className="text-sm font-semibold text-sl-heading truncate">
                {summary?.title ?? currentPlay?.name ?? currentPlaybook?.name ?? 'Playbook'}
              </h3>
            </div>
            {summary?.subtitle && (
              <p className="mt-0.5 text-xs text-sl-muted truncate">{summary.subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {summary?.badge && (
              <span className="rounded-md bg-sl-elevated px-2 py-0.5 text-[11px] font-medium text-sl-primary">
                {summary.badge}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenEntity();
              }}
              title="Im Playbook öffnen"
              className="rounded-md border border-sl-border bg-sl-canvas p-1.5 text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {renderedDiagram ? (
          <div className="bg-sl-canvas p-2.5 flex items-center justify-center border-b border-sl-border">
            <FieldSvg
              diagram={renderedDiagram}
              selectedPlayerId={null}
              interactive={false}
              className="w-full max-h-48 rounded-lg border border-sl-border"
            />
          </div>
        ) : loading ? (
          <div className="bg-sl-canvas px-4 py-8 text-center text-xs text-sl-muted border-b border-sl-border">
            Vorschau wird geladen…
          </div>
        ) : null}

        {fields.length > 0 && (
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 px-3.5 py-2.5 text-xs">
            {fields.slice(0, 6).map((f, idx) => (
              <div key={idx} className="min-w-0">
                <dt className="text-[10px] uppercase tracking-wide text-sl-muted truncate">
                  {f.label}
                </dt>
                <dd className="font-medium text-sl-primary truncate">{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </article>
    );
  }

  // ------------------------------------------------------------------
  // Modus 3 & 4: 'embed' (Interaktiver Viewer) & 'stage' (Live-Bühne)
  // ------------------------------------------------------------------
  const isStage = mode === 'stage';
  const surface = currentPlay
    ? resolveSurface(currentPlay.surfaceId ?? currentPlay.diagram.surfaceId, currentPlay.diagram.format)
    : null;
  const activeAssignments = (currentPlay?.assignments ?? []).filter((a) => a.text.trim().length > 0);
  const hasNotes = Boolean(currentPlay?.notes?.trim()) || activeAssignments.length > 0;

  return (
    <section
      className={`rounded-xl border border-sl-border bg-sl-surface flex flex-col overflow-hidden ${
        isStage ? 'h-full min-h-[420px]' : ''
      }`}
    >
      {/* Werkzeugleiste */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-sl-border px-3.5 py-2.5 shrink-0">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {renderEntityIcon(summary?.entityType ?? entityType, summary?.icon, true)}
            <h3 className="text-sm font-bold text-sl-heading truncate">
              {currentPlay?.name ?? summary?.title ?? 'Playbook'}
            </h3>
            {currentPlay?.formationName && (
              <span className="rounded-md bg-sl-elevated px-2 py-0.5 text-[11px] font-medium text-sl-primary">
                {currentPlay.formationName}
              </span>
            )}
            {surface && (
              <span className="rounded-md border border-sl-border px-2 py-0.5 text-[11px] text-sl-muted">
                {ctx.locale === 'en' ? surface.labelEn : surface.labelDe}
              </span>
            )}
            {isStage && liveSession && (
              <span className="inline-flex items-center gap-1 rounded-md bg-sl-elevated px-2 py-0.5 text-[11px] font-semibold text-sl-accent">
                <Radio className="h-3 w-3" />
                {isPresenter ? 'Live-Präsentation' : 'Live-Sync'}
              </span>
            )}
          </div>
          {currentPlaybook && (
            <p className="text-xs text-sl-muted truncate">
              {currentPlaybook.name} · {currentPlaybook.season}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {deck.length > 1 && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-1.5 py-1">
              <button
                type="button"
                disabled={isSpectator}
                onClick={() => handleSlideChange(activeSlideIndex - 1)}
                aria-label="Vorheriges Play"
                className="rounded p-0.5 text-sl-primary hover:bg-sl-elevated disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 text-xs font-semibold text-sl-heading tabular-nums">
                {activeSlideIndex + 1} / {deck.length}
              </span>
              <button
                type="button"
                disabled={isSpectator}
                onClick={() => handleSlideChange(activeSlideIndex + 1)}
                aria-label="Nächstes Play"
                className="rounded p-0.5 text-sl-primary hover:bg-sl-elevated disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {currentPlay && (
            <button
              type="button"
              disabled={isSpectator}
              onClick={handleToggleMirror}
              title="Ansicht spiegeln"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                activeMirrored
                  ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                  : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Spiegeln</span>
            </button>
          )}

          {hasNotes && (
            <button
              type="button"
              disabled={isSpectator}
              onClick={handleToggleNotes}
              title="Notizen & Assignments"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                activeShowNotes
                  ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                  : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Notizen</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenEntity}
            className="inline-flex items-center gap-1 rounded-lg bg-sl-accent px-2.5 py-1 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Öffnen</span>
          </button>
        </div>
      </header>

      {/* Diagramm-Bühne + optionale Notiz-Seitenleiste */}
      <div className={`flex flex-1 min-h-0 ${isStage ? 'flex-col lg:flex-row' : 'flex-col md:flex-row'}`}>
        <div className="flex-1 min-w-0 bg-sl-canvas p-3 sm:p-4 flex items-center justify-center">
          {loading ? (
            <p className="py-12 text-xs text-sl-muted">Diagramm wird geladen…</p>
          ) : renderedDiagram ? (
            <FieldSvg
              diagram={renderedDiagram}
              selectedPlayerId={null}
              interactive={false}
              className={`w-full rounded-xl border border-sl-border ${
                isStage ? 'max-h-[75vh]' : 'max-h-[420px]'
              }`}
            />
          ) : (
            <p className="py-12 text-xs text-sl-muted">
              Dieses Playbook enthält noch keine Boards.
            </p>
          )}
        </div>

        {activeShowNotes && currentPlay && hasNotes && (
          <aside className="w-full md:w-72 border-t md:border-t-0 md:border-l border-sl-border bg-sl-surface p-3.5 space-y-3 overflow-y-auto shrink-0">
            {activeAssignments.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-sl-heading">
                  Assignments
                </h4>
                <div className="space-y-1">
                  {activeAssignments.map((a) => (
                    <div key={a.playerId} className="flex items-start gap-2 text-xs">
                      <span className="rounded bg-sl-elevated px-1.5 py-0.5 font-semibold text-sl-heading shrink-0">
                        {a.position}
                      </span>
                      <span className="text-sl-primary leading-snug">{a.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {currentPlay.notes.trim().length > 0 && (
              <div className="space-y-1">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-sl-heading">
                  Coaching-Notizen
                </h4>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-sl-primary">
                  {currentPlay.notes}
                </p>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Folien-Leiste für Playbooks mit mehreren Boards */}
      {deck.length > 1 && (
        <footer className="flex items-center gap-1.5 overflow-x-auto border-t border-sl-border bg-sl-surface px-3.5 py-2 shrink-0">
          {deck.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              disabled={isSpectator}
              onClick={() => handleSlideChange(idx)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors disabled:cursor-default ${
                idx === activeSlideIndex
                  ? 'bg-sl-accent text-sl-accent-contrast'
                  : 'bg-sl-canvas text-sl-muted hover:bg-sl-elevated hover:text-sl-primary'
              }`}
            >
              {idx + 1}. {p.name}
            </button>
          ))}
        </footer>
      )}
    </section>
  );
}
