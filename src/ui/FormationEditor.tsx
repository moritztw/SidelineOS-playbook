import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  FlipHorizontal2,
  Maximize2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  buildInitialDiagram,
  clampFieldSpanYards,
  DEFAULT_FIELD_SPAN_YARDS,
  finalizePlayerLabel,
  FORMATS,
  getDefaultFieldSpanForFormation,
  getFieldSpanPresets,
  getTotalFieldLengthYards,
  MAX_FORMATION_PLAYER_LABEL_LENGTH,
  normalizePlayerLabelInput,
  PLAY_FORMAT_KEYS,
} from '../domain/formations.ts';
import { swapSides } from '../domain/mirror.ts';
import type {
  FormationRecord,
  PlayFormatKey,
  PlaySide,
  PlayerTuple,
} from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';

export interface FormationDraftPayload {
  name: string;
  format: PlayFormatKey;
  side: PlaySide;
  players: PlayerTuple[];
}

interface FormationEditorProps {
  mode: 'create' | 'edit' | 'duplicate';
  initialFormation?: FormationRecord | null;
  defaultFormat: PlayFormatKey;
  defaultSide: PlaySide;
  allFormations: FormationRecord[];
  t: (key: string) => string;
  onCancel: () => void;
  onSave: (payload: FormationDraftPayload, editingId?: string) => Promise<void>;
}

const MAX_FORMATION_DEPTH = 55;

const QUICK_LABELS: Record<PlaySide, string[]> = {
  offense: ['QB', 'RB', 'FB', 'WR', 'X', 'Y', 'Z', 'H', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'],
  defense: ['E', 'T', 'NT', 'DE', 'DT', 'W', 'M', 'S', 'LB', 'C', 'CB', 'NB', 'FS', 'SS'],
  special_teams: ['K', 'P', 'LS', 'H', 'KR', 'PR', 'G', 'PP', 'W', 'L1', 'R1', 'FB'],
};

function clampRound(val: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, val));
  return Math.round(clamped * 2) / 2 + 0;
}

function defaultPlayersFor(format: PlayFormatKey, side: PlaySide): PlayerTuple[] {
  const map = FORMATS[format]?.[side];
  const first = map ? Object.values(map)[0] : undefined;
  if (first && first.length > 0) {
    return first.map((p) => [...p] as PlayerTuple);
  }
  return [['C', 0, 1]];
}

function parsePlayerIndex(playerId: string | null): number {
  if (!playerId) return -1;
  const parts = playerId.split('-');
  const num = Number.parseInt(parts[parts.length - 1] ?? '', 10);
  return Number.isFinite(num) && num >= 1 ? num - 1 : -1;
}

/**
 * Visueller Editor zum Anlegen, Kopieren und Bearbeiten eigener Team-Formationen (#22).
 * Nutzt direkt `FieldSvg` als interaktive Zeichenfläche sowie präzise X-/Tiefen-Eingaben.
 */
export function FormationEditor({
  mode,
  initialFormation,
  defaultFormat,
  defaultSide,
  allFormations,
  t,
  onCancel,
  onSave,
}: FormationEditorProps) {
  const startFormat = initialFormation?.format ?? defaultFormat;
  const startSide = initialFormation?.side ?? defaultSide;
  const startName =
    mode === 'edit'
      ? initialFormation?.name ?? ''
      : mode === 'duplicate' && initialFormation
        ? `${initialFormation.name} (Kopie)`
        : '';
  const startPlayers: PlayerTuple[] =
    initialFormation && initialFormation.players.length > 0
      ? initialFormation.players.map((p) => [...p] as PlayerTuple)
      : defaultPlayersFor(startFormat, startSide);

  const maxInitialDepth = startPlayers.reduce((acc, p) => Math.max(acc, p[2]), 0);
  const initialSpan =
    getDefaultFieldSpanForFormation(startSide, initialFormation?.name ?? '') ??
    (maxInitialDepth > 14 ? 65 : DEFAULT_FIELD_SPAN_YARDS);

  const [name, setName] = useState(startName);
  const [format, setFormat] = useState<PlayFormatKey>(startFormat);
  const [side, setSide] = useState<PlaySide>(startSide);
  const [players, setPlayers] = useState<PlayerTuple[]>(startPlayers);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [fieldSpanYards, setFieldSpanYards] = useState<number>(initialSpan);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastValidLabelsRef = useRef<Record<number, string>>({});
  const inlineLabelRefs = useRef<Array<HTMLInputElement | null>>([]);

  const formatDef = FORMATS[format] ?? FORMATS['11-man tackle'];
  const maxHalfX = Math.round((formatDef.width / 2 - 0.8) * 2) / 2;

  const templateCandidates = useMemo(
    () => allFormations.filter((f) => f.format === format && f.side === side),
    [allFormations, format, side]
  );

  const previewDiagram = useMemo(() => {
    const built = buildInitialDiagram({
      format,
      primarySide: side,
      primaryPlayers: players,
      ballHash: 'middle',
      fieldSpanYards: fieldSpanYards === DEFAULT_FIELD_SPAN_YARDS ? undefined : fieldSpanYards,
    }).diagram;
    return built;
  }, [format, side, players, fieldSpanYards]);

  const selectedPlayerId =
    selectedIdx >= 0 && selectedIdx < previewDiagram.players.length
      ? previewDiagram.players[selectedIdx].id
      : null;

  const selectedTuple =
    selectedIdx >= 0 && selectedIdx < players.length ? players[selectedIdx] : null;

  const updatePlayer = (index: number, next: PlayerTuple) => {
    setPlayers((prev) => prev.map((item, i) => (i === index ? next : item)));
  };

  const handleFocusPlayerLabel = (index: number) => {
    setSelectedIdx(index);
    const current = players[index]?.[0];
    if (current && current.trim()) {
      lastValidLabelsRef.current[index] = current;
    }
  };

  const handleChangePlayerLabel = (index: number, raw: string) => {
    const current = players[index];
    if (!current) return;
    const cleaned = normalizePlayerLabelInput(raw);
    if (cleaned) {
      lastValidLabelsRef.current[index] = cleaned;
    }
    updatePlayer(index, [cleaned, current[1], current[2]]);
  };

  const handleBlurPlayerLabel = (index: number) => {
    const current = players[index];
    if (!current) return;
    const finalized = finalizePlayerLabel(current[0], lastValidLabelsRef.current[index] || 'P');
    lastValidLabelsRef.current[index] = finalized;
    if (finalized !== current[0]) {
      updatePlayer(index, [finalized, current[1], current[2]]);
    }
  };

  const handleMoveOnField = (playerId: string, x: number, y: number) => {
    const idx = parsePlayerIndex(playerId);
    if (idx < 0 || idx >= players.length) return;
    const rawDepth = side === 'defense' ? -y : y;
    const nextX = clampRound(x, -maxHalfX, maxHalfX);
    const nextDepth = clampRound(rawDepth, 0, MAX_FORMATION_DEPTH);
    updatePlayer(idx, [players[idx][0], nextX, nextDepth]);
  };

  const handleChangeFormatOrSide = (nextFormat: PlayFormatKey, nextSide: PlaySide) => {
    const nextDef = FORMATS[nextFormat] ?? FORMATS['11-man tackle'];
    const nextHalf = Math.round((nextDef.width / 2 - 0.8) * 2) / 2;
    setFormat(nextFormat);
    setSide(nextSide);
    // Bei neuer Formation direkt das passende Standard-Layout laden; beim Editieren Spieler erhalten & clampen
    if (mode === 'create') {
      const defaults = defaultPlayersFor(nextFormat, nextSide);
      lastValidLabelsRef.current = {};
      setPlayers(defaults);
      setSelectedIdx(0);
    } else {
      setPlayers((prev) =>
        prev.map(([lbl, x, d]): PlayerTuple => [lbl, clampRound(x, -nextHalf, nextHalf), d])
      );
    }
    if (nextSide === 'special_teams' && fieldSpanYards < 45) {
      setFieldSpanYards(65);
    }
  };

  const handleLoadTemplate = (templateId: string) => {
    if (!templateId) return;
    const found = allFormations.find((f) => f.id === templateId);
    if (!found) return;
    lastValidLabelsRef.current = {};
    setPlayers(found.players.map((p) => [...p] as PlayerTuple));
    setSelectedIdx(0);
    const recSpan = getDefaultFieldSpanForFormation(found.side, found.name);
    if (recSpan) setFieldSpanYards(recSpan);
  };

  const handleMirrorFormation = () => {
    lastValidLabelsRef.current = {};
    setPlayers((prev) =>
      prev.map(([lbl, x, depth]): PlayerTuple => [swapSides(lbl), -x + 0, depth])
    );
    setName((prev) => (prev ? swapSides(prev) : prev));
  };

  const handleAddPlayer = () => {
    if (players.length >= 22) return;
    const defaultLabel =
      side === 'defense' ? 'DB' : side === 'special_teams' ? 'ST' : 'WR';
    const spreadX = clampRound(((players.length % 5) - 2) * 3, -maxHalfX, maxHalfX);
    const nextDepth = side === 'defense' ? 4 : 3;
    setPlayers((prev) => [...prev, [defaultLabel, spreadX, nextDepth]]);
    setSelectedIdx(players.length);
  };

  const handleRemovePlayer = (idx: number) => {
    if (players.length <= 1) return;
    lastValidLabelsRef.current = {};
    setPlayers((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx((prev) => Math.max(0, Math.min(prev, players.length - 2)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg('Bitte einen Formations-Namen eingeben.');
      return;
    }
    if (players.length === 0) {
      setErrorMsg('Mindestens ein Spieler ist erforderlich.');
      return;
    }
    const finalizedPlayers: PlayerTuple[] = players.map(([lbl, x, depth], idx) => [
      finalizePlayerLabel(lbl, lastValidLabelsRef.current[idx] || 'P'),
      x,
      depth,
    ]);
    setPlayers(finalizedPlayers);
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(
        {
          name: trimmed,
          format,
          side,
          players: finalizedPlayers,
        },
        mode === 'edit' ? initialFormation?.id : undefined
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Formation konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  };

  const titleText =
    mode === 'edit'
      ? t('editFormationTitle')
      : mode === 'duplicate'
        ? t('duplicateFormationTitle')
        : t('newFormationTitle');

  const countMatchesFormat = players.length === formatDef.players;

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {/* Kopfzeile */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-sl-border pb-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('tabFormations')}
          </button>

          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-sl-muted leading-none">{titleText}</p>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Trips Bunch Right"
              aria-label="Formations-Name"
              className="mt-0.5 bg-transparent text-base font-semibold text-sl-heading border-b border-sl-border focus:border-sl-accent focus:outline-none px-1 -mx-1 w-full max-w-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleMirrorFormation}
            title="Formation horizontal links/rechts spiegeln"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            {t('mirrorPlay')}
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-muted hover:text-sl-primary transition-colors whitespace-nowrap"
          >
            {t('cancel')}
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? t('saving') : t('savePlay')}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2 text-xs text-sl-danger-text">
          {errorMsg}
        </div>
      )}

      {/* 2-Spalten-Layout wie im Play-Editor */}
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_250px] lg:grid-cols-[minmax(0,1fr)_280px] gap-3 items-start">
        {/* Linke Spalte: Toolbar + Interaktives Spielfeld */}
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sl-border bg-sl-surface px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Football-Format"
                value={format}
                onChange={(e) => handleChangeFormatOrSide(e.target.value as PlayFormatKey, side)}
                className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              >
                {PLAY_FORMAT_KEYS.map((fk) => (
                  <option key={fk} value={fk}>
                    {FORMATS[fk].labelDe}
                  </option>
                ))}
              </select>

              <select
                aria-label="Perspektive"
                value={side}
                onChange={(e) => handleChangeFormatOrSide(format, e.target.value as PlaySide)}
                className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              >
                <option value="offense">{t('offense')}</option>
                <option value="defense">{t('defense')}</option>
                <option value="special_teams">{t('specialTeams')}</option>
              </select>

              {templateCandidates.length > 0 && (
                <select
                  aria-label={t('loadTemplateLabel')}
                  value=""
                  onChange={(e) => handleLoadTemplate(e.target.value)}
                  className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-muted focus:border-sl-accent focus:outline-none"
                >
                  <option value="">{t('loadTemplateLabel')}…</option>
                  {templateCandidates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                      {tpl.isBuiltIn ? '' : ' (Team)'}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1" title={t('fieldSpanLabel')}>
                <Maximize2 className="h-3.5 w-3.5 text-sl-muted shrink-0" aria-hidden="true" />
                <select
                  aria-label={t('fieldSpanLabel')}
                  value={fieldSpanYards}
                  onChange={(e) =>
                    setFieldSpanYards(
                      clampFieldSpanYards(Number.parseInt(e.target.value, 10), format) ??
                        DEFAULT_FIELD_SPAN_YARDS
                    )
                  }
                  className="rounded-md border border-sl-border bg-sl-canvas px-1.5 py-0.5 font-mono text-xs tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  {getFieldSpanPresets(format).map((yd) => (
                    <option key={yd} value={yd}>
                      {yd === getTotalFieldLengthYards(format)
                        ? `${yd} yd (${t('fullFieldOption')})`
                        : `${yd} yd`}
                    </option>
                  ))}
                </select>
              </div>

              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] tabular-nums whitespace-nowrap ${
                  countMatchesFormat
                    ? 'border-sl-border bg-sl-canvas text-sl-primary'
                    : 'border-sl-warning-border bg-sl-canvas text-sl-warning-text'
                }`}
              >
                {players.length} / {formatDef.players} {t('playersUnitCount')}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-sl-border bg-sl-surface p-2.5 overflow-hidden">
            <FieldSvg
              diagram={previewDiagram}
              interactive
              selectedPlayerId={selectedPlayerId}
              className={
                fieldSpanYards > 34
                  ? 'lg:max-h-[calc(100vh-14rem)] mx-auto'
                  : 'lg:max-h-[calc(100vh-18rem)] mx-auto'
              }
              onSelectPlayer={(id) => {
                const idx = parsePlayerIndex(id);
                if (idx >= 0) setSelectedIdx(idx);
              }}
              onMovePlayer={handleMoveOnField}
            />
          </div>

          <p className="text-xs text-sl-muted px-1">
            Spieler direkt auf dem Spielfeld per Drag &amp; Drop verschieben oder rechts exakt per Yard-Koordinaten anpassen.
          </p>
        </div>

        {/* Rechte Spalte: Ausgewählter Spieler + Spielerliste */}
        <aside className="rounded-xl border border-sl-border bg-sl-surface p-3 space-y-3 md:sticky md:top-4 md:max-h-[calc(100vh-5.5rem)] flex flex-col overflow-hidden">
          {selectedTuple && (
            <div className="space-y-2.5 pb-3 border-b border-sl-border shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-sl-heading">
                  {t('selectedPlayerLabel')} #{selectedIdx + 1}
                </span>
                {players.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemovePlayer(selectedIdx)}
                    title="Spieler entfernen"
                    className="inline-flex items-center gap-1 rounded-md border border-sl-border px-2 py-0.5 text-[11px] text-sl-muted hover:text-sl-danger-text transition-colors"
                  >
                    <Trash2 className="h-3 w-3" />
                    Entfernen
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <label className="space-y-0.5">
                  <span className="block text-[10px] text-sl-muted">Position</span>
                  <input
                    type="text"
                    maxLength={MAX_FORMATION_PLAYER_LABEL_LENGTH}
                    value={selectedTuple[0]}
                    placeholder="—"
                    aria-label="Position ausgewählter Spieler"
                    onFocus={() => handleFocusPlayerLabel(selectedIdx)}
                    onChange={(e) => handleChangePlayerLabel(selectedIdx, e.target.value)}
                    onBlur={() => handleBlurPlayerLabel(selectedIdx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-center font-mono text-xs font-semibold uppercase text-sl-heading placeholder:text-sl-subtle focus:border-sl-accent focus:outline-none"
                  />
                </label>

                <label className="space-y-0.5">
                  <span className="block text-[10px] text-sl-muted">X (yd)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={-maxHalfX}
                    max={maxHalfX}
                    value={selectedTuple[1]}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value);
                      if (!Number.isFinite(val)) return;
                      updatePlayer(selectedIdx, [
                        selectedTuple[0],
                        clampRound(val, -maxHalfX, maxHalfX),
                        selectedTuple[2],
                      ]);
                    }}
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-1.5 py-1 text-right font-mono text-xs tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </label>

                <label className="space-y-0.5">
                  <span className="block text-[10px] text-sl-muted">Tiefe (yd)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0}
                    max={MAX_FORMATION_DEPTH}
                    value={selectedTuple[2]}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value);
                      if (!Number.isFinite(val)) return;
                      updatePlayer(selectedIdx, [
                        selectedTuple[0],
                        selectedTuple[1],
                        clampRound(val, 0, MAX_FORMATION_DEPTH),
                      ]);
                    }}
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-1.5 py-1 text-right font-mono text-xs tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </label>
              </div>

              {/* Schnell-Positionen */}
              <div className="flex flex-wrap gap-1">
                {QUICK_LABELS[side].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => {
                      lastValidLabelsRef.current[selectedIdx] = lbl;
                      updatePlayer(selectedIdx, [lbl, selectedTuple[1], selectedTuple[2]]);
                    }}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                      selectedTuple[0] === lbl
                        ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                        : 'border-sl-border bg-sl-canvas text-sl-primary hover:bg-sl-elevated'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Spielerliste + Hinzufügen */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-sl-heading">
              Aufstellung ({players.length})
            </span>
            <button
              type="button"
              disabled={players.length >= 22}
              onClick={handleAddPlayer}
              className="inline-flex items-center gap-1 rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-[11px] font-medium text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-40"
            >
              <Plus className="h-3 w-3" />
              {t('addPlayer')}
            </button>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-sl-border -mx-1 px-1">
            {players.map(([lbl, x, depth], idx) => {
              const active = idx === selectedIdx;
              return (
                <div
                  key={idx}
                  className={`flex w-full items-center justify-between gap-2 py-1 px-1.5 rounded-md text-xs transition-colors ${
                    active
                      ? 'bg-sl-elevated text-sl-heading font-semibold'
                      : 'text-sl-primary hover:bg-sl-canvas'
                  }`}
                >
                  <input
                    ref={(el) => {
                      inlineLabelRefs.current[idx] = el;
                    }}
                    type="text"
                    maxLength={MAX_FORMATION_PLAYER_LABEL_LENGTH}
                    value={lbl}
                    placeholder="—"
                    aria-label={`Position Spieler ${idx + 1}`}
                    onFocus={() => handleFocusPlayerLabel(idx)}
                    onChange={(e) => handleChangePlayerLabel(idx, e.target.value)}
                    onBlur={() => handleBlurPlayerLabel(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleBlurPlayerLabel(idx);
                        const nextInput = inlineLabelRefs.current[idx + 1];
                        if (nextInput) {
                          nextInput.focus();
                          nextInput.select();
                        } else {
                          e.currentTarget.blur();
                        }
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-14 shrink-0 rounded border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-center font-mono text-xs font-semibold uppercase text-sl-heading placeholder:text-sl-subtle focus:border-sl-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    className="flex-1 text-right font-mono text-[11px] tabular-nums text-sl-muted hover:text-sl-primary py-0.5"
                  >
                    X {x >= 0 ? `+${x}` : x} · T {depth} yd
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </form>
  );
}
