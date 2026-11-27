import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookmarkPlus,
  Check,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Pencil,
  Printer,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  extractFormationTuples,
  FORMATS,
  hashShiftYards,
  MAX_VIEW_OFFSET_Y,
  onHash,
  playerNames,
} from '../domain/formations.ts';
import {
  mirrorAssignments,
  mirrorDiagram,
  mirroredName,
  swapSides,
} from '../domain/mirror.ts';
import {
  createDiagramRoute,
  FOOTBALL_ACTIONS,
  ROUTE_NAMES,
} from '../domain/routes.ts';
import { parseTags } from '../domain/tags.ts';
import type {
  BallHash,
  DiagramPlayer,
  FormationRecord,
  PlayAssignment,
  PlayDiagram,
  PlayRecord,
  PlaySide,
  PlayerTuple,
  RouteKind,
} from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';

interface FieldEditorProps {
  play: PlayRecord;
  formations: FormationRecord[];
  readOnly: boolean;
  t: (key: string) => string;
  onBack: () => void;
  onSave: (payload: {
    name: string;
    formationName: string;
    ballHash: BallHash;
    tags: string[];
    diagram: PlayDiagram;
    notes: string;
    assignments: PlayAssignment[];
  }) => Promise<void>;
  onMirrorCopy: () => Promise<void>;
  onDelete: () => Promise<void>;
  onSaveFormation: (data: {
    name: string;
    format: PlayRecord['diagram']['format'];
    side: PlaySide;
    players: PlayerTuple[];
  }) => Promise<void>;
  onPrintSingle: (play: PlayRecord) => void;
}

export function FieldEditor({
  play,
  formations,
  readOnly,
  t,
  onBack,
  onSave,
  onMirrorCopy,
  onDelete,
  onSaveFormation,
  onPrintSingle,
}: FieldEditorProps) {
  const [name, setName] = useState(play.name);
  const [formationName, setFormationName] = useState(play.formationName);
  const [tagsInput, setTagsInput] = useState(play.tags.join(', '));
  const [notes, setNotes] = useState(play.notes);
  const [diagram, setDiagram] = useState<PlayDiagram>(play.diagram);
  const [assignments, setAssignments] = useState<PlayAssignment[]>(play.assignments);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(
    play.diagram.players.find((p) => p.side === play.diagram.primarySide)?.id ?? null
  );

  const [drawingMode, setDrawingMode] = useState(false);
  const [drawingRouteKind, setDrawingRouteKind] = useState<RouteKind>('pass');
  const [draftWaypoints, setDraftWaypoints] = useState<[number, number][]>([]);

  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFormationPrompt, setShowFormationPrompt] = useState(false);
  const [newFormationName, setNewFormationName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(play.name);
    setFormationName(play.formationName);
    setTagsInput(play.tags.join(', '));
    setNotes(play.notes);
    setDiagram(play.diagram);
    setAssignments(play.assignments);
    setSelectedPlayerId(
      play.diagram.players.find((p) => p.side === play.diagram.primarySide)?.id ?? null
    );
    setDrawingMode(false);
    setDraftWaypoints([]);
    setDirty(false);
    setFeedback(null);
    setErrorMsg(null);
    setConfirmDelete(false);
  }, [play.id]);

  const formatDef = FORMATS[diagram.format] ?? FORMATS['11-man tackle'];
  const opposingSide: PlaySide = diagram.primarySide === 'offense' ? 'defense' : 'offense';

  const opposingFormations = useMemo(
    () => formations.filter((f) => f.format === diagram.format && f.side === opposingSide),
    [formations, diagram.format, opposingSide]
  );

  const selectedPlayer = useMemo(
    () => diagram.players.find((p) => p.id === selectedPlayerId) ?? null,
    [diagram.players, selectedPlayerId]
  );

  const primaryPlayers = useMemo(
    () => diagram.players.filter((p) => p.side === diagram.primarySide),
    [diagram.players, diagram.primarySide]
  );

  const markDirty = () => {
    setDirty(true);
    setFeedback(null);
  };

  const handleMovePlayer = (playerId: string, x: number, y: number) => {
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.id === playerId ? { ...p, x, y } : p)),
    }));
    markDirty();
  };

  const handleRenamePlayerLabel = (playerId: string, newLabel: string) => {
    const clean = newLabel.toUpperCase().slice(0, 6);
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.id === playerId ? { ...p, label: clean } : p)),
    }));
    markDirty();
  };

  const handleApplyRouteTemplate = (templateName: string) => {
    if (!selectedPlayer || readOnly) return;
    const route = createDiagramRoute(templateName, selectedPlayer.x, selectedPlayer.side);
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.id === selectedPlayer.id ? { ...p, route } : p)),
    }));
    setDrawingMode(false);
    setDraftWaypoints([]);
    markDirty();
  };

  const handleClearRoute = () => {
    if (!selectedPlayer || readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== selectedPlayer.id) return p;
        const { route: _removed, ...rest } = p;
        return rest;
      }),
    }));
    setDrawingMode(false);
    setDraftWaypoints([]);
    markDirty();
  };

  const handleFieldClickWaypoint = (yardX: number, yardY: number) => {
    if (!drawingMode || !selectedPlayer || readOnly) return;
    setDraftWaypoints((prev) => [...prev, [yardX, yardY]]);
  };

  const handleFinishCustomRoute = () => {
    if (!selectedPlayer || draftWaypoints.length === 0) {
      setDrawingMode(false);
      setDraftWaypoints([]);
      return;
    }
    const relPoints: [number, number][] = [
      [0, 0],
      ...draftWaypoints.map(([wx, wy]): [number, number] => [
        Math.round((wx - selectedPlayer.x) * 10) / 10,
        Math.round((wy - selectedPlayer.y) * 10) / 10,
      ]),
    ];
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) =>
        p.id === selectedPlayer.id
          ? {
              ...p,
              route: {
                kind: drawingRouteKind,
                name: 'Custom',
                points: relPoints,
                ...(drawingRouteKind === 'zone' ? { zoneRadius: 4.5 } : {}),
              },
            }
          : p
      ),
    }));
    setDrawingMode(false);
    setDraftWaypoints([]);
    markDirty();
  };

  const handleChangeHash = (newHash: BallHash) => {
    if (readOnly || newHash === diagram.ballHash) return;
    const oldShift = hashShiftYards(formatDef, diagram.ballHash);
    const newShift = hashShiftYards(formatDef, newHash);

    // Spieler zunächst in Mitte normalisieren, dann auf neue Hash verschieben
    const shiftSide = (sidePlayers: DiagramPlayer[], side: PlaySide): DiagramPlayer[] => {
      const tuples: PlayerTuple[] = sidePlayers.map((p) => [
        p.label,
        p.x - oldShift,
        side === 'offense' ? p.y : -p.y,
      ]);
      const shifted = newShift !== 0 ? onHash(tuples, formatDef, newShift) : tuples;
      return sidePlayers.map((p, i) => ({
        ...p,
        x: shifted[i][1],
      }));
    };

    const offPlayers = shiftSide(
      diagram.players.filter((p) => p.side === 'offense'),
      'offense'
    );
    const defPlayers = shiftSide(
      diagram.players.filter((p) => p.side === 'defense'),
      'defense'
    );

    setDiagram((prev) => ({
      ...prev,
      ballHash: newHash,
      players: [...offPlayers, ...defPlayers],
    }));
    markDirty();
  };

  const handleToggleOpposingFormation = (oppName: string) => {
    if (readOnly) return;
    const keptPrimary = diagram.players.filter((p) => p.side === diagram.primarySide);
    if (!oppName) {
      setDiagram((prev) => ({
        ...prev,
        opposingFormation: undefined,
        players: keptPrimary,
      }));
      markDirty();
      return;
    }

    const found = opposingFormations.find((f) => f.name === oppName);
    if (!found) return;
    const shift = hashShiftYards(formatDef, diagram.ballHash);
    const shifted = shift !== 0 ? onHash(found.players, formatDef, shift) : found.players;
    const oppNames = playerNames(opposingSide, shifted);
    const oppPlayers: DiagramPlayer[] = shifted.map(([lbl, x, depth], idx) => ({
      id: `${opposingSide[0]}-${idx + 1}`,
      label: lbl,
      assignmentKey: oppNames[idx],
      side: opposingSide,
      x,
      y: opposingSide === 'offense' ? depth : -depth,
    }));

    setDiagram((prev) => ({
      ...prev,
      opposingFormation: oppName,
      players: [...keptPrimary, ...oppPlayers],
    }));
    markDirty();
  };

  const handleMirrorInPlace = () => {
    if (readOnly) return;
    setDiagram((prev) => mirrorDiagram(prev));
    setName((prev) => mirroredName(prev));
    setFormationName((prev) => swapSides(prev));
    setNotes((prev) => swapSides(prev));
    setAssignments((prev) => mirrorAssignments(prev));
    markDirty();
  };

  const handleToggleFlipVertical = () => {
    if (readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      flipVertical: prev.flipVertical ? undefined : true,
      // Versatz beim Kippen an der LOS ebenfalls spiegeln, damit die relative Position stimmig bleibt
      viewOffsetY: prev.viewOffsetY ? -prev.viewOffsetY : undefined,
    }));
    markDirty();
  };

  const handlePanView = (nextOffsetY: number) => {
    if (readOnly) return;
    const clamped =
      Math.max(-MAX_VIEW_OFFSET_Y, Math.min(MAX_VIEW_OFFSET_Y, Math.round(nextOffsetY * 2) / 2)) + 0;
    setDiagram((prev) => ({
      ...prev,
      viewOffsetY: clamped === 0 ? undefined : clamped,
    }));
    markDirty();
  };

  const handleUpdateAssignment = (playerId: string, position: string, text: string) => {
    setAssignments((prev) => {
      const exists = prev.some((a) => a.playerId === playerId);
      if (exists) {
        return prev.map((a) => (a.playerId === playerId ? { ...a, text } : a));
      }
      return [...prev, { playerId, position, text }];
    });
    markDirty();
  };

  const handleSaveClick = async () => {
    if (readOnly) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave({
        name: name.trim() || play.name,
        formationName: formationName.trim() || play.formationName,
        ballHash: diagram.ballHash,
        tags: parseTags(tagsInput),
        diagram,
        notes,
        assignments,
      });
      setDirty(false);
      setFeedback(t('saved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustomFormation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFormationName.trim() || readOnly) return;
    try {
      const tuples = extractFormationTuples(diagram, diagram.primarySide);
      await onSaveFormation({
        name: newFormationName.trim(),
        format: diagram.format,
        side: diagram.primarySide,
        players: tuples,
      });
      setShowFormationPrompt(false);
      setNewFormationName('');
      setFeedback(`Formation "${newFormationName.trim()}" gespeichert.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Formation konnte nicht gespeichert werden.');
    }
  };

  const activePlaySnapshot: PlayRecord = {
    ...play,
    name,
    formationName,
    ballHash: diagram.ballHash,
    tags: parseTags(tagsInput),
    diagram,
    notes,
    assignments,
  };

  const actionKeys = Object.keys(FOOTBALL_ACTIONS);

  return (
    <div className="space-y-4">
      {/* Kopfzeile Editor */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sl-border pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('backToPlaybooks')}
          </button>

          <div className="min-w-0">
            {readOnly ? (
              <h2 className="text-lg font-semibold text-sl-heading truncate">{name}</h2>
            ) : (
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  markDirty();
                }}
                aria-label="Play-Name"
                className="bg-transparent text-lg font-semibold text-sl-heading border-b border-transparent hover:border-sl-border focus:border-sl-accent focus:outline-none px-1 -mx-1 w-full max-w-md"
              />
            )}
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-sl-muted mt-0.5">
              <span>{formatDef.labelDe}</span>
              <span aria-hidden="true">·</span>
              <span>{diagram.primarySide === 'offense' ? t('offense') : t('defense')}</span>
              <span aria-hidden="true">·</span>
              <span>{formationName}</span>
              {readOnly && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sl-warning-text">{t('readOnlyHint')}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onPrintSingle(activePlaySnapshot)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            {t('printPlay')}
          </button>

          {!readOnly && (
            <>
              <button
                type="button"
                onClick={handleMirrorInPlace}
                title="Diagramm horizontal links/rechts spiegeln"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                {t('mirrorPlay')}
              </button>

              <button
                type="button"
                onClick={handleToggleFlipVertical}
                title="Feld vertikal an der Line of Scrimmage spiegeln"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  diagram.flipVertical
                    ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                    : 'border-sl-border bg-sl-surface text-sl-primary hover:bg-sl-elevated'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                {t('flipVertical')}
              </button>

              <button
                type="button"
                onClick={() => void onMirrorCopy()}
                title="Gespiegelte Kopie als neues Play anlegen"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
              >
                <Copy className="h-3.5 w-3.5" />
                {t('mirrorCopy')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewFormationName(formationName);
                  setShowFormationPrompt((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                {t('saveAsFormation')}
              </button>

              <button
                type="button"
                onClick={() => void handleSaveClick()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {dirty || saving ? <Save className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                {saving ? t('saving') : dirty ? t('savePlay') : feedback ?? t('saved')}
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2.5 text-xs text-sl-danger-text">
          {errorMsg}
        </div>
      )}

      {showFormationPrompt && !readOnly && (
        <form
          onSubmit={handleSaveCustomFormation}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-sl-border bg-sl-surface px-4 py-3"
        >
          <span className="text-xs font-medium text-sl-primary">
            Aktuelle Aufstellung als Team-Formation speichern:
          </span>
          <input
            type="text"
            value={newFormationName}
            onChange={(e) => setNewFormationName(e.target.value)}
            placeholder="z. B. Bunch Wing Right"
            className="rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
            required
          />
          <button
            type="submit"
            className="rounded-md bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover whitespace-nowrap"
          >
            {t('savePlay')}
          </button>
          <button
            type="button"
            onClick={() => setShowFormationPrompt(false)}
            className="rounded-md border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary whitespace-nowrap"
          >
            {t('cancel')}
          </button>
        </form>
      )}

      {/* Hauptbereich: Links Feld + Toolbar, Rechts Routen & Assignments */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Linke Spalte: Feld-Steuerung + SVG-Canvas */}
        <div className="xl:col-span-8 space-y-3">
          {/* Kompakte Feld-Steuerungsleiste */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sl-border bg-sl-surface px-3.5 py-2.5">
            {/* Hash-Auswahl */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-sl-muted">{t('ballHash')}:</span>
              <div className="inline-flex rounded-md bg-sl-canvas p-0.5 border border-sl-border">
                {(['left', 'middle', 'right'] as const).map((h) => {
                  const label =
                    h === 'left' ? t('hashLeft') : h === 'right' ? t('hashRight') : t('hashMiddle');
                  const disabled = readOnly || (!formatDef.hash && h !== 'middle');
                  return (
                    <button
                      key={h}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleChangeHash(h)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        diagram.ballHash === h
                          ? 'bg-sl-elevated text-sl-heading'
                          : 'text-sl-muted hover:text-sl-primary'
                      } disabled:opacity-40`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* LOS-Position / Feld-Ausschnitt verschieben */}
            {!readOnly && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-sl-muted">{t('losPosition')}:</span>
                <div className="inline-flex items-center rounded-md bg-sl-canvas p-0.5 border border-sl-border">
                  <button
                    type="button"
                    disabled={(diagram.viewOffsetY ?? 0) >= MAX_VIEW_OFFSET_Y}
                    onClick={() => handlePanView((diagram.viewOffsetY ?? 0) + 2)}
                    title="LOS nach oben verschieben"
                    className="p-1 text-sl-muted hover:text-sl-primary disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!diagram.viewOffsetY}
                    onClick={() => handlePanView(0)}
                    title={t('resetView')}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-sl-muted hover:text-sl-primary disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {diagram.viewOffsetY
                      ? `${diagram.viewOffsetY > 0 ? '+' : ''}${diagram.viewOffsetY} yd`
                      : '0'}
                  </button>
                  <button
                    type="button"
                    disabled={(diagram.viewOffsetY ?? 0) <= -MAX_VIEW_OFFSET_Y}
                    onClick={() => handlePanView((diagram.viewOffsetY ?? 0) - 2)}
                    title="LOS nach unten verschieben"
                    className="p-1 text-sl-muted hover:text-sl-primary disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Gegner-Formation einblenden */}
            <div className="flex items-center gap-2">
              <label htmlFor="opp-formation-select" className="text-xs text-sl-muted whitespace-nowrap">
                {t('opposingFormation')}:
              </label>
              <select
                id="opp-formation-select"
                disabled={readOnly}
                value={diagram.opposingFormation ?? ''}
                onChange={(e) => handleToggleOpposingFormation(e.target.value)}
                className="rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
              >
                <option value="">{t('none')}</option>
                {opposingFormations.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Interaktive Spielfläche */}
          <div className="rounded-xl border border-sl-border bg-sl-surface p-3 overflow-hidden">
            <FieldSvg
              diagram={diagram}
              interactive
              readOnly={readOnly}
              selectedPlayerId={selectedPlayerId}
              drawingMode={drawingMode}
              drawingRouteKind={drawingRouteKind}
              draftWaypoints={draftWaypoints}
              onSelectPlayer={(id) => {
                setSelectedPlayerId(id);
                setDrawingMode(false);
                setDraftWaypoints([]);
              }}
              onMovePlayer={handleMovePlayer}
              onFieldClick={handleFieldClickWaypoint}
              onPanView={handlePanView}
            />
            {!readOnly && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-sl-border pt-2 text-xs text-sl-muted">
                <span>
                  {drawingMode
                    ? 'Klicke Wegpunkte auf das Spielfeld, dann „Route beenden“.'
                    : 'Spieler ziehen zum Positionieren · Freie Spielfläche vertikal ziehen zum Verschieben der LOS.'}
                </span>
                {selectedPlayer && (
                  <span className="font-mono tabular-nums text-sl-primary">
                    {selectedPlayer.label} ({selectedPlayer.x >= 0 ? `+${selectedPlayer.x}` : selectedPlayer.x} yd,{' '}
                    {Math.abs(selectedPlayer.y)} yd)
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Notizen & Tags */}
          <div className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-sl-muted mb-1">
                  Formation
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={formationName}
                  onChange={(e) => {
                    setFormationName(e.target.value);
                    markDirty();
                  }}
                  className="w-full rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-sm text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-70"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-sl-muted mb-1">
                  {t('tagsLabel')}
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={tagsInput}
                  onChange={(e) => {
                    setTagsInput(e.target.value);
                    markDirty();
                  }}
                  placeholder="red zone, 3rd down, pass"
                  className="w-full rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-sm text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-70"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-sl-muted mb-1">
                {t('coachingNotes')}
              </label>
              <textarea
                rows={3}
                disabled={readOnly}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  markDirty();
                }}
                placeholder="Progression (1 → 2 → Checkdown), Protection-Call, Coaching-Punkte…"
                className="w-full rounded-lg border border-sl-border bg-sl-canvas px-3 py-2 text-sm text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-70"
              />
            </div>
          </div>
        </div>

        {/* Rechte Spalte: Routen-Palette + Assignments-Tabelle */}
        <div className="xl:col-span-4 space-y-4">
          {/* Routen- & Aktions-Palette für ausgewählten Spieler */}
          {!readOnly && (
            <div className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-sl-heading">{t('routeTools')}</h3>
                {selectedPlayer && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-sl-muted">Label:</span>
                    <input
                      type="text"
                      value={selectedPlayer.label}
                      onChange={(e) => handleRenamePlayerLabel(selectedPlayer.id, e.target.value)}
                      className="w-14 rounded border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-center font-mono text-xs font-semibold text-sl-heading focus:border-sl-accent focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {selectedPlayer && selectedPlayer.side === diagram.primarySide ? (
                <>
                  {/* Freies Zeichnen */}
                  <div className="space-y-2 border-b border-sl-border pb-3">
                    <div className="flex items-center gap-1.5">
                      {(['pass', 'block', 'motion', 'zone'] as const).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => setDrawingRouteKind(kind)}
                          className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                            drawingRouteKind === kind
                              ? 'bg-sl-elevated text-sl-heading border border-sl-border-strong'
                              : 'bg-sl-canvas text-sl-muted hover:text-sl-primary border border-sl-border'
                          }`}
                        >
                          {kind === 'pass'
                            ? 'Route'
                            : kind === 'block'
                              ? 'Block'
                              : kind === 'motion'
                                ? 'Motion'
                                : 'Zone'}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      {drawingMode ? (
                        <button
                          type="button"
                          onClick={handleFinishCustomRoute}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {t('finishRoute')} ({draftWaypoints.length})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDrawingMode(true);
                            setDraftWaypoints([]);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {t('customRoute')}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleClearRoute}
                        disabled={!selectedPlayer.route && !drawingMode}
                        className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-muted hover:text-sl-danger-text disabled:opacity-40"
                        title={t('clearRoute')}
                      >
                        <Eraser className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Schnell-Passrouten */}
                  <div>
                    <p className="text-xs text-sl-muted mb-1.5">Standard-Passrouten</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ROUTE_NAMES.map((rName) => {
                        const active = selectedPlayer.route?.name === rName;
                        return (
                          <button
                            key={rName}
                            type="button"
                            onClick={() => handleApplyRouteTemplate(rName)}
                            className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              active
                                ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                                : 'border-sl-border bg-sl-canvas text-sl-primary hover:bg-sl-elevated'
                            }`}
                          >
                            {rName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Blocks, Motion & Defense-Aktionen */}
                  <div>
                    <p className="text-xs text-sl-muted mb-1.5">Blocks, Motion & Coverage</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {actionKeys.map((aName) => {
                        const tpl = FOOTBALL_ACTIONS[aName];
                        const active = selectedPlayer.route?.name === aName;
                        return (
                          <button
                            key={aName}
                            type="button"
                            onClick={() => handleApplyRouteTemplate(aName)}
                            className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              active
                                ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                                : 'border-sl-border bg-sl-canvas text-sl-primary hover:bg-sl-elevated'
                            }`}
                          >
                            {tpl.labelDe}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-sl-muted">
                  Wähle einen Spieler der eigenen Unit auf dem Feld aus, um Routen oder Blocks zuzuweisen.
                </p>
              )}
            </div>
          )}

          {/* Strukturierte Assignment-Tabelle */}
          <div className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-sl-heading">{t('assignments')}</h3>
            <div className="divide-y divide-sl-border">
              {primaryPlayers.map((player) => {
                const entry = assignments.find((a) => a.playerId === player.id);
                const isSelected = player.id === selectedPlayerId;
                return (
                  <div
                    key={player.id}
                    onClick={() => setSelectedPlayerId(player.id)}
                    className={`flex items-center gap-2.5 py-2 cursor-pointer transition-colors ${
                      isSelected ? 'bg-sl-elevated/60 -mx-2 px-2 rounded-md' : ''
                    }`}
                  >
                    <span className="w-16 shrink-0 font-mono text-xs font-semibold text-sl-heading truncate">
                      {player.assignmentKey}
                    </span>
                    {readOnly ? (
                      <span className="text-xs text-sl-primary flex-1">
                        {entry?.text || player.route?.name || '—'}
                      </span>
                    ) : (
                      <input
                        type="text"
                        value={entry?.text ?? ''}
                        onChange={(e) =>
                          handleUpdateAssignment(player.id, player.assignmentKey, e.target.value)
                        }
                        placeholder={player.route?.name ? `${player.route.name}…` : 'Aufgabe…'}
                        className="flex-1 min-w-0 rounded border border-transparent bg-transparent px-2 py-1 text-xs text-sl-primary hover:border-sl-border focus:border-sl-accent focus:bg-sl-canvas focus:outline-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Play löschen */}
          {!readOnly && (
            <div className="flex justify-end">
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-sl-danger-text">{t('confirmDelete')}</span>
                  <button
                    type="button"
                    onClick={() => void onDelete()}
                    className="rounded-lg bg-sl-danger px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    {t('deletePlay')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-lg border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
                  >
                    {t('cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-sl-muted hover:text-sl-danger-text transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('deletePlay')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
