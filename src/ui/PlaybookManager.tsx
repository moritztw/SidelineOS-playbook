import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Copy,
  Globe,
  Layers,
  Lock,
  Plus,
  Presentation,
  Search,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { FORMATS, getOpposingFormationSide, PLAY_FORMAT_KEYS } from '../domain/formations.ts';
import {
  filterPlays,
  getPlayTypeOptions,
  groupPlays,
  normalizePlayType,
  PLAY_TYPE_NONE_FILTER,
  playTypeLabel,
  type PlayGroupBy,
} from '../domain/playTypes.ts';
import { tagLabel } from '../domain/tags.ts';
import {
  BOOK_TYPES,
  bookTypeLabel,
  defaultSurfaceForBook,
  isNonFootballSurface,
  resolveSurface,
  SOCCER_FORMATION_KEYS,
  SPORT_OPTIONS,
  SURFACE_LIST,
  type SurfaceId,
} from '../domain/sportPacks.ts';
import type {
  BallHash,
  BookType,
  FormationRecord,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookRecord,
  PlaybookScopeType,
  SportId,
} from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';
import {
  TransferMenu,
  type TransferActionId,
  type TransferMenuContext,
} from './TransferMenu.tsx';

interface PlaybookManagerProps {
  playbooks: PlaybookRecord[];
  activePlaybookId: string | null;
  plays: PlayRecord[];
  formations: FormationRecord[];
  seasons: string[];
  selectedSeason: string;
  loading: boolean;
  readOnly: boolean;
  locale?: string;
  t: (key: string) => string;
  onChangeSeason: (season: string) => void;
  onSelectPlaybook: (id: string) => void;
  onOpenPlay: (play: PlayRecord) => void;
  onCreatePlaybook: (data: {
    name: string;
    bookType: BookType;
    sport: SportId;
    defaultSurface: SurfaceId;
    format: PlayFormatKey;
    unit: PlayUnit;
    season: string;
    description: string;
  }) => Promise<void>;
  onDeletePlaybook: (id: string) => Promise<void>;
  onCreatePlay: (data: {
    name: string;
    side: PlaySide;
    formationName: string;
    playType?: string;
    opposingFormation?: string;
    ballHash: BallHash;
    tags: string;
    notes: string;
    surfaceId?: SurfaceId;
  }) => Promise<void>;
  onMirrorPlay: (playId: string) => Promise<void>;
  onDeletePlay: (playId: string) => Promise<void>;
  workspaceType?: PlaybookScopeType;
  workspaceLabel?: string;
  transferContext: TransferMenuContext;
  onTransferAction: (action: TransferActionId, filteredPlays?: PlayRecord[]) => void;
  onPresent?: (targetPlays: PlayRecord[]) => void;
}

const UNIT_LABELS: Record<PlayUnit, string> = {
  OFFENSE: 'Offense',
  DEFENSE: 'Defense',
  SPECIAL_TEAMS: 'Special Teams',
};

export function PlaybookManager({
  playbooks,
  activePlaybookId,
  plays,
  formations,
  seasons,
  selectedSeason,
  loading,
  readOnly,
  locale,
  t,
  onChangeSeason,
  onSelectPlaybook,
  onOpenPlay,
  onCreatePlaybook,
  onDeletePlaybook,
  onCreatePlay,
  onMirrorPlay,
  onDeletePlay,
  workspaceType = 'space',
  workspaceLabel,
  transferContext,
  onTransferAction,
  onPresent,
}: PlaybookManagerProps) {
  const [unitFilter, setUnitFilter] = useState<'ALL' | PlayUnit>('ALL');
  const [search, setSearch] = useState('');
  const [formationFilter, setFormationFilter] = useState('ALL');
  const [playTypeFilter, setPlayTypeFilter] = useState('ALL');
  const [tagFilter, setTagFilter] = useState('ALL');
  const [groupBy, setGroupBy] = useState<PlayGroupBy>('none');

  const [showNewPbForm, setShowNewPbForm] = useState(false);
  const [pbName, setPbName] = useState('');
  const [pbBookType, setPbBookType] = useState<BookType>('playbook');
  const [pbSport, setPbSport] = useState<SportId>('football');
  const [pbDefaultSurface, setPbDefaultSurface] = useState<SurfaceId>('football-11');
  const [pbFormat, setPbFormat] = useState<PlayFormatKey>('11-man tackle');
  const [pbUnit, setPbUnit] = useState<PlayUnit>('OFFENSE');
  const [pbSeason, setPbSeason] = useState(
    selectedSeason === 'ALL' ? seasons[0] ?? String(new Date().getFullYear()) : selectedSeason
  );
  const [pbDesc, setPbDesc] = useState('');

  const [showNewPlayForm, setShowNewPlayForm] = useState(false);
  const [playName, setPlayName] = useState('');
  const [playSide, setPlaySide] = useState<PlaySide>('offense');
  const [playFormation, setPlayFormation] = useState('');
  const [playSurface, setPlaySurface] = useState<SurfaceId>('football-11');
  const [playType, setPlayType] = useState('');
  const [customPlayTypeInput, setCustomPlayTypeInput] = useState(false);
  const [playOppFormation, setPlayOppFormation] = useState('');
  const [playHash, setPlayHash] = useState<BallHash>('middle');
  const [playTags, setPlayTags] = useState('');
  const [playNotes, setPlayNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    setFormationFilter('ALL');
    setPlayTypeFilter('ALL');
    setTagFilter('ALL');
  }, [activePlaybookId]);

  const visiblePlaybooks = useMemo(
    () =>
      unitFilter === 'ALL'
        ? playbooks
        : playbooks.filter((pb) => pb.unit === unitFilter),
    [playbooks, unitFilter]
  );

  const activePlaybook = useMemo(
    () => playbooks.find((pb) => pb.id === activePlaybookId) ?? null,
    [playbooks, activePlaybookId]
  );

  const availableFormationsForNewPlay = useMemo(() => {
    if (!activePlaybook) return [];
    return formations.filter(
      (f) => f.format === activePlaybook.format && f.side === playSide
    );
  }, [formations, activePlaybook, playSide]);

  const opposingFormationsForNewPlay = useMemo(() => {
    if (!activePlaybook) return [];
    const oppSide = getOpposingFormationSide(playSide);
    return formations.filter(
      (f) => f.format === activePlaybook.format && f.side === oppSide
    );
  }, [formations, activePlaybook, playSide]);

  const playTypePresetsForNewPlay = useMemo(
    () => getPlayTypeOptions(playSide, activePlaybook?.unit),
    [playSide, activePlaybook?.unit]
  );

  const distinctFormations = useMemo(
    () => [...new Set(plays.map((p) => p.formationName))].sort(),
    [plays]
  );

  const distinctPlayTypes = useMemo(() => {
    const vals = new Set<string>();
    for (const p of plays) {
      const norm = normalizePlayType(p.playType);
      if (norm) vals.add(norm);
    }
    return [...vals].sort((a, b) =>
      playTypeLabel(a, locale).localeCompare(playTypeLabel(b, locale), locale === 'en' ? 'en' : 'de')
    );
  }, [plays, locale]);

  const hasUncategorizedPlays = useMemo(
    () => plays.some((p) => normalizePlayType(p.playType) === ''),
    [plays]
  );

  const distinctTags = useMemo(
    () => [...new Set(plays.flatMap((p) => p.tags))].sort(),
    [plays]
  );

  const filteredPlays = useMemo(
    () =>
      filterPlays(plays, {
        search,
        formation: formationFilter,
        playType: playTypeFilter,
        tag: tagFilter,
        locale,
      }),
    [plays, search, formationFilter, playTypeFilter, tagFilter, locale]
  );

  const playGroups = useMemo(
    () =>
      groupPlays(filteredPlays, groupBy, {
        uncategorizedLabel: t('playTypeNone'),
        locale,
      }),
    [filteredPlays, groupBy, t, locale]
  );

  const activeBookSurface = useMemo(
    () =>
      activePlaybook
        ? resolveSurface(activePlaybook.defaultSurface, activePlaybook.format)
        : null,
    [activePlaybook]
  );
  const activeBookIsNonFootball = Boolean(
    activePlaybook &&
      (activePlaybook.sport === 'soccer' ||
        activePlaybook.sport === 'universal' ||
        activePlaybook.bookType === 'drillbook' ||
        (activeBookSurface && isNonFootballSurface(activeBookSurface.id)))
  );

  const openNewPlayForm = () => {
    if (!activePlaybook) return;
    const resolvedSurf = resolveSurface(activePlaybook.defaultSurface, activePlaybook.format);
    const defaultSide: PlaySide =
      activePlaybook.unit === 'SPECIAL_TEAMS'
        ? 'special_teams'
        : activePlaybook.unit === 'DEFENSE'
          ? 'defense'
          : 'offense';
    const matching = formations.filter(
      (f) => f.format === activePlaybook.format && f.side === defaultSide
    );
    setPlaySurface(resolvedSurf.id);
    setPlaySide(defaultSide);
    if (resolvedSurf.sport === 'soccer') {
      setPlayFormation(SOCCER_FORMATION_KEYS[0]);
    } else if (resolvedSurf.renderer === 'drill_grid') {
      setPlayFormation('Drill');
    } else {
      setPlayFormation(matching[0]?.name ?? '');
    }
    setPlayType('');
    setCustomPlayTypeInput(false);
    setPlayOppFormation('');
    setPlayHash('middle');
    setPlayName('');
    setPlayTags('');
    setPlayNotes('');
    setShowNewPlayForm(true);
    setStatusError(null);
  };

  const handleSubmitPlaybook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pbName.trim()) return;
    setSubmitting(true);
    setStatusError(null);
    try {
      await onCreatePlaybook({
        name: pbName.trim(),
        bookType: pbBookType,
        sport: pbSport,
        defaultSurface: pbDefaultSurface,
        format: pbFormat,
        unit: pbUnit,
        season: pbSeason.trim() || String(new Date().getFullYear()),
        description: pbDesc.trim(),
      });
      setPbName('');
      setPbDesc('');
      setShowNewPbForm(false);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Fehler beim Erstellen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitPlay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playName.trim() || !activePlaybook) return;
    setSubmitting(true);
    setStatusError(null);
    try {
      const targetSurf = resolveSurface(playSurface, activePlaybook.format);
      const isNonFb = isNonFootballSurface(targetSurf.id);
      await onCreatePlay({
        name: playName.trim(),
        side: isNonFb ? 'offense' : playSide,
        formationName: isNonFb
          ? playFormation.trim() || (targetSurf.sport === 'soccer' ? SOCCER_FORMATION_KEYS[0] : 'Drill')
          : playFormation ||
            availableFormationsForNewPlay[0]?.name ||
            Object.keys(FORMATS[activePlaybook.format][playSide])[0],
        playType: isNonFb ? undefined : normalizePlayType(playType) || undefined,
        opposingFormation: isNonFb ? undefined : playOppFormation || undefined,
        ballHash: isNonFb ? 'middle' : playHash,
        tags: playTags,
        notes: playNotes,
        surfaceId: targetSurf.id,
      });
      setShowNewPlayForm(false);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Fehler beim Anlegen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Linke Sidebar: Playbook-Liste (256px-Äquivalent auf Desktop) */}
      <aside className="lg:col-span-3 rounded-xl border border-sl-border bg-sl-surface p-4 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-sl-heading">{t('tabPlaybooks')}</h2>
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowNewPbForm((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md bg-sl-accent px-2.5 py-1 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Neu
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-sl-muted">
            {workspaceType === 'user' ? (
              <User className="h-3 w-3 text-sl-accent shrink-0" />
            ) : (
              <Users className="h-3 w-3 text-sl-muted shrink-0" />
            )}
            <span className="truncate">
              {workspaceLabel ||
                (workspaceType === 'user' ? t('workspacePersonal') : t('workspaceTeam'))}
            </span>
          </div>
        </div>

        {/* Plugin-eigene Saisonauswahl (SDK v2.0) */}
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="playbook-season-select" className="text-xs text-sl-muted">
            {t('seasonLabel')}:
          </label>
          <select
            id="playbook-season-select"
            value={selectedSeason}
            onChange={(e) => onChangeSeason(e.target.value)}
            className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
          >
            <option value="ALL">{t('allSeasons')}</option>
            {seasons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Unit-Filter */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-sl-canvas p-1 border border-sl-border">
          {(['ALL', 'OFFENSE', 'DEFENSE', 'SPECIAL_TEAMS'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setUnitFilter(u)}
              className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                unitFilter === u
                  ? 'bg-sl-elevated text-sl-heading'
                  : 'text-sl-muted hover:text-sl-primary'
              }`}
            >
              {u === 'ALL' ? 'Alle' : UNIT_LABELS[u]}
            </button>
          ))}
        </div>

        {/* Formular: Neues Buch (Playbook / Drillbook / Taktikbuch) */}
        {showNewPbForm && !readOnly && (
          <form
            onSubmit={handleSubmitPlaybook}
            className="space-y-2.5 border-t border-b border-sl-border py-3"
          >
            <input
              type="text"
              required
              value={pbName}
              onChange={(e) => setPbName(e.target.value)}
              placeholder="Name (z. B. Seniors Offense / WR Drills)"
              className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label={t('bookTypeLabel')}
                value={pbBookType}
                onChange={(e) => {
                  const nextType = e.target.value as BookType;
                  setPbBookType(nextType);
                  if (nextType === 'drillbook') {
                    setPbSport('universal');
                    setPbDefaultSurface('drill-grid');
                  } else {
                    setPbDefaultSurface(defaultSurfaceForBook(pbSport, nextType, pbFormat));
                  }
                }}
                className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              >
                {BOOK_TYPES.map((bt) => (
                  <option key={bt.id} value={bt.id}>
                    {locale === 'en' ? bt.labelEn : bt.labelDe}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('sportLabel')}
                value={pbSport}
                onChange={(e) => {
                  const nextSport = e.target.value as SportId;
                  setPbSport(nextSport);
                  setPbDefaultSurface(defaultSurfaceForBook(nextSport, pbBookType, pbFormat));
                }}
                className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              >
                {SPORT_OPTIONS.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {locale === 'en' ? sp.labelEn : sp.labelDe}
                  </option>
                ))}
              </select>
            </div>

            {pbSport === 'football' ? (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={pbFormat}
                  onChange={(e) => {
                    const nextFmt = e.target.value as PlayFormatKey;
                    setPbFormat(nextFmt);
                    setPbDefaultSurface(defaultSurfaceForBook('football', pbBookType, nextFmt));
                  }}
                  className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  {PLAY_FORMAT_KEYS.map((fk) => (
                    <option key={fk} value={fk}>
                      {FORMATS[fk].labelDe}
                    </option>
                  ))}
                </select>
                <select
                  value={pbUnit}
                  onChange={(e) => setPbUnit(e.target.value as PlayUnit)}
                  className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  <option value="OFFENSE">Offense</option>
                  <option value="DEFENSE">Defense</option>
                  <option value="SPECIAL_TEAMS">Special Teams</option>
                </select>
              </div>
            ) : (
              <select
                aria-label={t('surfaceLabel')}
                value={pbDefaultSurface}
                onChange={(e) => setPbDefaultSurface(e.target.value as SurfaceId)}
                className="w-full rounded-md border border-sl-border bg-sl-canvas px-2 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              >
                {SURFACE_LIST.map((surf) => (
                  <option key={surf.id} value={surf.id}>
                    {locale === 'en' ? surf.labelEn : surf.labelDe}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={pbSeason}
              onChange={(e) => setPbSeason(e.target.value)}
              placeholder="Saison (z. B. 2026)"
              className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
            />
            <input
              type="text"
              value={pbDesc}
              onChange={(e) => setPbDesc(e.target.value)}
              placeholder="Kurzbeschreibung (optional)"
              className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewPbForm(false)}
                className="rounded-md border border-sl-border px-2.5 py-1 text-xs text-sl-muted hover:text-sl-primary"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-sl-accent px-3 py-1 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
              >
                {t('create')}
              </button>
            </div>
          </form>
        )}

        {/* Playbook-Einträge */}
        {visiblePlaybooks.length === 0 ? (
          <p className="text-xs text-sl-muted py-2">{t('noPlaybooksTitle')}</p>
        ) : (
          <nav className="divide-y divide-sl-border">
            {visiblePlaybooks.map((pb) => {
              const isActive = pb.id === activePlaybookId;
              const pbSurf = resolveSurface(pb.defaultSurface, pb.format);
              const pbIsNonFootball =
                pb.sport === 'soccer' ||
                pb.sport === 'universal' ||
                isNonFootballSurface(pbSurf.id);
              const typeBadge =
                pb.bookType && pb.bookType !== 'playbook'
                  ? bookTypeLabel(pb.bookType, locale)
                  : null;
              return (
                <div
                  key={pb.id}
                  onClick={() => onSelectPlaybook(pb.id)}
                  className={`group flex items-start justify-between gap-2 py-2.5 px-2 -mx-2 rounded-lg cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-sl-elevated text-sl-heading'
                      : 'hover:bg-sl-canvas text-sl-primary'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-sm font-medium truncate">{pb.name}</p>
                      {typeBadge && (
                        <span className="rounded border border-sl-border bg-sl-canvas px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-sl-muted shrink-0">
                          {typeBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-sl-muted tabular-nums mt-0.5 truncate">
                      {pbIsNonFootball
                        ? `${locale === 'en' ? pbSurf.labelEn : pbSurf.labelDe} · ${pb.playCount ?? 0} Boards`
                        : `${FORMATS[pb.format]?.labelDe ?? pb.format} · ${UNIT_LABELS[pb.unit]} · ${pb.playCount ?? 0} Plays`}
                    </p>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeletePlaybook(pb.id);
                      }}
                      title="Playbook löschen"
                      className="opacity-0 group-hover:opacity-100 p-1 text-sl-muted hover:text-sl-danger-text transition-opacity shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </nav>
        )}
      </aside>

      {/* Rechte Hauptspalte: Plays des ausgewählten Playbooks */}
      <div className="lg:col-span-9 space-y-4">
        {statusError && (
          <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2.5 text-xs text-sl-danger-text">
            {statusError}
          </div>
        )}
        {!activePlaybook ? (
          <div className="rounded-xl border border-sl-border bg-sl-surface p-10 text-center space-y-3">
            <BookOpen className="h-8 w-8 text-sl-muted mx-auto" />
            <h3 className="text-base font-semibold text-sl-heading">{t('noPlaybooksTitle')}</h3>
            <p className="text-sm text-sl-muted max-w-md mx-auto">{t('noPlaybooksHint')}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <TransferMenu
                context={transferContext}
                t={t}
                onAction={(action) => onTransferAction(action)}
              />
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setShowNewPbForm(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
                >
                  <Plus className="h-4 w-4" />
                  {t('newPlaybook')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Playbook-Kopfzeile & Aktionen */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sl-border pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-sl-heading">{activePlaybook.name}</h2>
                  {workspaceType === 'user' && (
                    <span className="inline-flex items-center gap-1 rounded border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-[10px] font-medium text-sl-muted">
                      {activePlaybook.visibility === 'public_profile' ? (
                        <>
                          <Globe className="h-2.5 w-2.5 text-sl-accent" />
                          {t('profileTabPublicBadge')}
                        </>
                      ) : activePlaybook.visibility === 'shared_users' ? (
                        <>
                          <Users className="h-2.5 w-2.5 text-sl-accent" />
                          {t('profileTabSharedBadge')} ({activePlaybook.sharedWith?.length ?? 0})
                        </>
                      ) : (
                        <>
                          <Lock className="h-2.5 w-2.5" />
                          {t('visibilityPrivate')}
                        </>
                      )}
                    </span>
                  )}
                </div>
                <p className="text-xs text-sl-muted mt-0.5 tabular-nums">
                  {bookTypeLabel(activePlaybook.bookType, locale)} ·{' '}
                  {activeBookIsNonFootball && activeBookSurface
                    ? `${locale === 'en' ? activeBookSurface.labelEn : activeBookSurface.labelDe} · Saison ${activePlaybook.season} · ${plays.length} Boards`
                    : `${FORMATS[activePlaybook.format]?.labelDe} · ${UNIT_LABELS[activePlaybook.unit]} · Saison ${activePlaybook.season} · ${plays.length} Plays`}
                  {activePlaybook.description ? ` · ${activePlaybook.description}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onPresent && (
                  <button
                    type="button"
                    disabled={filteredPlays.length === 0}
                    onClick={() => onPresent(filteredPlays)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    <Presentation className="h-3.5 w-3.5" />
                    {t('presentButton')}
                  </button>
                )}

                <TransferMenu
                  context={transferContext}
                  t={t}
                  onAction={(action) => onTransferAction(action, filteredPlays)}
                />

                {!readOnly && (
                  <button
                    type="button"
                    onClick={openNewPlayForm}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-3.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {activeBookIsNonFootball ? t('newBoard') : t('newPlay')}
                  </button>
                )}
              </div>
            </div>

            {/* Formular: Neues Play / Board */}
            {showNewPlayForm && !readOnly && (
              <form
                onSubmit={handleSubmitPlay}
                className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-sl-heading">
                    {activeBookIsNonFootball ? t('newBoard') : t('newPlay')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowNewPlayForm(false)}
                    className="text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                </div>

                {activeBookIsNonFootball ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs text-sl-muted mb-1">Name</label>
                      <input
                        type="text"
                        required
                        value={playName}
                        onChange={(e) => setPlayName(e.target.value)}
                        placeholder={
                          activeBookSurface?.sport === 'soccer'
                            ? 'z. B. Pressing 4-3-3'
                            : 'z. B. Agility Cone Ladder'
                        }
                        className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-sl-muted mb-1">{t('surfaceLabel')}</label>
                      <select
                        value={playSurface}
                        onChange={(e) => {
                          const nextSurf = e.target.value as SurfaceId;
                          setPlaySurface(nextSurf);
                          if (nextSurf.startsWith('soccer-')) {
                            setPlayFormation(SOCCER_FORMATION_KEYS[0]);
                          } else if (nextSurf === 'drill-grid') {
                            setPlayFormation('Drill');
                          }
                        }}
                        className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                      >
                        {SURFACE_LIST.map((surf) => (
                          <option key={surf.id} value={surf.id}>
                            {locale === 'en' ? surf.labelEn : surf.labelDe}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-sl-muted mb-1">
                        {playSurface.startsWith('soccer-') ? 'Formation' : 'Kategorie'}
                      </label>
                      {playSurface.startsWith('soccer-') ? (
                        <select
                          value={playFormation}
                          onChange={(e) => setPlayFormation(e.target.value)}
                          className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                        >
                          {SOCCER_FORMATION_KEYS.map((key) => (
                            <option key={key} value={key}>
                              {key}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={playFormation}
                          onChange={(e) => setPlayFormation(e.target.value)}
                          placeholder="z. B. Warmup, Footwork"
                          className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-xs text-sl-muted mb-1">{t('tagsLabel')}</label>
                      <input
                        type="text"
                        value={playTags}
                        onChange={(e) => setPlayTags(e.target.value)}
                        placeholder="agility, pressing, warmup"
                        className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-sl-muted mb-1">Play-Name</label>
                    <input
                      type="text"
                      required
                      value={playName}
                      onChange={(e) => setPlayName(e.target.value)}
                      placeholder="z. B. Mesh Rail Right"
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-sl-muted mb-1">Perspektive</label>
                    <select
                      value={playSide}
                      onChange={(e) => {
                        const s = e.target.value as PlaySide;
                        setPlaySide(s);
                        const first = formations.find(
                          (f) => f.format === activePlaybook.format && f.side === s
                        );
                        setPlayFormation(first?.name ?? '');
                        setPlayOppFormation('');
                      }}
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    >
                      <option value="offense">Offense</option>
                      <option value="defense">Defense</option>
                      <option value="special_teams">Special Teams</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-sl-muted mb-1">Formation</label>
                    <select
                      value={playFormation}
                      onChange={(e) => setPlayFormation(e.target.value)}
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    >
                      {availableFormationsForNewPlay.map((f) => (
                        <option key={f.id} value={f.name}>
                          {f.name}
                          {f.isBuiltIn ? '' : ' (Team)'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-sl-muted mb-1">
                      {t('opposingFormation')}
                    </label>
                    <select
                      value={playOppFormation}
                      onChange={(e) => setPlayOppFormation(e.target.value)}
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    >
                      <option value="">{t('none')}</option>
                      {opposingFormationsForNewPlay.map((f) => (
                        <option key={f.id} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-sl-muted mb-1">{t('ballHash')}</label>
                    <select
                      value={playHash}
                      disabled={!FORMATS[activePlaybook.format]?.hash}
                      onChange={(e) => setPlayHash(e.target.value as BallHash)}
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-50"
                    >
                      <option value="middle">{t('hashMiddle')}</option>
                      <option value="left">{t('hashLeft')}</option>
                      <option value="right">{t('hashRight')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-sl-muted mb-1">{t('playTypeLabel')}</label>
                    {customPlayTypeInput ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={playType}
                          maxLength={40}
                          onChange={(e) => setPlayType(e.target.value)}
                          placeholder="z. B. Goal-Line Run"
                          className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCustomPlayTypeInput(false);
                            setPlayType('');
                          }}
                          className="rounded-md border border-sl-border px-2 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
                          title={t('cancel')}
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <select
                        value={playType}
                        onChange={(e) => {
                          if (e.target.value === '__CUSTOM__') {
                            setCustomPlayTypeInput(true);
                            setPlayType('');
                          } else {
                            setPlayType(e.target.value);
                          }
                        }}
                        className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                      >
                        <option value="">{t('playTypeNone')}</option>
                        {playTypePresetsForNewPlay.map((preset) => (
                          <option key={preset.value} value={preset.value}>
                            {locale === 'en' ? preset.labelEn : preset.labelDe}
                          </option>
                        ))}
                        <option value="__CUSTOM__">{t('playTypeCustom')}</option>
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs text-sl-muted mb-1">{t('tagsLabel')}</label>
                    <input
                      type="text"
                      value={playTags}
                      onChange={(e) => setPlayTags(e.target.value)}
                      placeholder="pass, 3rd down, red zone"
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    />
                  </div>
                </div>
                )}

                <div>
                  <label className="block text-xs text-sl-muted mb-1">{t('coachingNotes')}</label>
                  <input
                    type="text"
                    value={playNotes}
                    onChange={(e) => setPlayNotes(e.target.value)}
                    placeholder="Kurze Progression oder Key-Reads…"
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewPlayForm(false)}
                    className="rounded-lg border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
                  >
                    {t('create')}
                  </button>
                </div>
              </form>
            )}

            {/* Such-, Filter- & Gruppierungsleiste (#13) */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-3.5 w-3.5 text-sl-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="w-full rounded-lg border border-sl-border bg-sl-surface pl-8 pr-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                />
              </div>

              <select
                value={formationFilter}
                onChange={(e) => setFormationFilter(e.target.value)}
                aria-label="Nach Formation filtern"
                className="rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              >
                <option value="ALL">{t('allFormations')}</option>
                {distinctFormations.map((fn) => (
                  <option key={fn} value={fn}>
                    {fn}
                  </option>
                ))}
              </select>

              {distinctPlayTypes.length > 0 && (
                <select
                  value={playTypeFilter}
                  onChange={(e) => setPlayTypeFilter(e.target.value)}
                  aria-label="Nach Play-Type filtern"
                  className="rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  <option value="ALL">{t('allPlayTypes')}</option>
                  {distinctPlayTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {playTypeLabel(pt, locale)}
                    </option>
                  ))}
                  {hasUncategorizedPlays && (
                    <option value={PLAY_TYPE_NONE_FILTER}>{t('playTypeNone')}</option>
                  )}
                </select>
              )}

              {distinctTags.length > 0 && (
                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  aria-label="Nach Tag filtern"
                  className="rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  <option value="ALL">{t('allTags')}</option>
                  {distinctTags.map((tg) => (
                    <option key={tg} value={tg}>
                      {tagLabel(tg)}
                    </option>
                  ))}
                </select>
              )}

              {/* Gruppierung: Liste / Formation / Play-Type (#13) */}
              <div
                className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-surface p-0.5"
                role="group"
                aria-label={t('groupByLabel')}
              >
                <Layers className="h-3.5 w-3.5 text-sl-muted ml-1.5 mr-0.5 shrink-0" />
                {(
                  [
                    { key: 'none', label: t('groupByNone') },
                    { key: 'formation', label: t('groupByFormation') },
                    { key: 'playType', label: t('groupByPlayType') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={groupBy === opt.key}
                    onClick={() => setGroupBy(opt.key)}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      groupBy === opt.key
                        ? 'bg-sl-elevated text-sl-heading'
                        : 'text-sl-muted hover:text-sl-primary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Play-Karten-Grid (flach oder gruppiert nach Formation / Play-Type) */}
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-64 rounded-xl border border-sl-border bg-sl-surface animate-pulse"
                  />
                ))}
              </div>
            ) : filteredPlays.length === 0 ? (
              <div className="rounded-xl border border-sl-border bg-sl-surface p-8 text-center space-y-2">
                <h3 className="text-sm font-semibold text-sl-heading">{t('noPlaysTitle')}</h3>
                <p className="text-xs text-sl-muted">{t('noPlaysHint')}</p>
              </div>
            ) : (
              <div className="space-y-5">
                {playGroups.map((group) => (
                  <section key={group.key} className="space-y-2.5">
                    {groupBy !== 'none' && (
                      <div className="flex items-center justify-between border-b border-sl-border pb-1.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-sl-heading">
                          {group.label}
                        </h3>
                        <span className="font-mono text-[11px] tabular-nums text-sl-muted">
                          {group.plays.length} {group.plays.length === 1 ? 'Play' : 'Plays'}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {group.plays.map((play) => {
                        const typeLabelText = playTypeLabel(play.playType, locale);
                        return (
                          <article
                            key={play.id}
                            onClick={() => onOpenPlay(play)}
                            className="group rounded-xl border border-sl-border bg-sl-surface hover:border-sl-border-strong transition-colors cursor-pointer overflow-hidden flex flex-col"
                          >
                            <div className="p-3.5 pb-2 flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 min-w-0">
                                  <h3 className="text-sm font-semibold text-sl-heading truncate group-hover:text-sl-accent transition-colors">
                                    {play.name}
                                  </h3>
                                  {typeLabelText && (
                                    <span className="rounded border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-[10px] font-medium text-sl-primary whitespace-nowrap shrink-0">
                                      {typeLabelText}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-sl-muted truncate mt-0.5">
                                  {(() => {
                                    const pSurf = resolveSurface(
                                      play.diagram.surfaceId ?? play.surfaceId,
                                      play.diagram.format
                                    );
                                    if (isNonFootballSurface(pSurf.id)) {
                                      return (
                                        <>
                                          {locale === 'en' ? pSurf.labelEn : pSurf.labelDe}
                                          {play.formationName ? ` · ${play.formationName}` : ''}
                                          {play.tags.length > 0
                                            ? ` · ${play.tags.map(tagLabel).join(', ')}`
                                            : ''}
                                        </>
                                      );
                                    }
                                    return (
                                      <>
                                        {play.formationName} ·{' '}
                                        {play.side === 'special_teams'
                                          ? 'Special Teams'
                                          : play.side === 'defense'
                                            ? 'Defense'
                                            : 'Offense'}{' '}
                                        · Hash: {play.ballHash}
                                        {play.tags.length > 0
                                          ? ` · ${play.tags.map(tagLabel).join(', ')}`
                                          : ''}
                                      </>
                                    );
                                  })()}
                                </p>
                              </div>

                              {!readOnly && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void onMirrorPlay(play.id);
                                    }}
                                    title={t('mirrorCopy')}
                                    className="p-1.5 rounded text-sl-muted hover:text-sl-primary hover:bg-sl-elevated transition-colors"
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void onDeletePlay(play.id);
                                    }}
                                    title={t('deletePlay')}
                                    className="p-1.5 rounded text-sl-muted hover:text-sl-danger-text hover:bg-sl-elevated transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="px-3 pb-3">
                              <div className="rounded-lg border border-sl-border overflow-hidden">
                                <FieldSvg diagram={play.diagram} compact />
                              </div>
                            </div>

                            {play.notes && (
                              <p className="px-3.5 pb-3 text-xs text-sl-muted line-clamp-2">
                                {play.notes}
                              </p>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
