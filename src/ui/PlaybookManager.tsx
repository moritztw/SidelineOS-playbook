import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  FileUp,
  FolderSync,
  GitBranch,
  Globe,
  Layers,
  Lock,
  Plus,
  Printer,
  Search,
  Share2,
  Trash2,
  Upload,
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
import type {
  BallHash,
  FormationRecord,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookRecord,
  PlaybookScopeType,
  PlaybookVisibility,
  WorkspaceTarget,
} from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';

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
  }) => Promise<void>;
  onMirrorPlay: (playId: string) => Promise<void>;
  onDeletePlay: (playId: string) => Promise<void>;
  onImportPlaybook: (rawJson: string) => Promise<void>;
  onImportPlayFile: (playbookId: string, rawMarkdown: string) => Promise<void>;
  onOpenExport: (playbook: PlaybookRecord, plays: PlayRecord[]) => void;
  workspaceType?: PlaybookScopeType;
  workspaceLabel?: string;
  workspaces?: WorkspaceTarget[];
  onClonePlaybook?: (
    playbookId: string,
    payload: {
      targetScopeType: PlaybookScopeType;
      targetScopeId: string;
      name?: string;
      season?: string;
    }
  ) => Promise<{ clonedPlays: number; clonedFormations: number; targetLabel: string }>;
  onUpdatePlaybookVisibility?: (
    playbookId: string,
    payload: { visibility: PlaybookVisibility; sharedWith: string[] }
  ) => Promise<void>;
  onOpenGitHub?: (initialTab: 'public' | 'sync') => void;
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
  onImportPlaybook,
  onImportPlayFile,
  onOpenExport,
  workspaceType = 'space',
  workspaceLabel,
  workspaces = [],
  onClonePlaybook,
  onUpdatePlaybookVisibility,
  onOpenGitHub,
}: PlaybookManagerProps) {
  const [unitFilter, setUnitFilter] = useState<'ALL' | PlayUnit>('ALL');
  const [search, setSearch] = useState('');
  const [formationFilter, setFormationFilter] = useState('ALL');
  const [playTypeFilter, setPlayTypeFilter] = useState('ALL');
  const [tagFilter, setTagFilter] = useState('ALL');
  const [groupBy, setGroupBy] = useState<PlayGroupBy>('none');

  const [showNewPbForm, setShowNewPbForm] = useState(false);
  const [pbName, setPbName] = useState('');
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
  const [playType, setPlayType] = useState('');
  const [customPlayTypeInput, setCustomPlayTypeInput] = useState(false);
  const [playOppFormation, setPlayOppFormation] = useState('');
  const [playHash, setPlayHash] = useState<BallHash>('middle');
  const [playTags, setPlayTags] = useState('');
  const [playNotes, setPlayNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<string | null>(null);
  const [showCloneForm, setShowCloneForm] = useState(false);
  const [cloneTargetKey, setCloneTargetKey] = useState('');
  const [cloneName, setCloneName] = useState('');
  const [cloneSeason, setCloneSeason] = useState('');
  const [showShareForm, setShowShareForm] = useState(false);
  const [shareVisibility, setShareVisibility] = useState<PlaybookVisibility>('private');
  const [shareUsersInput, setShareUsersInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const playMdInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFormationFilter('ALL');
    setPlayTypeFilter('ALL');
    setTagFilter('ALL');
    setShowCloneForm(false);
    setShowShareForm(false);
    setStatusInfo(null);
  }, [activePlaybookId]);

  const writableWorkspaces = useMemo(
    () => workspaces.filter((w) => w.canWrite),
    [workspaces]
  );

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

  const openNewPlayForm = () => {
    if (!activePlaybook) return;
    const defaultSide: PlaySide =
      activePlaybook.unit === 'SPECIAL_TEAMS'
        ? 'special_teams'
        : activePlaybook.unit === 'DEFENSE'
          ? 'defense'
          : 'offense';
    const matching = formations.filter(
      (f) => f.format === activePlaybook.format && f.side === defaultSide
    );
    setPlaySide(defaultSide);
    setPlayFormation(matching[0]?.name ?? '');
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
      await onCreatePlay({
        name: playName.trim(),
        side: playSide,
        formationName:
          playFormation ||
          availableFormationsForNewPlay[0]?.name ||
          Object.keys(FORMATS[activePlaybook.format][playSide])[0],
        playType: normalizePlayType(playType) || undefined,
        opposingFormation: playOppFormation || undefined,
        ballHash: playHash,
        tags: playTags,
        notes: playNotes,
      });
      setShowNewPlayForm(false);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Fehler beim Anlegen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusError(null);
    try {
      const text = await file.text();
      await onImportPlaybook(text);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Import fehlgeschlagen.');
    }
  };

  const handlePlayMdImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activePlaybook) return;
    setStatusError(null);
    try {
      const text = await file.text();
      await onImportPlayFile(activePlaybook.id, text);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : '.play.md-Import fehlgeschlagen.');
    }
  };

  const openCloneForm = () => {
    if (!activePlaybook || writableWorkspaces.length === 0) return;
    const preferred =
      writableWorkspaces.find((w) => !w.isCurrent) ?? writableWorkspaces[0];
    setCloneTargetKey(`${preferred.scopeType}:${preferred.scopeId}`);
    setCloneName(
      preferred.isCurrent ? `${activePlaybook.name} (Kopie)` : activePlaybook.name
    );
    setCloneSeason(activePlaybook.season);
    setShowShareForm(false);
    setShowCloneForm((v) => !v);
    setStatusError(null);
    setStatusInfo(null);
  };

  const handleSubmitClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlaybook || !onClonePlaybook || !cloneTargetKey) return;
    const sepIdx = cloneTargetKey.indexOf(':');
    if (sepIdx <= 0) return;
    const targetScopeType = cloneTargetKey.slice(0, sepIdx) as PlaybookScopeType;
    const targetScopeId = cloneTargetKey.slice(sepIdx + 1);
    setSubmitting(true);
    setStatusError(null);
    setStatusInfo(null);
    try {
      const res = await onClonePlaybook(activePlaybook.id, {
        targetScopeType,
        targetScopeId,
        name: cloneName.trim() || undefined,
        season: cloneSeason.trim() || undefined,
      });
      setShowCloneForm(false);
      setStatusInfo(
        `${t('cloneSuccess')}: „${res.targetLabel}“ (${res.clonedPlays} Plays${
          res.clonedFormations > 0 ? `, ${res.clonedFormations} Formationen` : ''
        }).`
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Klonen fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const openShareForm = () => {
    if (!activePlaybook) return;
    setShareVisibility(activePlaybook.visibility ?? 'private');
    setShareUsersInput((activePlaybook.sharedWith ?? []).join(', '));
    setShowCloneForm(false);
    setShowShareForm((v) => !v);
    setStatusError(null);
    setStatusInfo(null);
  };

  const handleSubmitShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlaybook || !onUpdatePlaybookVisibility) return;
    setSubmitting(true);
    setStatusError(null);
    setStatusInfo(null);
    try {
      const sharedWith =
        shareVisibility === 'shared_users'
          ? shareUsersInput
              .split(/[,\n;]+/)
              .map((s) => s.trim().replace(/^@+/, ''))
              .filter(Boolean)
          : [];
      await onUpdatePlaybookVisibility(activePlaybook.id, {
        visibility: shareVisibility,
        sharedWith,
      });
      setShowShareForm(false);
      setStatusInfo(
        shareVisibility === 'public_profile'
          ? t('visibilityPublicProfile')
          : shareVisibility === 'shared_users'
            ? `${t('visibilitySharedUsers')} (${sharedWith.length})`
            : t('visibilityPrivate')
      );
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Freigabe konnte nicht gespeichert werden.');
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
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={t('importJson')}
                className="rounded-md border border-sl-border bg-sl-canvas p-1.5 text-sl-muted hover:text-sl-primary transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowNewPbForm((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md bg-sl-accent px-2.5 py-1 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Neu
              </button>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileImport}
            className="hidden"
          />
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

        {/* Formular: Neues Playbook */}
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
              placeholder="Playbook-Name (z. B. Seniors Offense)"
              className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={pbFormat}
                onChange={(e) => setPbFormat(e.target.value as PlayFormatKey)}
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
                    <p className="text-sm font-medium truncate">{pb.name}</p>
                    <p className="text-xs text-sl-muted tabular-nums mt-0.5 truncate">
                      {FORMATS[pb.format]?.labelDe ?? pb.format} · {UNIT_LABELS[pb.unit]} ·{' '}
                      {pb.playCount ?? 0} Plays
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
        {statusInfo && (
          <div className="rounded-lg border border-sl-border bg-sl-elevated px-4 py-2.5 text-xs text-sl-success-text">
            {statusInfo}
          </div>
        )}

        {!activePlaybook ? (
          <div className="rounded-xl border border-sl-border bg-sl-surface p-10 text-center space-y-3">
            <BookOpen className="h-8 w-8 text-sl-muted mx-auto" />
            <h3 className="text-base font-semibold text-sl-heading">{t('noPlaybooksTitle')}</h3>
            <p className="text-sm text-sl-muted max-w-md mx-auto">{t('noPlaybooksHint')}</p>
            {!readOnly && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewPbForm(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-2 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
                >
                  <Plus className="h-4 w-4" />
                  {t('newPlaybook')}
                </button>
                {onOpenGitHub && (
                  <button
                    type="button"
                    onClick={() => onOpenGitHub('public')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-canvas px-4 py-2 text-xs font-medium text-sl-primary hover:bg-sl-elevated"
                  >
                    <GitBranch className="h-4 w-4" />
                    {t('githubButton')}
                  </button>
                )}
              </div>
            )}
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
                  {FORMATS[activePlaybook.format]?.labelDe} · {UNIT_LABELS[activePlaybook.unit]} ·{' '}
                  Saison {activePlaybook.season} · {plays.length} Plays
                  {activePlaybook.description ? ` · ${activePlaybook.description}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onClonePlaybook && writableWorkspaces.length > 0 && (
                  <button
                    type="button"
                    onClick={openCloneForm}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      showCloneForm
                        ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                        : 'border-sl-border bg-sl-surface text-sl-primary hover:bg-sl-elevated'
                    }`}
                  >
                    <FolderSync className="h-3.5 w-3.5" />
                    {t('cloneToWorkspace')}
                  </button>
                )}

                {workspaceType === 'user' && !readOnly && onUpdatePlaybookVisibility && (
                  <button
                    type="button"
                    onClick={openShareForm}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      showShareForm
                        ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                        : 'border-sl-border bg-sl-surface text-sl-primary hover:bg-sl-elevated'
                    }`}
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    {t('visibilityLabel')}
                  </button>
                )}

                {onOpenGitHub && (
                  <button
                    type="button"
                    onClick={() => onOpenGitHub('public')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    {t('githubButton')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenExport(activePlaybook, filteredPlays)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {t('printAndExport')}
                </button>

                {!readOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => playMdInputRef.current?.click()}
                      title="Einzelnes Play aus .play.md-Datei importieren"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      {t('importPlayMd')}
                    </button>
                    <input
                      ref={playMdInputRef}
                      type="file"
                      accept=".md,.play.md,text/markdown,text/plain"
                      onChange={handlePlayMdImport}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={openNewPlayForm}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-3.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t('newPlay')}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Inline-Panel: Playbook in anderen Workspace klonen (#17) */}
            {showCloneForm && onClonePlaybook && writableWorkspaces.length > 0 && (
              <form
                onSubmit={handleSubmitClone}
                className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-sl-heading">{t('cloneTitle')}</h3>
                  <button
                    type="button"
                    onClick={() => setShowCloneForm(false)}
                    className="text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-sl-muted mb-1">
                      {t('cloneTargetLabel')}
                    </label>
                    <select
                      value={cloneTargetKey}
                      onChange={(e) => setCloneTargetKey(e.target.value)}
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    >
                      {writableWorkspaces.map((w) => (
                        <option
                          key={`${w.scopeType}:${w.scopeId}`}
                          value={`${w.scopeType}:${w.scopeId}`}
                        >
                          {w.label}
                          {w.isCurrent ? ' (aktuell)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-sl-muted mb-1">
                      {t('cloneNewNameLabel')}
                    </label>
                    <input
                      type="text"
                      value={cloneName}
                      maxLength={100}
                      onChange={(e) => setCloneName(e.target.value)}
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-sl-muted mb-1">
                      {t('cloneSeasonLabel')}
                    </label>
                    <input
                      type="text"
                      value={cloneSeason}
                      maxLength={20}
                      onChange={(e) => setCloneSeason(e.target.value)}
                      className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCloneForm(false)}
                    className="rounded-lg border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
                  >
                    {t('cloneAction')}
                  </button>
                </div>
              </form>
            )}

            {/* Inline-Panel: Profil-Freigabe & Privates Teilen (nur User-Workspace, #17) */}
            {showShareForm && workspaceType === 'user' && !readOnly && onUpdatePlaybookVisibility && (
              <form
                onSubmit={handleSubmitShare}
                className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-sl-heading">{t('visibilityLabel')}</h3>
                  <button
                    type="button"
                    onClick={() => setShowShareForm(false)}
                    className="text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { value: 'private', label: t('visibilityPrivate') },
                      { value: 'public_profile', label: t('visibilityPublicProfile') },
                      { value: 'shared_users', label: t('visibilitySharedUsers') },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setShareVisibility(opt.value)}
                      className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        shareVisibility === opt.value
                          ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                          : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {shareVisibility === 'shared_users' && (
                  <input
                    type="text"
                    value={shareUsersInput}
                    onChange={(e) => setShareUsersInput(e.target.value)}
                    placeholder={t('sharedWithPlaceholder')}
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowShareForm(false)}
                    className="rounded-lg border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
                  >
                    {t('saveVisibility')}
                  </button>
                </div>
              </form>
            )}

            {/* Formular: Neues Play */}
            {showNewPlayForm && !readOnly && (
              <form
                onSubmit={handleSubmitPlay}
                className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-sl-heading">{t('newPlay')}</h3>
                  <button
                    type="button"
                    onClick={() => setShowNewPlayForm(false)}
                    className="text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                </div>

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
