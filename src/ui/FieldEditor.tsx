import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookmarkPlus,
  Check,
  CloudCheck,
  Copy,
  Database,
  Eraser,
  FileDown,
  FlipHorizontal2,
  FlipVertical2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractFormationTuples,
  FORMATS,
  getDefaultYardLineForZone,
  hashShiftYards,
  MAX_VIEW_OFFSET_Y,
  onHash,
  playerNames,
  resolveFieldZoneBounds,
} from '../domain/formations.ts';
import {
  mirrorAssignments,
  mirrorDiagram,
  mirroredName,
  swapSides,
} from '../domain/mirror.ts';
import {
  clampRouteDepth,
  clampStrokeWidth,
  createDiagramRoute,
  DEFENSE_ACTION_KEYS,
  DEFENSE_MAN_ACTION_KEYS,
  depthToStepsHint,
  FOOTBALL_ACTIONS,
  getDefaultRouteDepth,
  getRouteOrigin,
  getZoneRadii,
  MAN_COVERAGE_TAGS,
  OFFENSE_BLOCK_ACTION_KEYS,
  OFFENSE_MOTION_ACTION_KEYS,
  ROUTE_DEPTH_PRESETS,
  ROUTE_NAMES,
  ROUTES,
} from '../domain/routes.ts';
import {
  getPlayTypeOptions,
  normalizePlayType,
  playTypeLabel,
} from '../domain/playTypes.ts';
import { parseTags } from '../domain/tags.ts';
import {
  DEFAULT_ROUTE_STROKE_WIDTH,
  MAX_ROUTE_DEPTH_YARDS,
  MAX_ROUTE_STROKE_WIDTH,
  MAX_ZONE_RADIUS_X,
  MAX_ZONE_RADIUS_Y,
  MIN_ROUTE_DEPTH_YARDS,
  MIN_ROUTE_STROKE_WIDTH,
  MIN_ZONE_RADIUS,
  type BallHash,
  type BlockDirection,
  type DiagramPlayer,
  type FieldZoneMode,
  type FormationRecord,
  type ManCoverageTag,
  type PlayAssignment,
  type PlayDiagram,
  type PlayRecord,
  type PlaySide,
  type PlayUnit,
  type PlayerTuple,
  type RouteKind,
} from '../domain/types.ts';
import { FieldSvg, type ZoneUpdatePatch } from './FieldSvg.tsx';

type SidebarTab = 'tools' | 'assignments' | 'details';

interface FieldEditorProps {
  play: PlayRecord;
  formations: FormationRecord[];
  unit?: PlayUnit;
  locale?: string;
  readOnly: boolean;
  t: (key: string) => string;
  onBack: () => void;
  onSave: (payload: {
    name: string;
    formationName: string;
    playType: string;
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
  onDownloadPlayFile: (playId: string) => Promise<void>;
}

export function FieldEditor({
  play,
  formations,
  unit,
  locale,
  readOnly,
  t,
  onBack,
  onSave,
  onMirrorCopy,
  onDelete,
  onSaveFormation,
  onPrintSingle,
  onDownloadPlayFile,
}: FieldEditorProps) {
  const [name, setName] = useState(play.name);
  const [formationName, setFormationName] = useState(play.formationName);
  const [playType, setPlayType] = useState(play.playType ?? '');
  const [customPlayTypeInput, setCustomPlayTypeInput] = useState(false);
  const [tagsInput, setTagsInput] = useState(play.tags.join(', '));
  const [notes, setNotes] = useState(play.notes);
  const [diagram, setDiagram] = useState<PlayDiagram>(play.diagram);
  const [assignments, setAssignments] = useState<PlayAssignment[]>(play.assignments);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(
    play.diagram.players.find((p) => p.side === play.diagram.primarySide)?.id ?? null
  );

  // Paket 1–3: Sidebar-Tab (#12), Zeichenmodus (#5, #9, #10), Block-Richtung (#8), Linienstärke (#15)
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(readOnly ? 'assignments' : 'tools');
  const [drawingMode, setDrawingMode] = useState(false);
  const [drawingRouteKind, setDrawingRouteKind] = useState<RouteKind>('pass');
  const [drawingStrokeWidth, setDrawingStrokeWidth] = useState<number>(DEFAULT_ROUTE_STROKE_WIDTH);
  const [blockDirection, setBlockDirection] = useState<BlockDirection>('auto');
  const [manCoverageTag, setManCoverageTag] = useState<ManCoverageTag>('LOCK');
  const [draftWaypoints, setDraftWaypoints] = useState<[number, number][]>([]);

  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFormationPrompt, setShowFormationPrompt] = useState(false);
  const [newFormationName, setNewFormationName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isOffense = diagram.primarySide === 'offense';

  useEffect(() => {
    setName(play.name);
    setFormationName(play.formationName);
    setPlayType(play.playType ?? '');
    setCustomPlayTypeInput(false);
    setTagsInput(play.tags.join(', '));
    setNotes(play.notes);
    setDiagram(play.diagram);
    setAssignments(play.assignments);
    setSelectedPlayerId(
      play.diagram.players.find((p) => p.side === play.diagram.primarySide)?.id ?? null
    );
    setDrawingMode(false);
    setDrawingRouteKind('pass');
    setDraftWaypoints([]);
    setBlockDirection('auto');
    setManCoverageTag('LOCK');
    setDrawingStrokeWidth(DEFAULT_ROUTE_STROKE_WIDTH);
    setDirty(false);
    setFeedback(null);
    setErrorMsg(null);
    setConfirmDelete(false);
  }, [play.id]);

  // Sicherstellen, dass im Offense-/Defense-Kontext nur gültige Zeichenmodi aktiv sind (#9, #10)
  useEffect(() => {
    if (isOffense && (drawingRouteKind === 'zone' || drawingRouteKind === 'man')) {
      setDrawingRouteKind('pass');
    } else if (!isOffense && (drawingRouteKind === 'block' || drawingRouteKind === 'motion')) {
      setDrawingRouteKind('pass');
    }
  }, [isOffense, drawingRouteKind]);

  const formatDef = FORMATS[diagram.format] ?? FORMATS['11-man tackle'];
  const opposingSide: PlaySide = isOffense ? 'defense' : 'offense';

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

  // Sync Linienstärke, Block-Richtung & Man-Tag beim Spielerwechsel für intuitive Rückmeldung
  useEffect(() => {
    const activeStroke =
      selectedPlayer?.route?.strokeWidth ??
      selectedPlayer?.preSnapMotion?.strokeWidth ??
      DEFAULT_ROUTE_STROKE_WIDTH;
    setDrawingStrokeWidth(activeStroke);
    const activeDir = selectedPlayer?.route?.direction ?? selectedPlayer?.preSnapMotion?.direction;
    if (activeDir) {
      setBlockDirection(activeDir);
    }
    if (selectedPlayer?.route?.manTag) {
      setManCoverageTag(selectedPlayer.route.manTag);
    }
  }, [selectedPlayer?.id]);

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

  // Issue #3: Ausrichtung / Blickwinkel für Gegner-Dummies setzen oder deaktivieren
  const handleSetPlayerRotation = (playerId: string, rotation: number | undefined) => {
    if (readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== playerId) return p;
        if (rotation === undefined) {
          const { rotation: _removed, ...rest } = p;
          return rest;
        }
        const clamped = Math.max(-180, Math.min(180, Math.round(rotation)));
        return { ...p, rotation: clamped };
      }),
    }));
    markDirty();
  };

  // Issue #3: Einzelnen Gegner-Dummy direkt auf dem Spielfeld hinzufügen
  const handleAddOpposingDummy = () => {
    if (readOnly) return;
    const existingOpp = diagram.players.filter((p) => p.side === opposingSide);
    const nextIdx = existingOpp.length + 1;
    const ballShift = hashShiftYards(formatDef, diagram.ballHash);
    // Versetzt platzieren, damit mehrere Dummies nicht exakt übereinander liegen
    const spreadOffset = ((existingOpp.length % 5) - 2) * 3;
    const clampedX = Math.max(
      -(formatDef.width / 2 - 2),
      Math.min(formatDef.width / 2 - 2, Math.round((ballShift + spreadOffset) * 2) / 2)
    );
    const defaultY = opposingSide === 'defense' ? -2 : 2;
    const defaultLabel = opposingSide === 'defense' ? 'DL' : 'WR';
    const newId = `${opposingSide[0]}-dummy-${Date.now().toString(36)}-${nextIdx}`;

    const newDummy: DiagramPlayer = {
      id: newId,
      label: defaultLabel,
      assignmentKey: `${defaultLabel} ${nextIdx}`,
      side: opposingSide,
      x: clampedX,
      y: defaultY,
      rotation: 0,
    };

    setDiagram((prev) => ({
      ...prev,
      players: [...prev.players, newDummy],
    }));
    setSelectedPlayerId(newId);
    setDrawingMode(false);
    setDraftWaypoints([]);
    setSidebarTab('tools');
    markDirty();
  };

  // Issue #3: Ausgewählten Gegner-Dummy entfernen (und evtl. Man-Verknüpfung sauber entkoppeln)
  const handleRemoveOpposingDummy = (playerId: string) => {
    if (readOnly) return;
    setDiagram((prev) => {
      const remaining = prev.players
        .filter((p) => p.id !== playerId)
        .map((p) => {
          if (p.route?.targetPlayerId !== playerId) return p;
          const { targetPlayerId: _detached, ...restRoute } = p.route;
          return { ...p, route: restRoute };
        });
      const stillHasOpposing = remaining.some((p) => p.side === opposingSide);
      return {
        ...prev,
        ...(stillHasOpposing ? {} : { opposingFormation: undefined }),
        players: remaining,
      };
    });
    const fallbackPrimary = diagram.players.find((p) => p.side === diagram.primarySide)?.id ?? null;
    setSelectedPlayerId(fallbackPrimary);
    markDirty();
  };

  // Issues #6, #7, #8, #15: Vorlage anwenden — Pre-Snap Motion & Post-Snap Route sauber verketten
  const handleApplyRouteTemplate = (
    templateName: string,
    overrideOptions?: { direction?: BlockDirection; depthYards?: number }
  ) => {
    if (!selectedPlayer || readOnly || selectedPlayer.side !== diagram.primarySide) return;
    const effectiveDir = overrideOptions?.direction ?? blockDirection;
    const isMotionTemplate = FOOTBALL_ACTIONS[templateName]?.kind === 'motion';

    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== selectedPlayer.id) return p;

        if (isMotionTemplate) {
          // Issue #6: Pre-Snap Motion separat ablegen, bestehende Post-Snap Route erhalten
          const motion = createDiagramRoute(templateName, p.x, p.side, {
            direction: effectiveDir,
            strokeWidth: drawingStrokeWidth,
          });
          // Falls bisher eine Legacy-Motion in `route` lag, entfernen damit nichts doppelt liegt
          const keptRoute = p.route && p.route.kind !== 'motion' ? p.route : undefined;
          const { route: _old, ...base } = p;
          return {
            ...base,
            preSnapMotion: motion,
            ...(keptRoute ? { route: keptRoute } : {}),
          };
        }

        // Legacy-Motion aus `route` automatisch in `preSnapMotion` hochstufen
        const effectiveMotion =
          p.preSnapMotion ?? (p.route?.kind === 'motion' ? p.route : undefined);
        const [originX] = getRouteOrigin({ x: p.x, y: p.y, preSnapMotion: effectiveMotion });

        const route = createDiagramRoute(templateName, originX, p.side, {
          direction: effectiveDir,
          strokeWidth: drawingStrokeWidth,
          depthYards: overrideOptions?.depthYards,
        });

        return {
          ...p,
          ...(effectiveMotion ? { preSnapMotion: effectiveMotion } : {}),
          route,
        };
      }),
    }));
    const tplTag = FOOTBALL_ACTIONS[templateName]?.manTag;
    if (tplTag) {
      setManCoverageTag(tplTag);
    }
    setDrawingMode(false);
    setDraftWaypoints([]);
    markDirty();
  };

  const handleChangeBlockDirection = (nextDir: BlockDirection) => {
    setBlockDirection(nextDir);
    if (readOnly || !selectedPlayer || selectedPlayer.side !== diagram.primarySide) return;
    if (selectedPlayer.route?.name && FOOTBALL_ACTIONS[selectedPlayer.route.name]?.directional) {
      handleApplyRouteTemplate(selectedPlayer.route.name, { direction: nextDir });
    } else if (
      selectedPlayer.preSnapMotion?.name &&
      FOOTBALL_ACTIONS[selectedPlayer.preSnapMotion.name]?.directional
    ) {
      handleApplyRouteTemplate(selectedPlayer.preSnapMotion.name, { direction: nextDir });
    }
  };

  // Issue #7: Tiefe (Yards / Steps) einer aktiven Standard-Passroute live anpassen
  const handleChangeRouteDepth = (nextDepth: number) => {
    if (readOnly || !selectedPlayer || selectedPlayer.side !== diagram.primarySide) return;
    const routeName = selectedPlayer.route?.name;
    if (!routeName || !ROUTES[routeName]) return;
    const clamped = clampRouteDepth(nextDepth);
    if (clamped === undefined) return;
    handleApplyRouteTemplate(routeName, { depthYards: clamped });
  };

  const handleChangeStrokeWidth = (nextWidth: number) => {
    const rounded = Math.max(
      MIN_ROUTE_STROKE_WIDTH,
      Math.min(MAX_ROUTE_STROKE_WIDTH, Math.round(nextWidth * 10) / 10)
    );
    setDrawingStrokeWidth(rounded);
    if (!readOnly && selectedPlayer && (selectedPlayer.route || selectedPlayer.preSnapMotion)) {
      const normalized = clampStrokeWidth(rounded);
      setDiagram((prev) => ({
        ...prev,
        players: prev.players.map((p) => {
          if (p.id !== selectedPlayer.id) return p;
          const patchStroke = (r: DiagramPlayer['route']) => {
            if (!r) return undefined;
            const next = { ...r };
            if (normalized === undefined) {
              delete next.strokeWidth;
            } else {
              next.strokeWidth = normalized;
            }
            return next;
          };
          return {
            ...p,
            ...(p.route ? { route: patchStroke(p.route) } : {}),
            ...(p.preSnapMotion && !p.route ? { preSnapMotion: patchStroke(p.preSnapMotion) } : {}),
          };
        }),
      }));
      markDirty();
    }
  };

  // Issue #6: Pre-Snap Motion unabhängig von Post-Snap Route entfernen
  const handleClearMotionOnly = () => {
    if (!selectedPlayer || readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== selectedPlayer.id) return p;
        const { preSnapMotion: _removed, ...rest } = p;
        return rest;
      }),
    }));
    markDirty();
  };

  // Issue #6: Post-Snap Route/Block unabhängig von Pre-Snap Motion entfernen
  const handleClearPostSnapOnly = () => {
    if (!selectedPlayer || readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== selectedPlayer.id) return p;
        const { route: _removed, ...rest } = p;
        return rest;
      }),
    }));
    markDirty();
  };

  const handleClearRoute = () => {
    if (!selectedPlayer || readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== selectedPlayer.id) return p;
        const { route: _removedRoute, preSnapMotion: _removedMotion, ...rest } = p;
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
    const sw = clampStrokeWidth(drawingStrokeWidth);

    if (drawingRouteKind === 'motion') {
      // Issue #6: Frei gezeichnete Motion in `preSnapMotion` speichern, Post-Snap Route behalten
      const motionPoints: [number, number][] = [
        [0, 0],
        ...draftWaypoints.map(([wx, wy]): [number, number] => [
          Math.round((wx - selectedPlayer.x) * 10) / 10,
          Math.round((wy - selectedPlayer.y) * 10) / 10,
        ]),
      ];
      setDiagram((prev) => ({
        ...prev,
        players: prev.players.map((p) => {
          if (p.id !== selectedPlayer.id) return p;
          const keptRoute = p.route && p.route.kind !== 'motion' ? p.route : undefined;
          const { route: _old, ...base } = p;
          return {
            ...base,
            preSnapMotion: {
              kind: 'motion',
              name: 'Motion',
              points: motionPoints,
              ...(sw !== undefined ? { strokeWidth: sw } : {}),
            },
            ...(keptRoute ? { route: keptRoute } : {}),
          };
        }),
      }));
    } else {
      // Post-Snap Route/Block/Zone startet bei vorhandener Pre-Snap Motion exakt am Snap-Punkt
      const effectiveMotion =
        selectedPlayer.preSnapMotion ??
        (selectedPlayer.route?.kind === 'motion' ? selectedPlayer.route : undefined);
      const [originX, originY] = getRouteOrigin({
        x: selectedPlayer.x,
        y: selectedPlayer.y,
        preSnapMotion: effectiveMotion,
      });

      const relPoints: [number, number][] = [
        [0, 0],
        ...draftWaypoints.map(([wx, wy]): [number, number] => [
          Math.round((wx - originX) * 10) / 10,
          Math.round((wy - originY) * 10) / 10,
        ]),
      ];
      const customLabel =
        drawingRouteKind === 'zone'
          ? 'Zone'
          : drawingRouteKind === 'man'
            ? manCoverageTag
            : drawingRouteKind === 'block'
              ? 'Block'
              : 'Custom';

      setDiagram((prev) => ({
        ...prev,
        players: prev.players.map((p) =>
          p.id === selectedPlayer.id
            ? {
                ...p,
                ...(effectiveMotion ? { preSnapMotion: effectiveMotion } : {}),
                route: {
                  kind: drawingRouteKind,
                  name: customLabel,
                  points: relPoints,
                  ...(drawingRouteKind === 'zone' ? { zoneRadius: 4.5, zoneRadiusY: 3.5 } : {}),
                  ...(drawingRouteKind === 'man' ? { manTag: manCoverageTag } : {}),
                  ...(sw !== undefined ? { strokeWidth: sw } : {}),
                },
              }
            : p
        ),
      }));
    }

    setDrawingMode(false);
    setDraftWaypoints([]);
    markDirty();
  };

  // Issue #4: Defense-Zone direkt auf dem Feld oder über Regler verschieben / skalieren
  const handleUpdateZone = (playerId: string, patch: ZoneUpdatePatch) => {
    if (readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== playerId || p.route?.kind !== 'zone') return p;
        const [originX, originY] = getRouteOrigin(p);
        let nextPoints = p.route.points;
        if (patch.centerX !== undefined && patch.centerY !== undefined) {
          const dx = Math.round((patch.centerX - originX) * 10) / 10;
          const dy = Math.round((patch.centerY - originY) * 10) / 10;
          if (p.route.points.length >= 2) {
            nextPoints = [...p.route.points.slice(0, -1), [dx, dy]];
          } else {
            nextPoints = [
              [0, 0],
              [dx, dy],
            ];
          }
        }
        const nextRx =
          patch.zoneRadius !== undefined
            ? Math.max(MIN_ZONE_RADIUS, Math.min(MAX_ZONE_RADIUS_X, Math.round(patch.zoneRadius * 2) / 2))
            : p.route.zoneRadius;
        const nextRy =
          patch.zoneRadiusY !== undefined
            ? Math.max(
                MIN_ZONE_RADIUS,
                Math.min(MAX_ZONE_RADIUS_Y, Math.round(patch.zoneRadiusY * 2) / 2)
              )
            : p.route.zoneRadiusY;

        return {
          ...p,
          route: {
            ...p.route,
            points: nextPoints,
            ...(nextRx !== undefined ? { zoneRadius: nextRx } : {}),
            ...(nextRy !== undefined ? { zoneRadiusY: nextRy } : {}),
          },
        };
      }),
    }));
    markDirty();
  };

  // Issue #10: Man-to-Man Coverage direkt an gegnerischen Spieler anknüpfen
  const handleLinkManTarget = (targetPlayerId: string) => {
    if (readOnly || !selectedPlayer || selectedPlayer.side !== diagram.primarySide) return;
    const target = diagram.players.find((p) => p.id === targetPlayerId);
    if (!target || target.side === selectedPlayer.side) return;
    const [originX, originY] = getRouteOrigin(selectedPlayer);
    const dx = Math.round((target.x - originX) * 10) / 10;
    const dy = Math.round((target.y - originY) * 10) / 10;
    const sw = clampStrokeWidth(drawingStrokeWidth);

    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) =>
        p.id === selectedPlayer.id
          ? {
              ...p,
              route: {
                kind: 'man',
                name: manCoverageTag,
                manTag: manCoverageTag,
                targetPlayerId,
                points: [
                  [0, 0],
                  [dx, dy],
                ],
                ...(sw !== undefined ? { strokeWidth: sw } : {}),
              },
            }
          : p
      ),
    }));
    setDrawingMode(false);
    setDraftWaypoints([]);
    markDirty();
  };

  // Issue #10: Coverage-Tag (LOCK, BRACKET, SPY, PRESS, MAN) live umschalten
  const handleChangeManTag = (nextTag: ManCoverageTag) => {
    setManCoverageTag(nextTag);
    if (readOnly || !selectedPlayer || selectedPlayer.route?.kind !== 'man') return;
    setDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => {
        if (p.id !== selectedPlayer.id || p.route?.kind !== 'man') return p;
        const wasTagName =
          !p.route.name || (MAN_COVERAGE_TAGS as readonly string[]).includes(p.route.name);
        return {
          ...p,
          route: {
            ...p.route,
            manTag: nextTag,
            ...(wasTagName ? { name: nextTag } : {}),
          },
        };
      }),
    }));
    markDirty();
  };

  // Issue #11: Feld-Layout (Offenes Feld, Redzone, Goalline) & Yard-Linie umschalten
  const handleChangeFieldZone = (nextZone: FieldZoneMode) => {
    if (readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      fieldZone: nextZone === 'open' ? undefined : nextZone,
      yardLine: nextZone === 'open' ? undefined : getDefaultYardLineForZone(nextZone),
      viewOffsetY: undefined,
    }));
    markDirty();
  };

  const handleChangeYardLine = (nextYardLine: number) => {
    if (readOnly) return;
    const clamped = Math.max(1, Math.min(25, Math.round(nextYardLine)));
    setDiagram((prev) => ({
      ...prev,
      yardLine: clamped,
      viewOffsetY: undefined,
    }));
    markDirty();
  };

  const handleChangeHash = (newHash: BallHash) => {
    if (readOnly || newHash === diagram.ballHash) return;
    const oldShift = hashShiftYards(formatDef, diagram.ballHash);
    const newShift = hashShiftYards(formatDef, newHash);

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
        playType: normalizePlayType(playType),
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
    playType: normalizePlayType(playType) || undefined,
    ballHash: diagram.ballHash,
    tags: parseTags(tagsInput),
    diagram,
    notes,
    assignments,
  };

  // Kontext-spezifische Zeichenmodi (#5, #9 & #10)
  const drawModeOptions: Array<{ kind: RouteKind; label: string; ctaLabel: string }> = isOffense
    ? [
        { kind: 'pass', label: t('drawModeRoute'), ctaLabel: t('startDrawingRoute') },
        { kind: 'block', label: t('drawModeBlock'), ctaLabel: t('startDrawingBlock') },
        { kind: 'motion', label: t('drawModeMotion'), ctaLabel: t('startDrawingMotion') },
      ]
    : [
        { kind: 'pass', label: t('drawModeDefensePath'), ctaLabel: t('startDrawingRoute') },
        { kind: 'zone', label: t('drawModeZone'), ctaLabel: t('startDrawingZone') },
        { kind: 'man', label: t('drawModeMan'), ctaLabel: t('startDrawingMan') },
      ];

  const activeDrawOption =
    drawModeOptions.find((opt) => opt.kind === drawingRouteKind) ?? drawModeOptions[0];

  const activeFieldZone: FieldZoneMode = diagram.fieldZone ?? 'open';
  const fieldZoneBounds = resolveFieldZoneBounds(diagram);
  const yardLinePresets = activeFieldZone === 'goalline' ? [1, 2, 3, 5, 7] : [5, 10, 12, 15, 20, 25];

  const formatRouteLabel = (player: DiagramPlayer): string | null => {
    const r = player.route;
    if (!r) return null;
    if (r.kind === 'man') {
      const tag = r.manTag ?? 'MAN';
      const target = r.targetPlayerId
        ? diagram.players.find((p) => p.id === r.targetPlayerId)
        : null;
      if (target) return `${tag} → ${target.label}`;
      if (r.name && r.name !== tag) return `${r.name} (${tag})`;
      return tag;
    }
    if (r.kind === 'zone') {
      const [rx, ry] = getZoneRadii(r);
      return `${r.name ?? 'Zone'} (${rx}×${ry} yd)`;
    }
    const base = r.name ?? r.kind;
    return r.depthYards !== undefined ? `${base} (${r.depthYards} yd)` : base;
  };

  return (
    <div className="space-y-3">
      {/* Kompakte Kopfzeile Editor (#12) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sl-border pb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('backToPlaybooks')}
          </button>

          <div className="min-w-0">
            {readOnly ? (
              <h2 className="text-base font-semibold text-sl-heading truncate">{name}</h2>
            ) : (
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  markDirty();
                }}
                aria-label="Play-Name"
                className="bg-transparent text-base font-semibold text-sl-heading border-b border-transparent hover:border-sl-border focus:border-sl-accent focus:outline-none px-1 -mx-1 w-full max-w-xs"
              />
            )}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-sl-muted">
              <span>{formatDef.labelDe}</span>
              <span aria-hidden="true">·</span>
              <span>{isOffense ? t('offense') : t('defense')}</span>
              <span aria-hidden="true">·</span>
              <span>{formationName}</span>
              {normalizePlayType(playType) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sl-primary font-medium">
                    {playTypeLabel(playType, locale)}
                  </span>
                </>
              )}
              {readOnly && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-sl-warning-text">{t('readOnlyHint')}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void onDownloadPlayFile(play.id)}
            title="Als menschen- und maschinenlesbare .play.md-Datei herunterladen"
            className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="h-3.5 w-3.5" />
            {t('downloadPlayMd')}
          </button>

          <button
            type="button"
            onClick={() => onPrintSingle(activePlaySnapshot)}
            className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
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
                className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                {t('mirrorPlay')}
              </button>

              <button
                type="button"
                onClick={handleToggleFlipVertical}
                title="Feld vertikal an der Line of Scrimmage spiegeln"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
                className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
              >
                <Copy className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{t('mirrorCopy')}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveClick()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-3.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {dirty || saving ? <Save className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                {saving ? t('saving') : dirty ? t('savePlay') : feedback ?? t('saved')}
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2 text-xs text-sl-danger-text">
          {errorMsg}
        </div>
      )}

      {/* Responsives 2-Spalten-Sidebar-Layout (#12): Links Spielfeld ohne Scrollen, Rechts feste Werkzeug-Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        {/* Linke Spalte: Spielfeld-Steuerung + Canvas */}
        <div className="space-y-2.5 min-w-0">
          {/* Kompakte Feld-Steuerungsleiste */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sl-border bg-sl-surface px-3 py-2">
            {/* Hash-Auswahl */}
            <div className="flex items-center gap-1.5">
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
                      className={`px-2 py-0.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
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

            {/* Feld-Bereich: Offenes Feld, Redzone, Goalline (#11) */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-sl-muted">{t('fieldZoneLabel')}:</span>
              <div className="inline-flex rounded-md bg-sl-canvas p-0.5 border border-sl-border">
                {(['open', 'redzone', 'goalline'] as const).map((fz) => {
                  const label =
                    fz === 'open'
                      ? t('fieldZoneOpen')
                      : fz === 'redzone'
                        ? t('fieldZoneRedzone')
                        : t('fieldZoneGoalline');
                  return (
                    <button
                      key={fz}
                      type="button"
                      disabled={readOnly}
                      onClick={() => handleChangeFieldZone(fz)}
                      className={`px-2 py-0.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        activeFieldZone === fz
                          ? 'bg-sl-elevated text-sl-heading'
                          : 'text-sl-muted hover:text-sl-primary'
                      } disabled:opacity-40`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {fieldZoneBounds && (
                <select
                  aria-label={t('yardLineLabel')}
                  disabled={readOnly}
                  value={fieldZoneBounds.yardLine}
                  onChange={(e) => handleChangeYardLine(Number.parseInt(e.target.value, 10))}
                  className="rounded-md border border-sl-border bg-sl-canvas px-1.5 py-0.5 font-mono text-xs tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
                >
                  {Array.from(new Set([...yardLinePresets, fieldZoneBounds.yardLine]))
                    .sort((a, b) => a - b)
                    .map((yd) => (
                      <option key={yd} value={yd}>
                        {yd} yd
                      </option>
                    ))}
                </select>
              )}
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

            {/* Gegner-Formation einblenden & einzelne Dummies hinzufügen (Issue #3) */}
            <div className="flex items-center gap-1.5">
              <label htmlFor="opp-formation-select" className="text-xs text-sl-muted whitespace-nowrap">
                {t('opposingFormation')}:
              </label>
              <select
                id="opp-formation-select"
                disabled={readOnly}
                value={diagram.opposingFormation ?? ''}
                onChange={(e) => handleToggleOpposingFormation(e.target.value)}
                className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
              >
                <option value="">{t('none')}</option>
                {opposingFormations.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name}
                  </option>
                ))}
              </select>
              {!readOnly && (
                <button
                  type="button"
                  onClick={handleAddOpposingDummy}
                  title="Einzelnen Gegner-Dummy auf das Feld setzen"
                  className="inline-flex items-center gap-0.5 rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" />
                  Dummy
                </button>
              )}
            </div>
          </div>

          {/* Interaktive Spielfläche — passt auf Laptop-Bildschirmen direkt in den Viewport (#12) */}
          <div className="rounded-xl border border-sl-border bg-sl-surface p-2.5 overflow-hidden">
            <FieldSvg
              diagram={diagram}
              interactive
              readOnly={readOnly}
              selectedPlayerId={selectedPlayerId}
              drawingMode={drawingMode}
              drawingRouteKind={drawingRouteKind}
              drawingManTag={manCoverageTag}
              drawingStrokeWidth={drawingStrokeWidth}
              draftWaypoints={draftWaypoints}
              className="lg:max-h-[calc(100vh-14.5rem)] mx-auto"
              onSelectPlayer={(id) => {
                setSelectedPlayerId(id);
                setDrawingMode(false);
                setDraftWaypoints([]);
              }}
              onMovePlayer={handleMovePlayer}
              onUpdateZone={handleUpdateZone}
              onLinkManTarget={handleLinkManTarget}
              onFieldClick={handleFieldClickWaypoint}
              onPanView={handlePanView}
            />
            {!readOnly && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-sl-border pt-2 text-xs text-sl-muted">
                <div className="flex items-center gap-2 min-w-0">
                  {drawingMode ? (
                    <span className="inline-flex items-center gap-1.5 rounded border border-sl-accent bg-sl-elevated px-2 py-0.5 text-[11px] font-semibold text-sl-heading">
                      Aktiv: {activeDrawOption.label}
                    </span>
                  ) : null}
                  <span className="truncate">
                    {drawingMode
                      ? drawingRouteKind === 'zone'
                        ? 'Klicke Zielpunkt für Zone auf das Spielfeld, dann „Zeichnen beenden“.'
                        : drawingRouteKind === 'man'
                          ? 'Klicke einen Gegner-Spieler (automatisch verknüpft) oder einen freien Zielpunkt auf dem Feld.'
                          : drawingRouteKind === 'motion'
                            ? 'Klicke Pre-Snap-Bewegungspunkte (verkettbar mit Route/Block), dann „Zeichnen beenden“.'
                            : selectedPlayer?.preSnapMotion
                              ? 'Klicke Wegpunkte ab Motion-Endpunkt, dann „Zeichnen beenden“.'
                              : 'Klicke Wegpunkte auf das Spielfeld, dann „Zeichnen beenden“.'
                      : isOffense
                        ? 'Spieler & Gegner-Dummies ziehen · Freie Fläche vertikal ziehen verschiebt LOS.'
                        : 'Spieler & Zonen ziehen (Anfasser skalieren Größe) · Freie Fläche vertikal ziehen verschiebt LOS.'}
                  </span>
                </div>
                {selectedPlayer && (
                  <span className="font-mono tabular-nums text-sl-primary shrink-0">
                    {selectedPlayer.label} ({selectedPlayer.x >= 0 ? `+${selectedPlayer.x}` : selectedPlayer.x} yd,{' '}
                    {Math.abs(selectedPlayer.y)} yd)
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Rechte Spalte: Feste Sidebar mit 3 kompakten Tabs (#12) */}
        <aside className="rounded-xl border border-sl-border bg-sl-surface lg:sticky lg:top-4 lg:max-h-[calc(100vh-5.5rem)] flex flex-col overflow-hidden">
          {/* Sidebar-Tab-Navigation */}
          <div className="grid grid-cols-3 border-b border-sl-border bg-sl-canvas/60 p-1 gap-1 shrink-0">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setSidebarTab('tools')}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  sidebarTab === 'tools'
                    ? 'bg-sl-elevated text-sl-heading border border-sl-border-strong'
                    : 'text-sl-muted hover:text-sl-primary border border-transparent'
                }`}
              >
                {t('sidebarTools')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarTab('assignments')}
              className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                readOnly ? 'col-span-2' : ''
              } ${
                sidebarTab === 'assignments'
                  ? 'bg-sl-elevated text-sl-heading border border-sl-border-strong'
                  : 'text-sl-muted hover:text-sl-primary border border-transparent'
              }`}
            >
              {t('sidebarAssignments')}
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('details')}
              className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                sidebarTab === 'details'
                  ? 'bg-sl-elevated text-sl-heading border border-sl-border-strong'
                  : 'text-sl-muted hover:text-sl-primary border border-transparent'
              }`}
            >
              {t('sidebarDetails')}
            </button>
          </div>

          {/* Scrollbarer Sidebar-Inhalt */}
          <div className="p-3.5 space-y-3.5 overflow-y-auto flex-1">
            {/* TAB 1: WERKZEUGE (#3, #5, #6, #7, #8, #9, #15) */}
            {sidebarTab === 'tools' && !readOnly && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-sl-muted">
                    {selectedPlayer && selectedPlayer.side !== diagram.primarySide
                      ? t('dummyPanelTitle')
                      : `${t('routeTools')} · ${isOffense ? t('offense') : t('defense')}`}
                  </h3>
                  {selectedPlayer && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-sl-muted">Label:</span>
                      <input
                        type="text"
                        value={selectedPlayer.label}
                        onChange={(e) => handleRenamePlayerLabel(selectedPlayer.id, e.target.value)}
                        className="w-12 rounded border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-center font-mono text-xs font-semibold text-sl-heading focus:border-sl-accent focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {selectedPlayer && selectedPlayer.side === diagram.primarySide ? (
                  <>
                    {/* Aktive Verkettungs-Übersicht für Motion + Route/Block (#6) */}
                    {(selectedPlayer.preSnapMotion || selectedPlayer.route) && (
                      <div className="rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-2 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {selectedPlayer.preSnapMotion && (
                            <span className="inline-flex items-center gap-1 rounded border border-sl-border-strong bg-sl-surface px-1.5 py-0.5 font-medium text-sl-primary">
                              Motion: {selectedPlayer.preSnapMotion.name ?? 'Custom'}
                              <button
                                type="button"
                                onClick={handleClearMotionOnly}
                                title={t('clearMotionOnly')}
                                className="text-sl-muted hover:text-sl-danger-text"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          )}
                          {selectedPlayer.preSnapMotion && selectedPlayer.route && (
                            <span className="text-sl-muted" aria-hidden="true">→</span>
                          )}
                          {selectedPlayer.route && (
                            <span className="inline-flex items-center gap-1 rounded border border-sl-accent/60 bg-sl-elevated px-1.5 py-0.5 font-medium text-sl-heading">
                              {formatRouteLabel(selectedPlayer)}
                              <button
                                type="button"
                                onClick={handleClearPostSnapOnly}
                                title={t('clearPostSnapOnly')}
                                className="text-sl-muted hover:text-sl-danger-text"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          )}
                        </div>
                        {selectedPlayer.preSnapMotion && (
                          <p className="text-[10px] text-sl-muted">{t('chainedRouteHint')}</p>
                        )}
                      </div>
                    )}

                    {/* Kontext-getrennte Zeichenmodi (#5 & #9) */}
                    <div className="space-y-2 border-b border-sl-border pb-3">
                      <div
                        className={`grid gap-1.5 ${
                          drawModeOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                        }`}
                      >
                        {drawModeOptions.map((opt) => {
                          const isSelectedMode = drawingRouteKind === opt.kind;
                          return (
                            <button
                              key={opt.kind}
                              type="button"
                              aria-pressed={isSelectedMode}
                              onClick={() => {
                                setDrawingRouteKind(opt.kind);
                                setDraftWaypoints([]);
                              }}
                              className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors border ${
                                isSelectedMode
                                  ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                                  : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2">
                        {drawingMode ? (
                          <button
                            type="button"
                            onClick={handleFinishCustomRoute}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t('finishDrawing')} ({draftWaypoints.length})
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setDrawingMode(true);
                              setDraftWaypoints([]);
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-sl-accent bg-sl-canvas px-3 py-1.5 text-xs font-medium text-sl-heading hover:bg-sl-elevated transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            {activeDrawOption.ctaLabel}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleClearRoute}
                          disabled={!selectedPlayer.route && !selectedPlayer.preSnapMotion && !drawingMode}
                          className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-muted hover:text-sl-danger-text disabled:opacity-40"
                          title={t('clearRoute')}
                        >
                          <Eraser className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Individuelle Linienstärke + Reset (#15) */}
                      <div className="pt-1 space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <label htmlFor="route-stroke-width" className="text-sl-muted">
                            {t('strokeWidthLabel')}
                          </label>
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums text-sl-primary">
                              {drawingStrokeWidth.toFixed(1)} px
                            </span>
                            <button
                              type="button"
                              disabled={Math.abs(drawingStrokeWidth - DEFAULT_ROUTE_STROKE_WIDTH) < 0.05}
                              onClick={() => handleChangeStrokeWidth(DEFAULT_ROUTE_STROKE_WIDTH)}
                              className="inline-flex items-center gap-1 rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-muted hover:text-sl-primary disabled:opacity-40"
                              title="Linienstärke auf Standard zurücksetzen"
                            >
                              <RotateCcw className="h-2.5 w-2.5" />
                              {t('resetStrokeWidth')}
                            </button>
                          </div>
                        </div>
                        <input
                          id="route-stroke-width"
                          type="range"
                          min={MIN_ROUTE_STROKE_WIDTH}
                          max={MAX_ROUTE_STROKE_WIDTH}
                          step={0.3}
                          value={drawingStrokeWidth}
                          onChange={(e) => handleChangeStrokeWidth(Number.parseFloat(e.target.value))}
                          className="w-full accent-sl-accent h-1.5 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* OFFENSE-KONTEXT: Standard-Passrouten (+ Tiefe #7), Pre-Snap Motion (#6) & O-Line-Blocks (#8, #9) */}
                    {isOffense ? (
                      <>
                        <div className="space-y-2.5">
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

                          {/* Issue #7: Einstellbare Tiefe / Steps für aktive Standard-Passroute */}
                          {(() => {
                            const activePassName =
                              selectedPlayer.route?.name && ROUTES[selectedPlayer.route.name]
                                ? selectedPlayer.route.name
                                : null;
                            const defaultDepth = getDefaultRouteDepth(activePassName ?? undefined) ?? 8;
                            const currentDepth = selectedPlayer.route?.depthYards ?? defaultDepth;
                            const isCustomDepth =
                              activePassName !== null && Math.abs(currentDepth - defaultDepth) >= 0.05;

                            return (
                              <div
                                className={`rounded-lg border border-sl-border bg-sl-canvas p-2.5 space-y-2 ${
                                  activePassName ? '' : 'opacity-55'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <label htmlFor="route-depth-slider" className="text-sl-muted">
                                    {t('routeDepthLabel')}
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono tabular-nums text-sl-heading">
                                      {activePassName
                                        ? `${currentDepth} yd · ${depthToStepsHint(currentDepth)}`
                                        : 'Passroute wählen'}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={!isCustomDepth}
                                      onClick={() => handleChangeRouteDepth(defaultDepth)}
                                      className="inline-flex items-center gap-0.5 rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-muted hover:text-sl-primary disabled:opacity-40"
                                      title="Auf Standard-Tiefe der Route zurücksetzen"
                                    >
                                      <RotateCcw className="h-2.5 w-2.5" />
                                      {t('routeDepthReset')}
                                    </button>
                                  </div>
                                </div>

                                <input
                                  id="route-depth-slider"
                                  type="range"
                                  disabled={!activePassName}
                                  min={MIN_ROUTE_DEPTH_YARDS}
                                  max={Math.min(20, MAX_ROUTE_DEPTH_YARDS)}
                                  step={1}
                                  value={Math.min(20, currentDepth)}
                                  onChange={(e) =>
                                    handleChangeRouteDepth(Number.parseFloat(e.target.value))
                                  }
                                  className="w-full accent-sl-accent h-1.5 cursor-pointer disabled:cursor-not-allowed"
                                />

                                <div className="grid grid-cols-6 gap-1">
                                  {ROUTE_DEPTH_PRESETS.map((yd) => (
                                    <button
                                      key={yd}
                                      type="button"
                                      disabled={!activePassName}
                                      onClick={() => handleChangeRouteDepth(yd)}
                                      className={`rounded border py-0.5 font-mono text-[10px] tabular-nums transition-colors ${
                                        activePassName && Math.abs(currentDepth - yd) < 0.05
                                          ? 'border-sl-accent bg-sl-elevated text-sl-heading font-semibold'
                                          : 'border-sl-border bg-sl-surface text-sl-muted hover:text-sl-primary'
                                      } disabled:opacity-40`}
                                    >
                                      {yd}y
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* Issue #6: Pre-Snap Motion Presets (verkettbar mit Post-Snap Routen/Blocks) */}
                        <div className="space-y-1.5 border-t border-sl-border pt-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs text-sl-muted">{t('preSnapMotionTitle')}</p>
                            {selectedPlayer.preSnapMotion && (
                              <button
                                type="button"
                                onClick={handleClearMotionOnly}
                                className="text-[11px] text-sl-muted hover:text-sl-danger-text"
                              >
                                {t('clearMotionOnly')}
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {OFFENSE_MOTION_ACTION_KEYS.map((mKey) => {
                              const tpl = FOOTBALL_ACTIONS[mKey];
                              const active = selectedPlayer.preSnapMotion?.name === mKey;
                              return (
                                <button
                                  key={mKey}
                                  type="button"
                                  onClick={() => handleApplyRouteTemplate(mKey)}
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

                        <div className="space-y-2 border-t border-sl-border pt-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs text-sl-muted">Offense-Blocks</p>
                            {/* Richtungssteuerung Links/Rechts für Reach, Pull & Motion (#8) */}
                            <div className="inline-flex rounded-md bg-sl-canvas p-0.5 border border-sl-border">
                              {(['auto', 'left', 'right'] as const).map((dir) => (
                                <button
                                  key={dir}
                                  type="button"
                                  onClick={() => handleChangeBlockDirection(dir)}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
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

                          <div className="grid grid-cols-3 gap-1.5">
                            {OFFENSE_BLOCK_ACTION_KEYS.map((aName) => {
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
                      /* DEFENSE-KONTEXT: Zone-Coverage (#4), Blitz (#9) & Man-to-Man (#10) */
                      <div className="space-y-3">
                        <div>
                          <p className="text-xs text-sl-muted mb-1.5">Defense-Coverage & Blitz</p>
                          <div className="grid grid-cols-2 gap-1.5">
                            {DEFENSE_ACTION_KEYS.map((aName) => {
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

                        {/* Issue #4: Zonen-Größe (Breite & Tiefe) feinjustieren */}
                        {selectedPlayer.route?.kind === 'zone' && (() => {
                          const [rx, ry] = getZoneRadii(selectedPlayer.route);
                          return (
                            <div className="rounded-lg border border-sl-border bg-sl-canvas p-2.5 space-y-2">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-sl-heading">{t('zoneSizeTitle')}</span>
                                <span className="font-mono tabular-nums text-sl-muted">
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
                                    handleUpdateZone(selectedPlayer.id, {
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
                                    handleUpdateZone(selectedPlayer.id, {
                                      zoneRadiusY: Number.parseFloat(e.target.value),
                                    })
                                  }
                                  className="w-full accent-sl-accent h-1.5 cursor-pointer"
                                />
                              </div>
                            </div>
                          );
                        })()}

                        {/* Issue #10: Man-to-Man Coverage Presets & Coverage-Tag */}
                        <div className="space-y-2 border-t border-sl-border pt-3">
                          <p className="text-xs text-sl-muted">{t('manCoverageTitle')}</p>
                          <div className="grid grid-cols-3 gap-1.5">
                            {DEFENSE_MAN_ACTION_KEYS.map((mName) => {
                              const tpl = FOOTBALL_ACTIONS[mName];
                              const active = selectedPlayer.route?.name === mName;
                              return (
                                <button
                                  key={mName}
                                  type="button"
                                  onClick={() => handleApplyRouteTemplate(mName)}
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

                          <div className="space-y-1">
                            <span className="text-[11px] text-sl-muted">{t('manTagLabel')}</span>
                            <div className="grid grid-cols-5 gap-1">
                              {MAN_COVERAGE_TAGS.map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => handleChangeManTag(tag)}
                                  className={`rounded border py-1 font-mono text-[10px] font-semibold transition-colors ${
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

                          <p className="text-[10px] text-sl-muted">
                            Tipp: Modus „{t('drawModeMan')}“ starten und Offense-Gegner auf dem Feld anklicken für dynamische Verknüpfung.
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                ) : selectedPlayer && selectedPlayer.side !== diagram.primarySide ? (
                  /* Issue #3: Dediziertes Panel für ausgewählten Gegner-Dummy */
                  <div className="space-y-3">
                    <p className="text-xs text-sl-muted">
                      Gegner-Dummy direkt auf dem Feld ziehen, um Front, Shade oder Coverage-Look anzupassen.
                    </p>

                    {/* Schnell-Labels für gängige Gegner-Positionen */}
                    <div>
                      <p className="text-[11px] text-sl-muted mb-1.5">Schnell-Position</p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(opposingSide === 'defense'
                          ? ['NT', '3T', 'DE', 'DT', 'LB', 'NB', 'CB', 'S']
                          : ['QB', 'RB', 'WR', 'TE', 'LT', 'C', 'RG', 'RT']
                        ).map((presetLbl) => (
                          <button
                            key={presetLbl}
                            type="button"
                            onClick={() => handleRenamePlayerLabel(selectedPlayer.id, presetLbl)}
                            className={`rounded-md border px-2 py-1 font-mono text-xs font-medium transition-colors ${
                              selectedPlayer.label === presetLbl
                                ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                                : 'border-sl-border bg-sl-canvas text-sl-primary hover:bg-sl-elevated'
                            }`}
                          >
                            {presetLbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Ausrichtung / Blickwinkel (Rotation) */}
                    <div className="rounded-lg border border-sl-border bg-sl-canvas p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <label htmlFor="dummy-rotation-slider" className="text-sl-muted">
                          {t('dummyRotationLabel')}
                        </label>
                        <span className="font-mono tabular-nums text-sl-heading">
                          {typeof selectedPlayer.rotation === 'number'
                            ? `${selectedPlayer.rotation > 0 ? '+' : ''}${selectedPlayer.rotation}°`
                            : t('dummyRotationOff')}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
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
                              onClick={() =>
                                handleSetPlayerRotation(selectedPlayer.id, preset.value)
                              }
                              className={`rounded border py-1 text-[11px] font-medium transition-colors ${
                                active
                                  ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                                  : 'border-sl-border bg-sl-surface text-sl-muted hover:text-sl-primary'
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
                          handleSetPlayerRotation(
                            selectedPlayer.id,
                            Number.parseInt(e.target.value, 10)
                          )
                        }
                        className="w-full accent-sl-accent h-1.5 cursor-pointer"
                      />
                    </div>

                    {/* Aktionen für Gegner-Dummies */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-sl-border">
                      <button
                        type="button"
                        onClick={handleAddOpposingDummy}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Dummy
                      </button>

                      {diagram.opposingFormation && (
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleOpposingFormation(diagram.opposingFormation ?? '')
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-muted hover:text-sl-primary transition-colors"
                          title={t('resetOpposingFormation')}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveOpposingDummy(selectedPlayer.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-muted hover:text-sl-danger-text transition-colors"
                        title={t('removeDummy')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('removeDummy')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-sl-muted">
                    Wähle einen Spieler der eigenen Unit oder einen Gegner-Dummy auf dem Feld aus.
                  </p>
                )}
              </>
            )}

            {/* TAB 2: ASSIGNMENTS */}
            {sidebarTab === 'assignments' && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-sl-muted">
                  {t('assignments')}
                </h3>
                <div className="divide-y divide-sl-border">
                  {primaryPlayers.map((player) => {
                    const entry = assignments.find((a) => a.playerId === player.id);
                    const isSelected = player.id === selectedPlayerId;
                    const routeLabelParts: string[] = [];
                    if (player.preSnapMotion?.name) {
                      routeLabelParts.push(player.preSnapMotion.name);
                    }
                    const formattedRoute = formatRouteLabel(player);
                    if (formattedRoute) {
                      routeLabelParts.push(formattedRoute);
                    }
                    const autoSummary = routeLabelParts.join(' → ');
                    return (
                      <div
                        key={player.id}
                        onClick={() => setSelectedPlayerId(player.id)}
                        className={`flex items-center gap-2 py-1.5 cursor-pointer transition-colors ${
                          isSelected ? 'bg-sl-elevated/60 -mx-2 px-2 rounded-md' : ''
                        }`}
                      >
                        <span className="w-16 shrink-0 font-mono text-xs font-semibold text-sl-heading truncate">
                          {player.assignmentKey}
                        </span>
                        {readOnly ? (
                          <span className="text-xs text-sl-primary flex-1">
                            {entry?.text || autoSummary || '—'}
                          </span>
                        ) : (
                          <input
                            type="text"
                            value={entry?.text ?? ''}
                            onChange={(e) =>
                              handleUpdateAssignment(player.id, player.assignmentKey, e.target.value)
                            }
                            placeholder={autoSummary ? `${autoSummary}…` : 'Aufgabe…'}
                            className="flex-1 min-w-0 rounded border border-transparent bg-transparent px-2 py-1 text-xs text-sl-primary hover:border-sl-border focus:border-sl-accent focus:bg-sl-canvas focus:outline-none"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: DETAILS, NOTIZEN & DATEI-STATUS */}
            {sidebarTab === 'details' && (
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-sl-muted mb-1">Formation</label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={formationName}
                    onChange={(e) => {
                      setFormationName(e.target.value);
                      markDirty();
                    }}
                    className="w-full rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-70"
                  />
                </div>

                {/* Issue #13: Play-Type-Kategorisierung */}
                <div>
                  <label className="block text-xs font-medium text-sl-muted mb-1">
                    {t('playTypeLabel')}
                  </label>
                  {(() => {
                    const presets = getPlayTypeOptions(diagram.primarySide, unit);
                    const normalizedCurrent = normalizePlayType(playType);
                    const isCustomExisting =
                      normalizedCurrent !== '' &&
                      !presets.some((p) => p.value === normalizedCurrent);

                    if (customPlayTypeInput && !readOnly) {
                      return (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={40}
                            value={playType}
                            onChange={(e) => {
                              setPlayType(e.target.value);
                              markDirty();
                            }}
                            placeholder="z. B. Goal-Line Run"
                            className="w-full rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setCustomPlayTypeInput(false)}
                            className="rounded-lg border border-sl-border px-2 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
                            title={t('cancel')}
                          >
                            ×
                          </button>
                        </div>
                      );
                    }

                    return (
                      <select
                        disabled={readOnly}
                        value={normalizedCurrent}
                        onChange={(e) => {
                          if (e.target.value === '__CUSTOM__') {
                            setCustomPlayTypeInput(true);
                            return;
                          }
                          setPlayType(e.target.value);
                          markDirty();
                        }}
                        className="w-full rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-70"
                      >
                        <option value="">{t('playTypeNone')}</option>
                        {presets.map((preset) => (
                          <option key={preset.value} value={preset.value}>
                            {locale === 'en' ? preset.labelEn : preset.labelDe}
                          </option>
                        ))}
                        {isCustomExisting && (
                          <option value={normalizedCurrent}>{normalizedCurrent}</option>
                        )}
                        {!readOnly && <option value="__CUSTOM__">{t('playTypeCustom')}</option>}
                      </select>
                    );
                  })()}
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
                    className="w-full rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-70"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-sl-muted mb-1">
                    {t('coachingNotes')}
                  </label>
                  <textarea
                    rows={4}
                    disabled={readOnly}
                    value={notes}
                    onChange={(e) => {
                      setNotes(e.target.value);
                      markDirty();
                    }}
                    placeholder="Progression (1 → 2 → Checkdown), Protection-Call, Coaching-Punkte…"
                    className="w-full rounded-lg border border-sl-border bg-sl-canvas px-3 py-2 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-70"
                  />
                </div>

                {/* Dateispeicher-Status (.play.md / Option B) */}
                <div className="rounded-lg border border-sl-border bg-sl-canvas p-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-sl-heading">
                    {play.storageSyncedAt ? (
                      <>
                        <CloudCheck className="h-3.5 w-3.5 text-sl-success-text shrink-0" />
                        <span>{t('storageSynced')}</span>
                      </>
                    ) : (
                      <>
                        <Database className="h-3.5 w-3.5 text-sl-muted shrink-0" />
                        <span>{t('storageLocalOnly')}</span>
                      </>
                    )}
                  </div>
                  {play.storageKey && (
                    <p className="font-mono text-[10px] text-sl-muted break-all">
                      {play.storageKey}
                    </p>
                  )}
                </div>

                {/* Als Formation speichern & Löschen */}
                {!readOnly && (
                  <div className="space-y-2.5 border-t border-sl-border pt-3">
                    {showFormationPrompt ? (
                      <form onSubmit={handleSaveCustomFormation} className="space-y-2">
                        <input
                          type="text"
                          value={newFormationName}
                          onChange={(e) => setNewFormationName(e.target.value)}
                          placeholder="z. B. Bunch Wing Right"
                          className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                          required
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowFormationPrompt(false)}
                            className="rounded-md border border-sl-border px-2.5 py-1 text-xs text-sl-muted hover:text-sl-primary"
                          >
                            {t('cancel')}
                          </button>
                          <button
                            type="submit"
                            className="rounded-md bg-sl-accent px-2.5 py-1 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
                          >
                            {t('savePlay')}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setNewFormationName(formationName);
                          setShowFormationPrompt(true);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        {t('saveAsFormation')}
                      </button>
                    )}

                    <div className="flex justify-end pt-1">
                      {confirmDelete ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-sl-danger-text">{t('confirmDelete')}</span>
                          <button
                            type="button"
                            onClick={() => void onDelete()}
                            className="rounded-lg bg-sl-danger px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap"
                          >
                            {t('deletePlay')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            className="rounded-lg border border-sl-border px-2.5 py-1 text-xs text-sl-muted hover:text-sl-primary"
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
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
