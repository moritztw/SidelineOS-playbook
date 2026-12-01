import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  FileUp,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { FORMATS, PLAY_FORMAT_KEYS } from '../domain/formations.ts';
import { tagLabel } from '../domain/tags.ts';
import type {
  BallHash,
  FormationRecord,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookRecord,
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
    opposingFormation?: string;
    ballHash: BallHash;
    tags: string;
    notes: string;
  }) => Promise<void>;
  onMirrorPlay: (playId: string) => Promise<void>;
  onDeletePlay: (playId: string) => Promise<void>;
  onExportPlaybook: (playbookId: string) => Promise<void>;
  onImportPlaybook: (rawJson: string) => Promise<void>;
  onImportPlayFile: (playbookId: string, rawMarkdown: string) => Promise<void>;
  onPrintPlaybook: (playbook: PlaybookRecord, plays: PlayRecord[]) => void;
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
  t,
  onChangeSeason,
  onSelectPlaybook,
  onOpenPlay,
  onCreatePlaybook,
  onDeletePlaybook,
  onCreatePlay,
  onMirrorPlay,
  onDeletePlay,
  onExportPlaybook,
  onImportPlaybook,
  onImportPlayFile,
  onPrintPlaybook,
}: PlaybookManagerProps) {
  const [unitFilter, setUnitFilter] = useState<'ALL' | PlayUnit>('ALL');
  const [search, setSearch] = useState('');
  const [formationFilter, setFormationFilter] = useState('ALL');
  const [tagFilter, setTagFilter] = useState('ALL');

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
  const [playOppFormation, setPlayOppFormation] = useState('');
  const [playHash, setPlayHash] = useState<BallHash>('middle');
  const [playTags, setPlayTags] = useState('');
  const [playNotes, setPlayNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const playMdInputRef = useRef<HTMLInputElement | null>(null);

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
    const oppSide: PlaySide = playSide === 'offense' ? 'defense' : 'offense';
    return formations.filter(
      (f) => f.format === activePlaybook.format && f.side === oppSide
    );
  }, [formations, activePlaybook, playSide]);

  const distinctFormations = useMemo(
    () => [...new Set(plays.map((p) => p.formationName))].sort(),
    [plays]
  );

  const distinctTags = useMemo(
    () => [...new Set(plays.flatMap((p) => p.tags))].sort(),
    [plays]
  );

  const filteredPlays = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plays.filter((p) => {
      if (formationFilter !== 'ALL' && p.formationName !== formationFilter) return false;
      if (tagFilter !== 'ALL' && !p.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.formationName.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q) ||
        p.tags.some((tg) => tg.includes(q) || tagLabel(tg).includes(q))
      );
    });
  }, [plays, search, formationFilter, tagFilter]);

  const openNewPlayForm = () => {
    if (!activePlaybook) return;
    const defaultSide: PlaySide = activePlaybook.unit === 'DEFENSE' ? 'defense' : 'offense';
    const matching = formations.filter(
      (f) => f.format === activePlaybook.format && f.side === defaultSide
    );
    setPlaySide(defaultSide);
    setPlayFormation(matching[0]?.name ?? '');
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Linke Sidebar: Playbook-Liste (256px-Äquivalent auf Desktop) */}
      <aside className="lg:col-span-3 rounded-xl border border-sl-border bg-sl-surface p-4 space-y-4">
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

        {!activePlaybook ? (
          <div className="rounded-xl border border-sl-border bg-sl-surface p-10 text-center space-y-3">
            <BookOpen className="h-8 w-8 text-sl-muted mx-auto" />
            <h3 className="text-base font-semibold text-sl-heading">{t('noPlaybooksTitle')}</h3>
            <p className="text-sm text-sl-muted max-w-md mx-auto">{t('noPlaybooksHint')}</p>
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowNewPbForm(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-2 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
              >
                <Plus className="h-4 w-4" />
                {t('newPlaybook')}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Playbook-Kopfzeile & Aktionen */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-sl-border pb-3">
              <div>
                <h2 className="text-lg font-semibold text-sl-heading">{activePlaybook.name}</h2>
                <p className="text-xs text-sl-muted mt-0.5 tabular-nums">
                  {FORMATS[activePlaybook.format]?.labelDe} · {UNIT_LABELS[activePlaybook.unit]} ·{' '}
                  Saison {activePlaybook.season} · {plays.length} Plays
                  {activePlaybook.description ? ` · ${activePlaybook.description}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void onExportPlaybook(activePlaybook.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('exportJson')}
                </button>

                <button
                  type="button"
                  disabled={filteredPlays.length === 0}
                  onClick={() => onPrintPlaybook(activePlaybook, filteredPlays)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-40 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {t('printPlaybook')}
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

            {/* Such- & Filterleiste */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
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
                className="rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              >
                <option value="ALL">Alle Formationen</option>
                {distinctFormations.map((fn) => (
                  <option key={fn} value={fn}>
                    {fn}
                  </option>
                ))}
              </select>

              {distinctTags.length > 0 && (
                <select
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  aria-label="Nach Tag filtern"
                  className="rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  <option value="ALL">Alle Tags</option>
                  {distinctTags.map((tg) => (
                    <option key={tg} value={tg}>
                      {tagLabel(tg)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Play-Karten-Grid */}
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredPlays.map((play) => (
                  <article
                    key={play.id}
                    onClick={() => onOpenPlay(play)}
                    className="group rounded-xl border border-sl-border bg-sl-surface hover:border-sl-border-strong transition-colors cursor-pointer overflow-hidden flex flex-col"
                  >
                    <div className="p-3.5 pb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-sl-heading truncate group-hover:text-sl-accent transition-colors">
                          {play.name}
                        </h3>
                        <p className="text-xs text-sl-muted truncate mt-0.5">
                          {play.formationName} · {play.side === 'offense' ? 'Offense' : 'Defense'} ·{' '}
                          Hash: {play.ballHash}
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
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
