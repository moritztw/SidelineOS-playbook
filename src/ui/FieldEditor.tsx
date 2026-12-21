import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Hand,
  Maximize2,
  MoreHorizontal,
  Plus,
  Presentation,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  clampFieldSpanYards,
  clampLosYardLine,
  computeFieldViewport,
  DEFAULT_FIELD_SPAN_YARDS,
  extractFormationTuples,
  FORMATS,
  formatYardLineLabel,
  getDefaultLosYardLine,
  getFieldSpanPresets,
  getOpposingFormationSide,
  getOpposingPlayerSide,
  getTotalFieldLengthYards,
  hashShiftYards,
  onHash,
  playerNames,
  resolveFieldGeometry,
} from '../domain/formations.ts';
import {
  adjustAnchorsForPointInsert,
  adjustAnchorsForPointRemove,
  cascadeDeleteAnnotations,
  cascadeDeletePlayerRouteBranches,
  createAnnotationId,
  DEFAULT_ANNOTATION_COLOR,
  DEFAULT_ANNOTATION_STROKE_WIDTH,
  insertPointOnPolyline,
  isEquipmentAnnotation,
  isPathAnnotation,
  nextBadgeNumber,
  resolveAnchorPoint,
  syncAnchoredAnnotations,
  type AnnotationAnchor,
  type AnnotationKind,
  type AnnotationStrokeStyle,
  type DiagramAnnotation,
  type EquipmentAnnotation,
  type EquipmentKind,
} from '../domain/annotations.ts';
import { resolveVisibleBlocks, type BoardBlock } from '../domain/blocks.ts';
import {
  mirrorAssignments,
  mirrorBlocks,
  mirrorDiagram,
  mirroredName,
  swapSides,
} from '../domain/mirror.ts';
import {
  clampRouteDepth,
  createBranchFromTemplate,
  createDiagramRoute,
  FOOTBALL_ACTIONS,
  getRouteOrigin,
  getZoneRadii,
  MAN_COVERAGE_TAGS,
  ROUTES,
} from '../domain/routes.ts';
import {
  getPlayTypeOptions,
  normalizePlayType,
  playTypeLabel,
} from '../domain/playTypes.ts';
import { parseTags } from '../domain/tags.ts';
import {
  buildPlayersFromTuples,
  DRILL_EQUIPMENT_ITEMS,
  resolveDefaultSportPack,
  resolveSurface,
  SOCCER_FORMATIONS,
  SPORT_PACK_TABS,
  SURFACE_LIST,
  SURFACES,
  type SportPackId,
  type SurfaceId,
} from '../domain/sportPacks.ts';
import {
  DEFAULT_ROUTE_STROKE_WIDTH,
  MAX_ZONE_RADIUS_X,
  MAX_ZONE_RADIUS_Y,
  MIN_ZONE_RADIUS,
  type BallHash,
  type BlockDirection,
  type BookType,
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
  type SportId,
} from '../domain/types.ts';
import { BlockEditor } from './BlockEditor.tsx';
import { DrillEquipmentPanel } from './DrillEquipmentPanel.tsx';
import {
  FieldSvg,
  type DraftAnnotationPreview,
  type ShapeResizePatch,
  type ZoneUpdatePatch,
} from './FieldSvg.tsx';
import { GeneralToolPanel } from './GeneralToolPanel.tsx';
import { RouteToolPanel, type DrawModeOption } from './RouteToolPanel.tsx';
import { SoccerToolPanel } from './SoccerToolPanel.tsx';
import {
  TransferMenu,
  type TransferActionId,
  type TransferMenuContext,
} from './TransferMenu.tsx';

type SidebarTab = 'graphics' | 'text';

const MAX_HISTORY_STEPS = 30;

interface FieldEditorProps {
  play: PlayRecord;
  formations: FormationRecord[];
  unit?: PlayUnit;
  bookType?: BookType;
  sport?: SportId;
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
    blocks?: BoardBlock[];
    surfaceId?: string;
  }) => Promise<void>;
  onMirrorCopy: () => Promise<void>;
  onDelete: () => Promise<void>;
  onSaveFormation: (data: {
    name: string;
    format: PlayRecord['diagram']['format'];
    side: PlaySide;
    players: PlayerTuple[];
  }) => Promise<void>;
  transferContext: TransferMenuContext;
  onTransferAction: (action: TransferActionId, playSnapshot: PlayRecord) => void;
  onPresent?: (playSnapshot: PlayRecord) => void;
}

export function FieldEditor({
  play,
  formations,
  unit,
  bookType,
  sport,
  locale,
  readOnly,
  t,
  onBack,
  onSave,
  onMirrorCopy,
  onDelete,
  onSaveFormation,
  transferContext,
  onTransferAction,
  onPresent,
}: FieldEditorProps) {
  const [name, setName] = useState(play.name);
  const [formationName, setFormationName] = useState(play.formationName);
  const [playType, setPlayType] = useState(play.playType ?? '');
  const [tagsInput, setTagsInput] = useState(play.tags.join(', '));
  const [diagram, setDiagram] = useState<PlayDiagram>(() => {
    const resolved = resolveSurface(play.diagram.surfaceId ?? play.surfaceId, play.diagram.format);
    return play.diagram.surfaceId || resolved.renderer === 'football'
      ? play.diagram
      : { ...play.diagram, surfaceId: resolved.id };
  });
  const [historyPast, setHistoryPast] = useState<PlayDiagram[]>([]);
  const [historyFuture, setHistoryFuture] = useState<PlayDiagram[]>([]);
  const effectiveLocale: 'de' | 'en' = locale === 'en' ? 'en' : 'de';
  const [assignments, setAssignments] = useState<PlayAssignment[]>(play.assignments);
  const [blocks, setBlocks] = useState<BoardBlock[]>(() =>
    resolveVisibleBlocks(play.blocks, effectiveLocale, { legacyNotes: play.notes })
  );
  const [blocksExplicit, setBlocksExplicit] = useState<boolean>(
    Boolean(play.blocks && play.blocks.length > 0)
  );
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(
    play.diagram.players.find((p) => p.side === play.diagram.primarySide)?.id ?? null
  );
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [selectedJoint, setSelectedJoint] = useState<AnnotationAnchor | null>(null);

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(
    readOnly ? 'text' : 'graphics'
  );
  const [drawingMode, setDrawingMode] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [drawingRouteKind, setDrawingRouteKind] = useState<RouteKind>('pass');
  const [blockDirection, setBlockDirection] = useState<BlockDirection>('auto');
  const [manCoverageTag, setManCoverageTag] = useState<ManCoverageTag>('LOCK');
  const [draftWaypoints, setDraftWaypoints] = useState<[number, number][]>([]);

  // Allgemeine Grafik-Werkzeuge (Paket 3 / 3.6)
  const [activeAnnotationTool, setActiveAnnotationTool] = useState<AnnotationKind | null>(null);
  const [annStrokeStyle, setAnnStrokeStyle] = useState<AnnotationStrokeStyle>('solid');
  const [annColor, setAnnColor] = useState<string>(DEFAULT_ANNOTATION_COLOR);
  const [annStrokeWidth, setAnnStrokeWidth] = useState<number>(DEFAULT_ANNOTATION_STROKE_WIDTH);
  const [annFilled, setAnnFilled] = useState<boolean>(false);
  const [draftAnnotationPoints, setDraftAnnotationPoints] = useState<[number, number][]>([]);
  const [draftAnnotationAnchor, setDraftAnnotationAnchor] = useState<AnnotationAnchor | null>(null);

  // Multi-Sport-Pack & Drillbook-Equipment (Paket 4)
  const initialSurface = resolveSurface(play.diagram.surfaceId ?? play.surfaceId, play.diagram.format);
  const [activeSportPack, setActiveSportPack] = useState<SportPackId>(() =>
    resolveDefaultSportPack(initialSurface.id, bookType)
  );
  const [activeEquipmentKind, setActiveEquipmentKind] = useState<EquipmentKind | null>(null);

  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFormationPrompt, setShowFormationPrompt] = useState(false);
  const [newFormationName, setNewFormationName] = useState('');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const activeSurface = resolveSurface(diagram.surfaceId ?? play.surfaceId, diagram.format);
  const isFootballSurface = activeSurface.renderer === 'football';
  const isDefense = diagram.primarySide === 'defense';
  const isSpecialTeams = diagram.primarySide === 'special_teams';
  const isOffense = !isDefense;

  useEffect(() => {
    const resolvedSurf = resolveSurface(play.diagram.surfaceId ?? play.surfaceId, play.diagram.format);
    setName(play.name);
    setFormationName(play.formationName);
    setPlayType(play.playType ?? '');
    setTagsInput(play.tags.join(', '));
    setDiagram(
      play.diagram.surfaceId || resolvedSurf.renderer === 'football'
        ? play.diagram
        : { ...play.diagram, surfaceId: resolvedSurf.id }
    );
    setActiveSportPack(resolveDefaultSportPack(resolvedSurf.id, bookType));
    setActiveEquipmentKind(null);
    setHistoryPast([]);
    setHistoryFuture([]);
    setAssignments(play.assignments);
    setBlocks(resolveVisibleBlocks(play.blocks, effectiveLocale, { legacyNotes: play.notes }));
    setBlocksExplicit(Boolean(play.blocks && play.blocks.length > 0));
    setSelectedPlayerId(
      play.diagram.players.find((p) => p.side === play.diagram.primarySide)?.id ?? null
    );
    setSelectedAnnotationId(null);
    setSelectedJoint(null);
    setDrawingMode(false);
    setPanMode(false);
    setDrawingRouteKind('pass');
    setDraftWaypoints([]);
    setActiveAnnotationTool(null);
    setDraftAnnotationPoints([]);
    setDraftAnnotationAnchor(null);
    setBlockDirection('auto');
    setManCoverageTag('LOCK');
    setDirty(false);
    setFeedback(null);
    setErrorMsg(null);
    setShowFormationPrompt(false);
    setShowMoreMenu(false);
    setConfirmDelete(false);
  }, [play.id]);

  // Außerhalb-Klick schließt das Mehr-Menü
  useEffect(() => {
    if (!showMoreMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showMoreMenu]);

  // Sicherstellen, dass im Offense-/Defense-/Special-Teams-Kontext nur gültige Zeichenmodi aktiv sind
  useEffect(() => {
    if (diagram.primarySide === 'offense' && (drawingRouteKind === 'zone' || drawingRouteKind === 'man')) {
      setDrawingRouteKind('pass');
    } else if (
      diagram.primarySide === 'defense' &&
      (drawingRouteKind === 'block' || drawingRouteKind === 'motion')
    ) {
      setDrawingRouteKind('pass');
    } else if (isSpecialTeams && drawingRouteKind === 'man') {
      setDrawingRouteKind('pass');
    }
  }, [diagram.primarySide, isSpecialTeams, drawingRouteKind]);

  const formatDef = FORMATS[diagram.format] ?? FORMATS['11-man tackle'];
  const opposingSide = getOpposingPlayerSide(diagram.primarySide);
  const opposingFormationSide = getOpposingFormationSide(diagram.primarySide);

  const opposingFormations = useMemo(
    () => formations.filter((f) => f.format === diagram.format && f.side === opposingFormationSide),
    [formations, diagram.format, opposingFormationSide]
  );

  const selectedPlayer = useMemo(
    () => diagram.players.find((p) => p.id === selectedPlayerId) ?? null,
    [diagram.players, selectedPlayerId]
  );

  const selectedAnnotation = useMemo(
    () => (diagram.annotations ?? []).find((a) => a.id === selectedAnnotationId) ?? null,
    [diagram.annotations, selectedAnnotationId]
  );

  const canRemoveSelectedJoint = useMemo(() => {
    if (!selectedJoint) return false;
    if (selectedJoint.kind === 'annotation') {
      const ann = (diagram.annotations ?? []).find((a) => a.id === selectedJoint.targetId);
      if (!ann || !isPathAnnotation(ann) || ann.points.length <= 2) return false;
      if (selectedJoint.pointIndex === 0 && ann.anchor) return false;
      return selectedJoint.pointIndex >= 0 && selectedJoint.pointIndex < ann.points.length;
    }
    const player = diagram.players.find((p) => p.id === selectedJoint.targetId);
    if (selectedJoint.kind === 'playerMotion') {
      if (!player?.preSnapMotion || player.preSnapMotion.points.length <= 2) return false;
      return selectedJoint.pointIndex > 0 && selectedJoint.pointIndex < player.preSnapMotion.points.length;
    }
    if (!player?.route || player.route.points.length <= 2) return false;
    return selectedJoint.pointIndex > 0 && selectedJoint.pointIndex < player.route.points.length;
  }, [diagram.annotations, diagram.players, selectedJoint]);

  const selectedJointLabel = useMemo(() => {
    if (!selectedJoint) return null;
    if (selectedJoint.kind === 'annotation') {
      const ann = (diagram.annotations ?? []).find((a) => a.id === selectedJoint.targetId);
      if (!ann || !isPathAnnotation(ann)) return null;
      const base =
        ann.kind === 'tbar' ? 'T-Linie' : ann.kind === 'line' ? 'Linie' : 'Pfeil';
      return `${base} · Punkt #${selectedJoint.pointIndex + 1}`;
    }
    const player = diagram.players.find((p) => p.id === selectedJoint.targetId);
    if (!player) return null;
    if (selectedJoint.kind === 'playerMotion') {
      return `${player.label} · Motion #${selectedJoint.pointIndex}`;
    }
    const routeName = player.route?.name || 'Route';
    return `${player.label} · ${routeName} #${selectedJoint.pointIndex}`;
  }, [diagram.annotations, diagram.players, selectedJoint]);

  const hasAnchoredPlayerPaths = Boolean(
    selectedPlayer &&
      (diagram.annotations ?? []).some(
        (ann) => isPathAnnotation(ann) && ann.anchor?.kind === 'player' && ann.anchor.targetId === selectedPlayer.id
      )
  );
  const canClearSelectedAction = Boolean(
    selectedPlayer?.route || selectedPlayer?.preSnapMotion || hasAnchoredPlayerPaths || drawingMode
  );

  const primaryPlayers = useMemo(
    () => diagram.players.filter((p) => p.side === diagram.primarySide),
    [diagram.players, diagram.primarySide]
  );

  useEffect(() => {
    const activeDir = selectedPlayer?.route?.direction ?? selectedPlayer?.preSnapMotion?.direction;
    if (activeDir) {
      setBlockDirection(activeDir);
    }
    if (selectedPlayer?.route?.manTag) {
      setManCoverageTag(selectedPlayer.route.manTag);
    }
  }, [selectedPlayer?.id]);

  const markDirty = useCallback(() => {
    setDirty(true);
    setFeedback(null);
  }, []);

  /**
   * Aktualisiert das Diagramm inkl. Undo/Redo-Snapshot (max. 30 Schritte).
   */
  const commitDiagram = useCallback(
    (updater: (prev: PlayDiagram) => PlayDiagram) => {
      setDiagram((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY_STEPS - 1)), prev]);
        setHistoryFuture([]);
        return next;
      });
      markDirty();
    },
    [markDirty]
  );

  const handleUndo = useCallback(() => {
    if (readOnly || historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((past) => past.slice(0, -1));
    setHistoryFuture((future) => [diagram, ...future.slice(0, MAX_HISTORY_STEPS - 1)]);
    setDiagram(previous);
    setDrawingMode(false);
    setDraftWaypoints([]);
    setSelectedJoint(null);
    setDraftAnnotationAnchor(null);
    markDirty();
  }, [diagram, historyPast, markDirty, readOnly]);

  const handleRedo = useCallback(() => {
    if (readOnly || historyFuture.length === 0) return;
    const [next, ...rest] = historyFuture;
    setHistoryFuture(rest);
    setHistoryPast((past) => [...past.slice(-(MAX_HISTORY_STEPS - 1)), diagram]);
    setDiagram(next);
    setDrawingMode(false);
    setDraftWaypoints([]);
    setSelectedJoint(null);
    setDraftAnnotationAnchor(null);
    markDirty();
  }, [diagram, historyFuture, markDirty, readOnly]);

  const handleMovePlayer = (playerId: string, x: number, y: number) => {
    commitDiagram((prev) =>
      syncAnchoredAnnotations({
        ...prev,
        players: prev.players.map((p) => (p.id === playerId ? { ...p, x, y } : p)),
      })
    );
  };

  const handleRenamePlayerLabel = (playerId: string, newLabel: string) => {
    const clean = newLabel.toUpperCase().slice(0, 6);
    commitDiagram((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.id === playerId ? { ...p, label: clean } : p)),
    }));
  };

  const handleSetPlayerRotation = (playerId: string, rotation: number | undefined) => {
    if (readOnly) return;
    commitDiagram((prev) => ({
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
  };

  const handleAddOpposingDummy = () => {
    if (readOnly) return;
    const existingOpp = diagram.players.filter((p) => p.side === opposingSide);
    const nextIdx = existingOpp.length + 1;
    const ballShift = hashShiftYards(formatDef, diagram.ballHash);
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

    commitDiagram((prev) => ({
      ...prev,
      players: [...prev.players, newDummy],
    }));
    setSelectedPlayerId(newId);
    setDrawingMode(false);
    setDraftWaypoints([]);
    setSidebarTab('graphics');
  };

  const handleRemoveOpposingDummy = (playerId: string) => {
    if (readOnly) return;
    commitDiagram((prev) => {
      const remaining = prev.players
        .filter((p) => p.id !== playerId)
        .map((p) => {
          if (p.route?.targetPlayerId !== playerId) return p;
          const { targetPlayerId: _detached, ...restRoute } = p.route;
          return { ...p, route: restRoute };
        });
      const stillHasOpposing = remaining.some((p) => p.side === opposingSide);
      const nextAnnotations = cascadeDeletePlayerRouteBranches(prev.annotations, playerId) ?? [];
      const { annotations: _oldAnn, ...restPrev } = prev;
      return {
        ...restPrev,
        ...(stillHasOpposing ? {} : { opposingFormation: undefined }),
        players: remaining,
        ...(nextAnnotations.length > 0 ? { annotations: nextAnnotations } : {}),
      };
    });
    if (selectedJoint?.kind === 'playerRoute' && selectedJoint.targetId === playerId) {
      setSelectedJoint(null);
    }
    const fallbackPrimary = diagram.players.find((p) => p.side === diagram.primarySide)?.id ?? null;
    setSelectedPlayerId(fallbackPrimary);
  };

  const handleApplyRouteTemplate = (
    templateName: string,
    overrideOptions?: { direction?: BlockDirection; depthYards?: number }
  ) => {
    if (readOnly) return;
    const effectiveDir = overrideOptions?.direction ?? blockDirection;

    // Ausgewähltes Gelenk agiert exakt wie ein ausgewählter Spieler: Standard-Route zweigt direkt ab Gelenk ab
    if (selectedJoint) {
      const anchorPt = resolveAnchorPoint(diagram, selectedJoint);
      if (!anchorPt) return;
      const spec = createBranchFromTemplate(
        templateName,
        anchorPt[0],
        anchorPt[1],
        diagram.primarySide,
        {
          direction: effectiveDir,
          depthYards: overrideOptions?.depthYards,
          manTag: manCoverageTag,
        }
      );
      const created: DiagramAnnotation = {
        id: createAnnotationId('br'),
        kind: spec.kind,
        points: spec.points,
        anchor: selectedJoint,
        ...(spec.strokeStyle ? { strokeStyle: spec.strokeStyle } : {}),
        ...(spec.curved ? { curved: true } : {}),
      };
      commitDiagram((prev) => ({
        ...prev,
        annotations: [...(prev.annotations ?? []), created],
      }));
      setDrawingMode(false);
      setDraftWaypoints([]);
      return;
    }

    if (!selectedPlayer || selectedPlayer.side !== diagram.primarySide) return;
    const isMotionTemplate = FOOTBALL_ACTIONS[templateName]?.kind === 'motion';

    commitDiagram((prev) => {
      const nextPlayers = prev.players.map((p) => {
        if (p.id !== selectedPlayer.id) return p;

        if (isMotionTemplate) {
          const motion = createDiagramRoute(templateName, p.x, p.side, {
            direction: effectiveDir,
          });
          const keptRoute = p.route && p.route.kind !== 'motion' ? p.route : undefined;
          const { route: _old, ...base } = p;
          return {
            ...base,
            preSnapMotion: motion,
            ...(keptRoute ? { route: keptRoute } : {}),
          };
        }

        const effectiveMotion =
          p.preSnapMotion ?? (p.route?.kind === 'motion' ? p.route : undefined);
        const [originX] = getRouteOrigin({ x: p.x, y: p.y, preSnapMotion: effectiveMotion });

        const route = createDiagramRoute(templateName, originX, p.side, {
          direction: effectiveDir,
          depthYards: overrideOptions?.depthYards,
        });

        return {
          ...p,
          ...(effectiveMotion ? { preSnapMotion: effectiveMotion } : {}),
          route,
        };
      });

      if (isMotionTemplate) {
        const nextAnn =
          cascadeDeletePlayerRouteBranches(prev.annotations, selectedPlayer.id, 'playerMotion') ?? [];
        const { annotations: _oldAnn, ...restPrev } = prev;
        return syncAnchoredAnnotations({
          ...restPrev,
          players: nextPlayers,
          ...(nextAnn.length > 0 ? { annotations: nextAnn } : {}),
        });
      }
      const nextAnnotations = cascadeDeletePlayerRouteBranches(prev.annotations, selectedPlayer.id) ?? [];
      const { annotations: _oldAnn, ...restPrev } = prev;
      return {
        ...restPrev,
        players: nextPlayers,
        ...(nextAnnotations.length > 0 ? { annotations: nextAnnotations } : {}),
      };
    });
    const tplTag = FOOTBALL_ACTIONS[templateName]?.manTag;
    if (tplTag) {
      setManCoverageTag(tplTag);
    }
    setDrawingMode(false);
    setDraftWaypoints([]);
  };

  const handleChangeBlockDirection = (nextDir: BlockDirection) => {
    setBlockDirection(nextDir);
    if (readOnly || selectedJoint || !selectedPlayer || selectedPlayer.side !== diagram.primarySide) return;
    if (selectedPlayer.route?.name && FOOTBALL_ACTIONS[selectedPlayer.route.name]?.directional) {
      handleApplyRouteTemplate(selectedPlayer.route.name, { direction: nextDir });
    } else if (
      selectedPlayer.preSnapMotion?.name &&
      FOOTBALL_ACTIONS[selectedPlayer.preSnapMotion.name]?.directional
    ) {
      handleApplyRouteTemplate(selectedPlayer.preSnapMotion.name, { direction: nextDir });
    }
  };

  const handleChangeRouteDepth = (nextDepth: number) => {
    if (readOnly || selectedJoint || !selectedPlayer || selectedPlayer.side !== diagram.primarySide) return;
    const routeName = selectedPlayer.route?.name;
    if (!routeName || !ROUTES[routeName]) return;
    const clamped = clampRouteDepth(nextDepth);
    if (clamped === undefined) return;
    handleApplyRouteTemplate(routeName, { depthYards: clamped });
  };

  const handleClearMotionOnly = () => {
    if (!selectedPlayer || readOnly) return;
    commitDiagram((prev) => {
      const nextAnn =
        cascadeDeletePlayerRouteBranches(prev.annotations, selectedPlayer.id, 'playerMotion') ?? [];
      const { annotations: _oldAnn, ...restPrev } = prev;
      return syncAnchoredAnnotations({
        ...restPrev,
        players: prev.players.map((p) => {
          if (p.id !== selectedPlayer.id) return p;
          const { preSnapMotion: _removed, ...rest } = p;
          return rest;
        }),
        ...(nextAnn.length > 0 ? { annotations: nextAnn } : {}),
      });
    });
    if (selectedJoint?.kind === 'playerMotion' && selectedJoint.targetId === selectedPlayer.id) {
      setSelectedJoint(null);
    }
  };

  const handleClearPostSnapOnly = () => {
    if (!selectedPlayer || readOnly) return;
    commitDiagram((prev) => {
      const nextAnnotations = cascadeDeletePlayerRouteBranches(prev.annotations, selectedPlayer.id) ?? [];
      const { annotations: _oldAnn, ...restPrev } = prev;
      return {
        ...restPrev,
        players: prev.players.map((p) => {
          if (p.id !== selectedPlayer.id) return p;
          const { route: _removed, ...rest } = p;
          return rest;
        }),
        ...(nextAnnotations.length > 0 ? { annotations: nextAnnotations } : {}),
      };
    });
    if (selectedJoint?.kind === 'playerRoute' && selectedJoint.targetId === selectedPlayer.id) {
      setSelectedJoint(null);
    }
  };

  const handleClearRoute = () => {
    if (!selectedPlayer || readOnly) return;
    commitDiagram((prev) => {
      const nextAnnotations =
        cascadeDeletePlayerRouteBranches(prev.annotations, selectedPlayer.id, 'all') ?? [];
      const { annotations: _oldAnn, ...restPrev } = prev;
      return {
        ...restPrev,
        players: prev.players.map((p) => {
          if (p.id !== selectedPlayer.id) return p;
          const { route: _removedRoute, preSnapMotion: _removedMotion, ...rest } = p;
          return rest;
        }),
        ...(nextAnnotations.length > 0 ? { annotations: nextAnnotations } : {}),
      };
    });
    if (
      (selectedJoint?.kind === 'playerRoute' || selectedJoint?.kind === 'playerMotion') &&
      selectedJoint.targetId === selectedPlayer.id
    ) {
      setSelectedJoint(null);
    }
    setDrawingMode(false);
    setDraftWaypoints([]);
  };

  /** Startet nahtlos eine verankerte Abzweigung ab dem gewählten Gelenk (ohne Extra-Button). */
  const startBranchFromJoint = (
    joint: AnnotationAnchor,
    tool: 'arrow' | 'line' | 'tbar'
  ): boolean => {
    const anchorPt = resolveAnchorPoint(diagram, joint);
    if (!anchorPt) return false;
    setActiveAnnotationTool(tool);
    setDraftAnnotationPoints([anchorPt]);
    setDraftAnnotationAnchor(joint);
    setDrawingMode(false);
    setPanMode(false);
    setDraftWaypoints([]);
    setSelectedAnnotationId(null);
    return true;
  };

  const handleSelectGeneralTool = (tool: AnnotationKind | null) => {
    setActiveEquipmentKind(null);
    if (tool === 'arrow' || tool === 'line' || tool === 'tbar') {
      if (selectedJoint && startBranchFromJoint(selectedJoint, tool)) {
        return;
      }
      if (selectedPlayer) {
        const playerAnchor: AnnotationAnchor = {
          kind: 'player',
          targetId: selectedPlayer.id,
          pointIndex: 0,
        };
        setActiveAnnotationTool(tool);
        setDraftAnnotationPoints([[selectedPlayer.x, selectedPlayer.y]]);
        setDraftAnnotationAnchor(playerAnchor);
        setDrawingMode(false);
        setPanMode(false);
        setDraftWaypoints([]);
        setSelectedAnnotationId(null);
        return;
      }
    }
    setActiveAnnotationTool(tool);
    setDraftAnnotationPoints([]);
    setDraftAnnotationAnchor(null);
    if (tool) {
      setDrawingMode(false);
      setPanMode(false);
      setDraftWaypoints([]);
      setSelectedAnnotationId(null);
      setSelectedJoint(null);
    }
  };

  const handleSelectEquipment = (kind: EquipmentKind | null) => {
    setActiveEquipmentKind(kind);
    if (kind) {
      setActiveAnnotationTool(null);
      setDraftAnnotationPoints([]);
      setDraftAnnotationAnchor(null);
      setDrawingMode(false);
      setPanMode(false);
      setDraftWaypoints([]);
      setSelectedAnnotationId(null);
      setSelectedJoint(null);
    }
  };

  const handleChangeSurface = (nextSurfaceId: SurfaceId) => {
    if (readOnly) return;
    const targetSurf = SURFACES[nextSurfaceId];
    if (!targetSurf) return;
    commitDiagram((prev) => ({
      ...prev,
      surfaceId: nextSurfaceId,
      format: targetSurf.renderer === 'football' ? targetSurf.compatFormat : prev.format,
    }));
    setActiveSportPack(resolveDefaultSportPack(nextSurfaceId, bookType));
    setActiveEquipmentKind(null);
    setPanMode(false);
  };

  const handleAddBoardPlayer = (side: PlaySide) => {
    if (readOnly) return;
    const sameSideCount = diagram.players.filter((p) => p.side === side).length;
    const prefix = side === 'defense' ? 'G' : 'P';
    const label = `${prefix}${sameSideCount + 1}`;
    const offsetX = ((sameSideCount % 5) - 2) * 3;
    const offsetY = side === 'defense' ? -4 : 4;
    const newId = createAnnotationId('pl');
    const newPlayer: DiagramPlayer = {
      id: newId,
      label,
      assignmentKey: label,
      side,
      x: offsetX,
      y: offsetY,
    };
    commitDiagram((prev) => ({
      ...prev,
      players: [...prev.players, newPlayer],
    }));
    if (side === diagram.primarySide) {
      setAssignments((prev) => [...prev, { playerId: newId, position: label, text: '' }]);
    }
    setSelectedPlayerId(newId);
    setSelectedAnnotationId(null);
    setActiveEquipmentKind(null);
  };

  const handleRemoveBoardPlayer = (playerId: string) => {
    if (readOnly) return;
    commitDiagram((prev) => {
      const nextAnn = cascadeDeletePlayerRouteBranches(prev.annotations, playerId, 'all') ?? [];
      const { annotations: _oldAnn, ...restPrev } = prev;
      return {
        ...restPrev,
        players: prev.players.filter((p) => p.id !== playerId),
        ...(nextAnn.length > 0 ? { annotations: nextAnn } : {}),
      };
    });
    setAssignments((prev) => prev.filter((a) => a.playerId !== playerId));
    if (selectedPlayerId === playerId) {
      setSelectedPlayerId(null);
    }
    if (
      (selectedJoint?.kind === 'playerRoute' || selectedJoint?.kind === 'playerMotion') &&
      selectedJoint.targetId === playerId
    ) {
      setSelectedJoint(null);
    }
  };

  const handleApplySoccerFormation = (formationKey: string) => {
    if (readOnly) return;
    const def = SOCCER_FORMATIONS[formationKey];
    if (!def) return;
    const { players: nextPlayers, assignments: nextAssignments } = buildPlayersFromTuples(
      def.players,
      's'
    );
    commitDiagram((prev) => ({
      ...prev,
      primarySide: 'offense',
      players: nextPlayers,
    }));
    setFormationName(formationKey);
    setAssignments(nextAssignments);
    setSelectedPlayerId(nextPlayers[0]?.id ?? null);
    setSelectedAnnotationId(null);
    setSelectedJoint(null);
    markDirty();
  };

  const handleFinishGeneralPath = () => {
    if (
      !activeAnnotationTool ||
      (activeAnnotationTool !== 'arrow' &&
        activeAnnotationTool !== 'line' &&
        activeAnnotationTool !== 'tbar') ||
      draftAnnotationPoints.length < 2
    ) {
      setDraftAnnotationPoints([]);
      setDraftAnnotationAnchor(null);
      return;
    }
    const id = createAnnotationId('ann');
    const created: DiagramAnnotation = {
      id,
      kind: activeAnnotationTool,
      points: draftAnnotationPoints,
      ...(draftAnnotationAnchor ? { anchor: draftAnnotationAnchor } : {}),
      ...(annStrokeStyle !== 'solid' ? { strokeStyle: annStrokeStyle } : {}),
      ...(annColor !== DEFAULT_ANNOTATION_COLOR ? { color: annColor } : {}),
      ...(annStrokeWidth !== DEFAULT_ANNOTATION_STROKE_WIDTH ? { strokeWidth: annStrokeWidth } : {}),
    };
    commitDiagram((prev) => ({
      ...prev,
      annotations: [...(prev.annotations ?? []), created],
    }));
    setDraftAnnotationPoints([]);
    setDraftAnnotationAnchor(null);
    setSelectedJoint(null);
    setSelectedAnnotationId(id);
    setSelectedPlayerId(null);
    setActiveAnnotationTool(null);
  };

  const handleMoveAnnotation = (annotationId: string, deltaX: number, deltaY: number) => {
    if (readOnly) return;
    setDiagram((prev) =>
      syncAnchoredAnnotations({
        ...prev,
        annotations: (prev.annotations ?? []).map((ann): DiagramAnnotation => {
          if (ann.id !== annotationId) return ann;
          if (isPathAnnotation(ann)) {
            return {
              ...ann,
              points: ann.points.map(([px, py]) => [
                Math.round((px + deltaX) * 2) / 2,
                Math.round((py + deltaY) * 2) / 2,
              ]),
            };
          }
          return {
            ...ann,
            x: Math.round((ann.x + deltaX) * 2) / 2,
            y: Math.round((ann.y + deltaY) * 2) / 2,
          };
        }),
      })
    );
    markDirty();
  };

  const handleResizeShapeAnnotation = (annotationId: string, patch: ShapeResizePatch) => {
    if (readOnly) return;
    setDiagram((prev) => ({
      ...prev,
      annotations: (prev.annotations ?? []).map((ann): DiagramAnnotation => {
        if (
          ann.id !== annotationId ||
          (ann.kind !== 'rect' && ann.kind !== 'triangle' && ann.kind !== 'ellipse')
        ) {
          return ann;
        }
        return {
          ...ann,
          x: patch.x,
          y: patch.y,
          width: patch.width,
          height: patch.height,
        };
      }),
    }));
    markDirty();
  };

  const handleMoveAnnotationPoint = (
    annotationId: string,
    pointIndex: number,
    yardX: number,
    yardY: number
  ) => {
    if (readOnly) return;
    setDiagram((prev) =>
      syncAnchoredAnnotations({
        ...prev,
        annotations: (prev.annotations ?? []).map((ann): DiagramAnnotation => {
          if (ann.id !== annotationId || !isPathAnnotation(ann)) return ann;
          if (pointIndex < 0 || pointIndex >= ann.points.length) return ann;
          if (pointIndex === 0 && ann.anchor) return ann;
          const nextPts = ann.points.map((pt, idx): [number, number] =>
            idx === pointIndex ? [yardX, yardY] : pt
          );
          return { ...ann, points: nextPts };
        }),
      })
    );
    markDirty();
  };

  const handleInsertAnnotationPoint = (annotationId: string, yardX: number, yardY: number) => {
    if (readOnly) return;
    let createdIndex: number | null = null;
    commitDiagram((prev) => {
      const target = (prev.annotations ?? []).find((a) => a.id === annotationId);
      if (!target || !isPathAnnotation(target)) return prev;
      const inserted = insertPointOnPolyline(target.points, [yardX, yardY]);
      if (!inserted || inserted.insertedIndex < 0) return prev;
      const { points: nextPts, insertedIndex } = inserted;
      createdIndex = insertedIndex;
      const withInserted = (prev.annotations ?? []).map((ann): DiagramAnnotation =>
        ann.id === annotationId && isPathAnnotation(ann) ? { ...ann, points: nextPts } : ann
      );
      const adjusted = adjustAnchorsForPointInsert(
        withInserted,
        'annotation',
        annotationId,
        insertedIndex
      );
      return syncAnchoredAnnotations({ ...prev, annotations: adjusted });
    });
    if (createdIndex !== null) {
      setSelectedAnnotationId(annotationId);
      setSelectedPlayerId(null);
      setSelectedJoint({ kind: 'annotation', targetId: annotationId, pointIndex: createdIndex });
    }
  };

  const handleMovePlayerRoutePoint = (
    playerId: string,
    pointIndex: number,
    relX: number,
    relY: number
  ) => {
    if (readOnly) return;
    setDiagram((prev) =>
      syncAnchoredAnnotations({
        ...prev,
        players: prev.players.map((p) => {
          if (p.id !== playerId || !p.route) return p;
          if (pointIndex <= 0 || pointIndex >= p.route.points.length) return p;
          const nextPts = p.route.points.map((pt, idx): [number, number] =>
            idx === pointIndex ? [relX, relY] : pt
          );
          return {
            ...p,
            route: {
              ...p.route,
              points: nextPts,
            },
          };
        }),
      })
    );
    markDirty();
  };

  const handleInsertPlayerRoutePoint = (playerId: string, relX: number, relY: number) => {
    if (readOnly) return;
    let createdIndex: number | null = null;
    commitDiagram((prev) => {
      const target = prev.players.find((p) => p.id === playerId);
      if (!target?.route) return prev;
      const inserted = insertPointOnPolyline(target.route.points, [relX, relY]);
      if (!inserted || inserted.insertedIndex <= 0) return prev;
      const { points: nextPts, insertedIndex } = inserted;
      createdIndex = insertedIndex;
      const nextPlayers = prev.players.map((p) =>
        p.id === playerId && p.route ? { ...p, route: { ...p.route, points: nextPts } } : p
      );
      const adjusted =
        adjustAnchorsForPointInsert(prev.annotations, 'playerRoute', playerId, insertedIndex) ?? [];
      return syncAnchoredAnnotations({
        ...prev,
        players: nextPlayers,
        ...(adjusted.length > 0 ? { annotations: adjusted } : {}),
      });
    });
    if (createdIndex !== null) {
      setSelectedPlayerId(playerId);
      setSelectedAnnotationId(null);
      setSelectedJoint({ kind: 'playerRoute', targetId: playerId, pointIndex: createdIndex });
    }
  };

  const handleMovePlayerMotionPoint = (
    playerId: string,
    pointIndex: number,
    relX: number,
    relY: number
  ) => {
    if (readOnly) return;
    setDiagram((prev) =>
      syncAnchoredAnnotations({
        ...prev,
        players: prev.players.map((p) => {
          if (p.id !== playerId || !p.preSnapMotion) return p;
          if (pointIndex <= 0 || pointIndex >= p.preSnapMotion.points.length) return p;
          const nextPts = p.preSnapMotion.points.map((pt, idx): [number, number] =>
            idx === pointIndex ? [relX, relY] : pt
          );
          return {
            ...p,
            preSnapMotion: {
              ...p.preSnapMotion,
              points: nextPts,
            },
          };
        }),
      })
    );
    markDirty();
  };

  const handleInsertPlayerMotionPoint = (playerId: string, relX: number, relY: number) => {
    if (readOnly) return;
    let createdIndex: number | null = null;
    commitDiagram((prev) => {
      const target = prev.players.find((p) => p.id === playerId);
      if (!target?.preSnapMotion) return prev;
      const inserted = insertPointOnPolyline(target.preSnapMotion.points, [relX, relY]);
      if (!inserted || inserted.insertedIndex <= 0) return prev;
      const { points: nextPts, insertedIndex } = inserted;
      createdIndex = insertedIndex;
      const nextPlayers = prev.players.map((p) =>
        p.id === playerId && p.preSnapMotion
          ? { ...p, preSnapMotion: { ...p.preSnapMotion, points: nextPts } }
          : p
      );
      const adjusted =
        adjustAnchorsForPointInsert(prev.annotations, 'playerMotion', playerId, insertedIndex) ?? [];
      return syncAnchoredAnnotations({
        ...prev,
        players: nextPlayers,
        ...(adjusted.length > 0 ? { annotations: adjusted } : {}),
      });
    });
    if (createdIndex !== null) {
      setSelectedPlayerId(playerId);
      setSelectedAnnotationId(null);
      setSelectedJoint({ kind: 'playerMotion', targetId: playerId, pointIndex: createdIndex });
    }
  };

  const handleRemoveSelectedJoint = () => {
    if (readOnly || !selectedJoint || !canRemoveSelectedJoint) return;
    commitDiagram((prev) => {
      if (selectedJoint.kind === 'annotation') {
        const withRemoved = (prev.annotations ?? []).map((ann): DiagramAnnotation => {
          if (ann.id !== selectedJoint.targetId || !isPathAnnotation(ann)) return ann;
          return {
            ...ann,
            points: ann.points.filter((_, idx) => idx !== selectedJoint.pointIndex),
          };
        });
        const adjusted = adjustAnchorsForPointRemove(
          withRemoved,
          'annotation',
          selectedJoint.targetId,
          selectedJoint.pointIndex
        );
        return syncAnchoredAnnotations({ ...prev, annotations: adjusted });
      }

      if (selectedJoint.kind === 'playerMotion') {
        const nextPlayers = prev.players.map((p) => {
          if (p.id !== selectedJoint.targetId || !p.preSnapMotion) return p;
          return {
            ...p,
            preSnapMotion: {
              ...p.preSnapMotion,
              points: p.preSnapMotion.points.filter((_, idx) => idx !== selectedJoint.pointIndex),
            },
          };
        });
        const adjusted =
          adjustAnchorsForPointRemove(
            prev.annotations,
            'playerMotion',
            selectedJoint.targetId,
            selectedJoint.pointIndex
          ) ?? [];
        const { annotations: _oldAnn, ...restPrev } = prev;
        return syncAnchoredAnnotations({
          ...restPrev,
          players: nextPlayers,
          ...(adjusted.length > 0 ? { annotations: adjusted } : {}),
        });
      }

      const nextPlayers = prev.players.map((p) => {
        if (p.id !== selectedJoint.targetId || !p.route) return p;
        return {
          ...p,
          route: {
            ...p.route,
            points: p.route.points.filter((_, idx) => idx !== selectedJoint.pointIndex),
          },
        };
      });
      const adjusted =
        adjustAnchorsForPointRemove(
          prev.annotations,
          'playerRoute',
          selectedJoint.targetId,
          selectedJoint.pointIndex
        ) ?? [];
      const { annotations: _oldAnn, ...restPrev } = prev;
      return syncAnchoredAnnotations({
        ...restPrev,
        players: nextPlayers,
        ...(adjusted.length > 0 ? { annotations: adjusted } : {}),
      });
    });
    setSelectedJoint(null);
  };

  const handleUpdateAnnotation = (
    annotationId: string,
    updater: (ann: DiagramAnnotation) => DiagramAnnotation
  ) => {
    if (readOnly) return;
    commitDiagram((prev) => ({
      ...prev,
      annotations: (prev.annotations ?? []).map((ann) =>
        ann.id === annotationId ? updater(ann) : ann
      ),
    }));
  };

  const handleDeleteAnnotation = (annotationId: string) => {
    if (readOnly) return;
    commitDiagram((prev) => {
      const next = cascadeDeleteAnnotations(prev.annotations, [annotationId]) ?? [];
      const { annotations: _old, ...rest } = prev;
      return next.length > 0 ? { ...rest, annotations: next } : rest;
    });
    if (selectedAnnotationId === annotationId) {
      setSelectedAnnotationId(null);
    }
    if (selectedJoint?.kind === 'annotation') {
      const remaining = cascadeDeleteAnnotations(diagram.annotations, [annotationId]) ?? [];
      if (!remaining.some((a) => a.id === selectedJoint.targetId)) {
        setSelectedJoint(null);
      }
    }
  };

  // Tastenkürzel: Entf (Löschen), Escape, Strg/Cmd+Z & Strg/Cmd+Shift+Z / Strg+Y außerhalb von Eingabefeldern
  useEffect(() => {
    if (readOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Enter') {
        if (
          activeAnnotationTool &&
          (activeAnnotationTool === 'arrow' ||
            activeAnnotationTool === 'line' ||
            activeAnnotationTool === 'tbar') &&
          draftAnnotationPoints.length >= 2
        ) {
          e.preventDefault();
          handleFinishGeneralPath();
          return;
        }
        if (drawingMode && draftWaypoints.length > 0) {
          e.preventDefault();
          handleFinishCustomRoute();
          return;
        }
      }
      if (e.key === 'Escape') {
        if (drawingMode || panMode || activeAnnotationTool || activeEquipmentKind || selectedJoint) {
          e.preventDefault();
          setDrawingMode(false);
          setDraftWaypoints([]);
          setPanMode(false);
          setActiveAnnotationTool(null);
          setActiveEquipmentKind(null);
          setDraftAnnotationPoints([]);
          setDraftAnnotationAnchor(null);
          setSelectedJoint(null);
        }
        return;
      }
      if (e.key === 'Delete') {
        if (selectedJoint && canRemoveSelectedJoint) {
          e.preventDefault();
          handleRemoveSelectedJoint();
          return;
        }
        if (selectedAnnotationId) {
          e.preventDefault();
          handleDeleteAnnotation(selectedAnnotationId);
          return;
        }
        if (selectedPlayer && selectedPlayer.side !== diagram.primarySide) {
          e.preventDefault();
          handleRemoveOpposingDummy(selectedPlayer.id);
          return;
        }
        if (selectedPlayer && canClearSelectedAction) {
          e.preventDefault();
          handleClearRoute();
          return;
        }
        if (selectedPlayer && !isFootballSurface) {
          e.preventDefault();
          handleRemoveBoardPlayer(selectedPlayer.id);
          return;
        }
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (historyPast.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
        if (historyFuture.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeAnnotationTool,
    activeEquipmentKind,
    annColor,
    annStrokeStyle,
    annStrokeWidth,
    canClearSelectedAction,
    canRemoveSelectedJoint,
    diagram,
    draftAnnotationAnchor,
    draftAnnotationPoints,
    draftWaypoints,
    drawingMode,
    drawingRouteKind,
    handleRedo,
    handleUndo,
    historyFuture.length,
    historyPast.length,
    isFootballSurface,
    panMode,
    readOnly,
    selectedAnnotationId,
    selectedJoint,
    selectedPlayer,
  ]);

  const handleFieldClickWaypoint = (yardX: number, yardY: number) => {
    if (readOnly) return;

    if (activeEquipmentKind) {
      const spec = DRILL_EQUIPMENT_ITEMS.find((i) => i.kind === activeEquipmentKind);
      const id = createAnnotationId('eq');
      const created: EquipmentAnnotation = {
        id,
        kind: 'equipment',
        equipment: activeEquipmentKind,
        x: yardX,
        y: yardY,
        ...(spec?.defaultColor ? { color: spec.defaultColor } : {}),
      };
      commitDiagram((prev) => ({
        ...prev,
        annotations: [...(prev.annotations ?? []), created],
      }));
      setSelectedAnnotationId(id);
      setSelectedPlayerId(null);
      return;
    }

    if (activeAnnotationTool) {
      if (
        activeAnnotationTool === 'arrow' ||
        activeAnnotationTool === 'line' ||
        activeAnnotationTool === 'tbar'
      ) {
        setDraftAnnotationPoints((prev) => [...prev, [yardX, yardY]]);
        return;
      }

      const id = createAnnotationId('ann');
      let created: DiagramAnnotation;
      if (activeAnnotationTool === 'text') {
        created = {
          id,
          kind: 'text',
          x: yardX,
          y: yardY,
          text: effectiveLocale === 'en' ? 'Label' : 'Hinweis',
          ...(annColor !== DEFAULT_ANNOTATION_COLOR ? { color: annColor } : {}),
        };
      } else if (activeAnnotationTool === 'badge') {
        created = {
          id,
          kind: 'badge',
          x: yardX,
          y: yardY,
          number: nextBadgeNumber(diagram.annotations),
          ...(annColor !== DEFAULT_ANNOTATION_COLOR ? { color: annColor } : {}),
        };
      } else if (activeAnnotationTool === 'equipment') {
        return;
      } else {
        created = {
          id,
          kind: activeAnnotationTool,
          x: yardX,
          y: yardY,
          width: 6,
          height: 4,
          ...(annStrokeStyle !== 'solid' ? { strokeStyle: annStrokeStyle } : {}),
          ...(annColor !== DEFAULT_ANNOTATION_COLOR ? { color: annColor } : {}),
          ...(annStrokeWidth !== DEFAULT_ANNOTATION_STROKE_WIDTH
            ? { strokeWidth: annStrokeWidth }
            : {}),
          ...(annFilled ? { filled: true } : {}),
        };
      }

      commitDiagram((prev) => ({
        ...prev,
        annotations: [...(prev.annotations ?? []), created],
      }));
      setSelectedAnnotationId(id);
      setSelectedPlayerId(null);
      // Nummerierungs-Badges bleiben aktiv zum schnellen Durchnummerieren (1, 2, 3…)
      if (activeAnnotationTool !== 'badge') {
        setActiveAnnotationTool(null);
      }
      return;
    }

    if (!drawingMode || (!selectedPlayer && !selectedJoint)) return;
    setDraftWaypoints((prev) => [...prev, [yardX, yardY]]);
  };

  const handleFinishCustomRoute = () => {
    if (draftWaypoints.length === 0) {
      setDrawingMode(false);
      setDraftWaypoints([]);
      return;
    }

    // Normales Zeichnen ab gewähltem Gelenk -> verankerte Abzweigung (exakt wie ab Spieler)
    if (selectedJoint) {
      const anchorPt = resolveAnchorPoint(diagram, selectedJoint);
      if (anchorPt) {
        const branchId = createAnnotationId('br');
        const branchKind = drawingRouteKind === 'block' ? 'tbar' : 'arrow';
        const branchStyle: AnnotationStrokeStyle | undefined =
          drawingRouteKind === 'motion' ||
          drawingRouteKind === 'man' ||
          drawingRouteKind === 'zone'
            ? 'dashed'
            : undefined;
        const created: DiagramAnnotation = {
          id: branchId,
          kind: branchKind,
          points: [anchorPt, ...draftWaypoints],
          anchor: selectedJoint,
          ...(branchStyle ? { strokeStyle: branchStyle } : {}),
        };
        commitDiagram((prev) => ({
          ...prev,
          annotations: [...(prev.annotations ?? []), created],
        }));
        setSelectedAnnotationId(branchId);
        setSelectedPlayerId(null);
        setSelectedJoint(null);
      }
      setDrawingMode(false);
      setDraftWaypoints([]);
      return;
    }

    if (!selectedPlayer) {
      setDrawingMode(false);
      setDraftWaypoints([]);
      return;
    }

    if (drawingRouteKind === 'motion') {
      const motionPoints: [number, number][] = [
        [0, 0],
        ...draftWaypoints.map(([wx, wy]): [number, number] => [
          Math.round((wx - selectedPlayer.x) * 10) / 10,
          Math.round((wy - selectedPlayer.y) * 10) / 10,
        ]),
      ];
      commitDiagram((prev) =>
        syncAnchoredAnnotations({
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
              },
              ...(keptRoute ? { route: keptRoute } : {}),
            };
          }),
        })
      );
    } else {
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

      commitDiagram((prev) => {
        const nextAnnotations =
          cascadeDeletePlayerRouteBranches(prev.annotations, selectedPlayer.id) ?? [];
        const { annotations: _oldAnn, ...restPrev } = prev;
        return {
          ...restPrev,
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
                  },
                }
              : p
          ),
          ...(nextAnnotations.length > 0 ? { annotations: nextAnnotations } : {}),
        };
      });
    }

    setDrawingMode(false);
    setDraftWaypoints([]);
  };

  const handleUpdateZone = (playerId: string, patch: ZoneUpdatePatch) => {
    if (readOnly) return;
    commitDiagram((prev) => ({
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
            ? Math.max(
                MIN_ZONE_RADIUS,
                Math.min(MAX_ZONE_RADIUS_X, Math.round(patch.zoneRadius * 2) / 2)
              )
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
  };

  const handleLinkManTarget = (targetPlayerId: string) => {
    if (readOnly || !selectedPlayer || selectedPlayer.side !== diagram.primarySide) return;
    const target = diagram.players.find((p) => p.id === targetPlayerId);
    if (!target || target.side === selectedPlayer.side) return;
    const [originX, originY] = getRouteOrigin(selectedPlayer);
    const dx = Math.round((target.x - originX) * 10) / 10;
    const dy = Math.round((target.y - originY) * 10) / 10;

    commitDiagram((prev) => ({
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
              },
            }
          : p
      ),
    }));
    setDrawingMode(false);
    setDraftWaypoints([]);
  };

  const handleChangeManTag = (nextTag: ManCoverageTag) => {
    setManCoverageTag(nextTag);
    if (readOnly || !selectedPlayer || selectedPlayer.route?.kind !== 'man') return;
    commitDiagram((prev) => ({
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
  };

  const handleChangeFieldZone = (nextZone: FieldZoneMode) => {
    if (readOnly) return;
    const len = formatDef.fieldLengthYards;
    const nextLos =
      nextZone === 'goalline'
        ? len - 3
        : nextZone === 'redzone'
          ? len - (len === 50 ? 10 : 15)
          : getDefaultLosYardLine(diagram.format);
    commitDiagram((prev) => ({
      ...prev,
      fieldZone: nextZone === 'open' ? undefined : nextZone,
      yardLine: nextZone === 'open' ? undefined : len - nextLos,
      losYardLine: nextLos,
      viewOffsetY: undefined,
    }));
  };

  const handleChangeLosYardLine = (nextLosRaw: number) => {
    if (readOnly) return;
    const clamped = clampLosYardLine(nextLosRaw, diagram.format);
    if (clamped === undefined) return;
    const len = formatDef.fieldLengthYards;
    const distToOpp = len - clamped;
    const inferredZone: FieldZoneMode | undefined =
      distToOpp <= 5 ? 'goalline' : distToOpp <= 20 ? 'redzone' : undefined;
    commitDiagram((prev) => ({
      ...prev,
      losYardLine: clamped,
      fieldZone: inferredZone,
      yardLine: inferredZone ? distToOpp : undefined,
      viewOffsetY: undefined,
    }));
  };

  const handleChangeHash = (newHash: BallHash) => {
    if (readOnly || newHash === diagram.ballHash) return;
    const oldShift = hashShiftYards(formatDef, diagram.ballHash);
    const newShift = hashShiftYards(formatDef, newHash);

    const shiftSide = (sidePlayers: DiagramPlayer[], side: PlaySide): DiagramPlayer[] => {
      const tuples: PlayerTuple[] = sidePlayers.map((p) => [
        p.label,
        p.x - oldShift,
        side === 'defense' ? -p.y : p.y,
      ]);
      const shifted = newShift !== 0 ? onHash(tuples, formatDef, newShift) : tuples;
      return sidePlayers.map((p, i) => ({
        ...p,
        x: shifted[i][1],
      }));
    };

    const allSides: PlaySide[] = ['offense', 'special_teams', 'defense'];
    const shiftedPlayers = allSides.flatMap((side) =>
      shiftSide(
        diagram.players.filter((p) => p.side === side),
        side
      )
    );

    commitDiagram((prev) => ({
      ...prev,
      ballHash: newHash,
      players: shiftedPlayers,
    }));
  };

  const handleToggleOpposingFormation = (oppName: string) => {
    if (readOnly) return;
    const keptPrimary = diagram.players.filter((p) => p.side === diagram.primarySide);
    if (!oppName) {
      commitDiagram((prev) => ({
        ...prev,
        opposingFormation: undefined,
        players: keptPrimary,
      }));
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
      y: opposingSide === 'defense' ? -depth : depth,
    }));

    commitDiagram((prev) => ({
      ...prev,
      opposingFormation: oppName,
      players: [...keptPrimary, ...oppPlayers],
    }));
  };

  const handleMirrorInPlace = () => {
    if (readOnly) return;
    commitDiagram((prev) => mirrorDiagram(prev));
    setName((prev) => mirroredName(prev));
    setFormationName((prev) => swapSides(prev));
    setAssignments((prev) => mirrorAssignments(prev));
    setBlocks((prev) => mirrorBlocks(prev));
  };

  const handleToggleFlipVertical = () => {
    if (readOnly) return;
    commitDiagram((prev) => ({
      ...prev,
      flipVertical: prev.flipVertical ? undefined : true,
      viewOffsetY: prev.viewOffsetY ? -prev.viewOffsetY : undefined,
    }));
    setShowMoreMenu(false);
  };

  const handlePanView = (nextOffsetY: number) => {
    if (readOnly) return;
    const vp = computeFieldViewport(diagram);
    const clamped =
      Math.max(vp.minViewOffsetY, Math.min(vp.maxViewOffsetY, Math.round(nextOffsetY * 2) / 2)) + 0;
    setDiagram((prev) => ({
      ...prev,
      viewOffsetY: clamped === 0 ? undefined : clamped,
    }));
    markDirty();
  };

  const handleChangeFieldSpan = (nextSpanYards: number) => {
    if (readOnly) return;
    const clamped = clampFieldSpanYards(nextSpanYards, diagram.format);
    commitDiagram((prev) => ({
      ...prev,
      fieldSpanYards: clamped === DEFAULT_FIELD_SPAN_YARDS ? undefined : clamped,
      viewOffsetY: undefined,
    }));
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
      const syncedDiagram: PlayDiagram = { ...diagram, surfaceId: activeSurface.id };
      await onSave({
        name: name.trim() || play.name,
        formationName: formationName.trim() || play.formationName,
        playType: normalizePlayType(playType),
        ballHash: diagram.ballHash,
        tags: parseTags(tagsInput),
        diagram: syncedDiagram,
        // Sobald Textmodule explizit gespeichert werden, ersetzt der Freitext-Block das alte Legacy-Feld
        notes: blocksExplicit ? '' : play.notes,
        assignments,
        blocks: blocksExplicit ? blocks : play.blocks,
        surfaceId: activeSurface.id,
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
      setFeedback(`Formation „${newFormationName.trim()}“ gespeichert.`);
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
    diagram: { ...diagram, surfaceId: activeSurface.id },
    surfaceId: activeSurface.id,
    notes: blocksExplicit ? '' : play.notes,
    assignments,
    blocks: blocksExplicit ? blocks : play.blocks,
  };

  const draftAnnotationPreview: DraftAnnotationPreview | null =
    activeAnnotationTool &&
    (activeAnnotationTool === 'arrow' ||
      activeAnnotationTool === 'line' ||
      activeAnnotationTool === 'tbar') &&
    draftAnnotationPoints.length > 0
      ? {
          kind: activeAnnotationTool,
          strokeStyle: annStrokeStyle,
          color: annColor,
          strokeWidth: annStrokeWidth,
          points: draftAnnotationPoints,
          anchor: draftAnnotationAnchor,
        }
      : null;

  // Nur Spezial-Zeichenmodi, die nicht durch Pfeil/Linie/T-Linie oben abgedeckt sind
  const drawModeOptions: DrawModeOption[] = isSpecialTeams
    ? [{ kind: 'zone', label: 'Zone', ctaLabel: t('startDrawingZone') }]
    : isOffense
      ? []
      : [
          { kind: 'zone', label: 'Zone', ctaLabel: t('startDrawingZone') },
          { kind: 'man', label: 'Man', ctaLabel: t('startDrawingMan') },
        ];

  const fieldGeom = resolveFieldGeometry(diagram);
  const fieldViewport = computeFieldViewport(diagram);
  const activeFieldSpan = fieldViewport.fieldSpanYards;
  const totalFieldLen = getTotalFieldLengthYards(diagram.format);
  const spanPresets = getFieldSpanPresets(diagram.format);
  const activeFieldZone: FieldZoneMode =
    fieldGeom.distanceToOppGoal <= 5
      ? 'goalline'
      : fieldGeom.distanceToOppGoal <= 20
        ? 'redzone'
        : 'open';
  const losSelectOptions = useMemo(() => {
    const len = formatDef.fieldLengthYards;
    const list: number[] = [];
    for (let yd = 1; yd < len; yd += 1) {
      if (yd <= 5 || yd >= len - 5 || yd % 5 === 0 || yd === fieldGeom.losYardLine) {
        list.push(yd);
      }
    }
    return list;
  }, [formatDef.fieldLengthYards, fieldGeom.losYardLine]);
  const draftAnchorOriginLabel = draftAnnotationAnchor
    ? draftAnnotationAnchor.kind === 'player'
      ? diagram.players.find((p) => p.id === draftAnnotationAnchor.targetId)?.label ?? 'Spieler'
      : selectedJointLabel ?? 'Gelenk'
    : null;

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

  const playTypePresets = getPlayTypeOptions(diagram.primarySide, unit);

  return (
    <div className="space-y-3">
      {/* Aufgeräumte Editor-Aktionsleiste (orientiert am Mockup) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-sl-border pb-3">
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
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-sl-muted">
              <span>{effectiveLocale === 'en' ? activeSurface.labelEn : activeSurface.labelDe}</span>
              {isFootballSurface && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isSpecialTeams ? t('specialTeams') : isDefense ? t('defense') : t('offense')}
                  </span>
                </>
              )}
              {formationName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formationName}</span>
                </>
              )}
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onPresent && (
            <button
              type="button"
              onClick={() => onPresent(activePlaySnapshot)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
            >
              <Presentation className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('presentButton')}</span>
            </button>
          )}

          <TransferMenu
            context={transferContext}
            t={t}
            onAction={(action) => onTransferAction(action, activePlaySnapshot)}
          />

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
                onClick={() => {
                  setNewFormationName(formationName);
                  setShowFormationPrompt((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('saveAsFormation')}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveClick()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {dirty || saving ? (
                  <Save className="h-3.5 w-3.5" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                {saving ? t('saving') : dirty ? t('savePlay') : feedback ?? t('saved')}
              </button>
            </>
          )}

          {/* Kompaktes Überlauf-Menü für Sekundäraktionen */}
          {!readOnly && (
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu((prev) => !prev);
                  setConfirmDelete(false);
                }}
                aria-label={t('moreActions')}
                title={t('moreActions')}
                className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-surface p-1.5 text-sl-muted hover:bg-sl-elevated hover:text-sl-primary transition-colors"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {showMoreMenu && (
                <div className="absolute right-0 mt-1.5 z-30 w-56 rounded-xl border border-sl-border bg-sl-surface p-1.5 shadow-lg space-y-0.5">
                  <button
                    type="button"
                    onClick={handleToggleFlipVertical}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-sl-primary hover:bg-sl-elevated transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FlipVertical2 className="h-3.5 w-3.5 text-sl-muted" />
                      {t('flipVertical')}
                    </span>
                    {diagram.flipVertical && (
                      <Check className="h-3.5 w-3.5 text-sl-heading" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      void onMirrorCopy();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-sl-primary hover:bg-sl-elevated transition-colors"
                  >
                    <Copy className="h-3.5 w-3.5 text-sl-muted" />
                    {t('mirrorCopy')}
                  </button>

                  <div className="my-1 border-t border-sl-border" />

                  {confirmDelete ? (
                    <div className="p-2 space-y-2">
                      <p className="text-xs text-sl-danger-text">{t('confirmDelete')}</p>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-md border border-sl-border px-2 py-1 text-xs text-sl-muted hover:text-sl-primary"
                        >
                          {t('cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            void onDelete();
                          }}
                          className="rounded-md bg-sl-danger px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          {t('deletePlay')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-sl-danger-text hover:bg-sl-elevated transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t('deletePlay')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Kompakte Inline-Eingabe für "Als Formation speichern" */}
      {showFormationPrompt && !readOnly && (
        <form
          onSubmit={handleSaveCustomFormation}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-sl-border bg-sl-surface px-3.5 py-2.5"
        >
          <span className="text-xs font-medium text-sl-heading whitespace-nowrap">
            {t('saveAsFormation')}:
          </span>
          <input
            type="text"
            value={newFormationName}
            onChange={(e) => setNewFormationName(e.target.value)}
            placeholder="z. B. Bunch Wing Right"
            className="flex-1 min-w-[180px] rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
            required
          />
          <button
            type="button"
            onClick={() => setShowFormationPrompt(false)}
            className="rounded-lg border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            className="rounded-lg bg-sl-accent px-3.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
          >
            {t('savePlay')}
          </button>
        </form>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2 text-xs text-sl-danger-text">
          {errorMsg}
        </div>
      )}

      {/* 2-Spalten-Hauptlayout ab md (768px): Schmale rechte Sidebar auch auf kleineren Bildschirmen neben dem Feld */}
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] lg:grid-cols-[minmax(0,1fr)_265px] xl:grid-cols-[minmax(0,1fr)_295px] gap-3 items-start">
        {/* Linke Spalte */}
        <div className="space-y-3 min-w-0">
          {/* 1. Kompakte Feld-Toolbar: Surface-Switcher + sportartspezifische Feld-Optionen */}
          <div className="rounded-xl border border-sl-border bg-sl-surface px-3 py-2 space-y-2">
            {isFootballSurface ? (
              <>
                {/* Zeile 1: Ball-Hash, Feld-Zone, reale LOS-Yardline, Feld-Tiefe/Zoom & Pan */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Ball-Hash */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-sl-muted">{t('ballHash')}</span>
                    <div className="inline-flex rounded-lg bg-sl-canvas p-0.5 border border-sl-border">
                      {(['left', 'middle', 'right'] as const).map((h) => {
                        const label =
                          h === 'left'
                            ? t('hashLeft')
                            : h === 'right'
                              ? t('hashRight')
                              : t('hashMiddle');
                        const disabled = readOnly || (!formatDef.hash && h !== 'middle');
                        return (
                          <button
                            key={h}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleChangeHash(h)}
                            className={`px-2 py-0.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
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

                  {/* Feld-Schnellpresets + freie LOS-Yardline über das gesamte reale Feld (#23) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-sl-muted">{t('losPosition')}</span>
                    <div className="inline-flex items-center rounded-lg bg-sl-canvas p-0.5 border border-sl-border">
                      <button
                        type="button"
                        disabled={readOnly || fieldGeom.losYardLine <= 1}
                        onClick={() => handleChangeLosYardLine(fieldGeom.losYardLine - 5)}
                        title="LOS 5 Yards Richtung eigene Endzone"
                        className="px-1.5 py-0.5 font-mono text-[11px] text-sl-muted hover:text-sl-primary disabled:opacity-35"
                      >
                        −5
                      </button>
                      <select
                        aria-label={t('yardLineLabel')}
                        disabled={readOnly}
                        value={fieldGeom.losYardLine}
                        onChange={(e) => handleChangeLosYardLine(Number.parseInt(e.target.value, 10))}
                        className="bg-transparent px-1 py-0.5 font-mono text-xs tabular-nums text-sl-heading focus:outline-none disabled:opacity-60"
                      >
                        {losSelectOptions.map((yd) => (
                          <option key={yd} value={yd}>
                            {formatYardLineLabel(yd, formatDef.fieldLengthYards, locale)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={readOnly || fieldGeom.losYardLine >= formatDef.fieldLengthYards - 1}
                        onClick={() => handleChangeLosYardLine(fieldGeom.losYardLine + 5)}
                        title="LOS 5 Yards Richtung gegnerische Endzone"
                        className="px-1.5 py-0.5 font-mono text-[11px] text-sl-muted hover:text-sl-primary disabled:opacity-35"
                      >
                        +5
                      </button>
                    </div>

                    <div className="inline-flex rounded-lg bg-sl-canvas p-0.5 border border-sl-border">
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
                            className={`px-2 py-0.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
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
                  </div>

                  {/* Feld-Tiefe / Zoom bis Gesamtfeld (#21 & #23) + Ansicht verschieben / Pan (#19) */}
                  {!readOnly && (
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1" title={t('fieldSpanLabel')}>
                        <Maximize2 className="h-3.5 w-3.5 text-sl-muted shrink-0" aria-hidden="true" />
                        <select
                          aria-label={t('fieldSpanLabel')}
                          value={activeFieldSpan}
                          onChange={(e) => handleChangeFieldSpan(Number.parseInt(e.target.value, 10))}
                          className="rounded-md border border-sl-border bg-sl-canvas px-1.5 py-0.5 font-mono text-xs tabular-nums text-sl-primary focus:border-sl-accent focus:outline-none"
                        >
                          {Array.from(new Set([...spanPresets, activeFieldSpan]))
                            .sort((a, b) => a - b)
                            .map((yd) => (
                              <option key={yd} value={yd}>
                                {yd === totalFieldLen
                                  ? `${yd} yd (${t('fullFieldOption')})`
                                  : `${yd} yd`}
                              </option>
                            ))}
                        </select>
                      </div>

                      {!fieldViewport.isFullField && (
                        <div className="flex items-center gap-1">
                          <div className="inline-flex items-center rounded-lg bg-sl-canvas p-0.5 border border-sl-border">
                            <button
                              type="button"
                              disabled={fieldViewport.viewOffsetY <= fieldViewport.minViewOffsetY}
                              onClick={() => handlePanView(fieldViewport.viewOffsetY - 4)}
                              title="Ansicht nach oben verschieben"
                              className="p-1 text-sl-muted hover:text-sl-primary disabled:opacity-35"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={fieldViewport.viewOffsetY === 0}
                              onClick={() => handlePanView(0)}
                              title={t('resetView')}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-sl-muted hover:text-sl-primary disabled:opacity-35"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={fieldViewport.viewOffsetY >= fieldViewport.maxViewOffsetY}
                              onClick={() => handlePanView(fieldViewport.viewOffsetY + 4)}
                              title="Ansicht nach unten verschieben"
                              className="p-1 text-sl-muted hover:text-sl-primary disabled:opacity-35"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <span className="mx-0.5 h-4 w-px bg-sl-border" aria-hidden="true" />
                            <button
                              type="button"
                              aria-pressed={panMode}
                              onClick={() => {
                                setPanMode((prev) => {
                                  const next = !prev;
                                  if (next) {
                                    setDrawingMode(false);
                                    setDraftWaypoints([]);
                                    setActiveEquipmentKind(null);
                                  }
                                  return next;
                                });
                              }}
                              title={t('panFieldMode')}
                              aria-label={t('panFieldMode')}
                              className={`p-1 rounded transition-colors ${
                                panMode
                                  ? 'bg-sl-accent text-sl-accent-contrast'
                                  : 'text-sl-muted hover:text-sl-primary'
                              }`}
                            >
                              <Hand className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Zeile 2: Rückgängig, Wiederholen, Radierer + Surface-Wechsel + Gegner-Formation & + Dummy */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sl-border pt-2">
                  {!readOnly ? (
                    <div className="inline-flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={historyPast.length === 0}
                        onClick={handleUndo}
                        title={`${t('undo')} (Strg+Z)`}
                        aria-label={t('undo')}
                        className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2 py-1 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-35 whitespace-nowrap"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('undo')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={historyFuture.length === 0}
                        onClick={handleRedo}
                        title={`${t('redo')} (Strg+Umschalt+Z)`}
                        aria-label={t('redo')}
                        className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-canvas p-1.5 text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-35"
                      >
                        <Redo2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canClearSelectedAction}
                        onClick={handleClearRoute}
                        title={t('clearRoute')}
                        aria-label={t('clearRoute')}
                        className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2 py-1 text-xs font-medium text-sl-muted hover:text-sl-danger-text transition-colors disabled:opacity-35 whitespace-nowrap"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('clearRoute')}</span>
                      </button>
                      <select
                        aria-label={t('surfaceLabel')}
                        value={activeSurface.id}
                        onChange={(e) => handleChangeSurface(e.target.value as SurfaceId)}
                        className="rounded-lg border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                      >
                        {SURFACE_LIST.map((surf) => (
                          <option key={surf.id} value={surf.id}>
                            {effectiveLocale === 'en' ? surf.labelEn : surf.labelDe}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <span className="text-xs text-sl-muted">{t('readOnlyHint')}</span>
                  )}

                  {/* Gegner-Formation + Dummy */}
                  <div className="flex items-center gap-1.5">
                    <select
                      id="opp-formation-select"
                      aria-label={t('opposingFormation')}
                      disabled={readOnly}
                      value={diagram.opposingFormation ?? ''}
                      onChange={(e) => handleToggleOpposingFormation(e.target.value)}
                      className="rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
                    >
                      <option value="">
                        {t('opposingFormation')}: {t('none')}
                      </option>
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
                        className="inline-flex items-center gap-0.5 rounded-lg border border-sl-border bg-sl-canvas px-2 py-1 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3" />
                        Dummy
                      </button>
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* Kompakte 1-zeilige Multi-Sport / Drillbook-Toolbar */
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  {!readOnly ? (
                    <>
                      <button
                        type="button"
                        disabled={historyPast.length === 0}
                        onClick={handleUndo}
                        title={`${t('undo')} (Strg+Z)`}
                        aria-label={t('undo')}
                        className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2 py-1 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-35 whitespace-nowrap"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('undo')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={historyFuture.length === 0}
                        onClick={handleRedo}
                        title={`${t('redo')} (Strg+Umschalt+Z)`}
                        aria-label={t('redo')}
                        className="inline-flex items-center justify-center rounded-lg border border-sl-border bg-sl-canvas p-1.5 text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-35"
                      >
                        <Redo2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!canClearSelectedAction}
                        onClick={handleClearRoute}
                        title={t('clearRoute')}
                        aria-label={t('clearRoute')}
                        className="inline-flex items-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2 py-1 text-xs font-medium text-sl-muted hover:text-sl-danger-text transition-colors disabled:opacity-35 whitespace-nowrap"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('clearRoute')}</span>
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-sl-muted">{t('readOnlyHint')}</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-sl-muted">{t('surfaceLabel')}</span>
                  <select
                    aria-label={t('surfaceLabel')}
                    disabled={readOnly}
                    value={activeSurface.id}
                    onChange={(e) => handleChangeSurface(e.target.value as SurfaceId)}
                    className="rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1 text-xs font-medium text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
                  >
                    {SURFACE_LIST.map((surf) => (
                      <option key={surf.id} value={surf.id}>
                        {effectiveLocale === 'en' ? surf.labelEn : surf.labelDe}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 2. Interaktives Spielfeld (volle Höhe ohne unteren Metadaten-Kasten) */}
          <div className="rounded-xl border border-sl-border bg-sl-surface p-2.5 overflow-hidden">
            <FieldSvg
              diagram={diagram}
              interactive
              readOnly={readOnly}
              selectedPlayerId={selectedPlayerId}
              selectedAnnotationId={selectedAnnotationId}
              selectedJoint={selectedJoint}
              drawingMode={drawingMode}
              annotationToolActive={Boolean(activeAnnotationTool || activeEquipmentKind)}
              panMode={panMode}
              drawingRouteKind={drawingRouteKind}
              drawingManTag={manCoverageTag}
              drawingStrokeWidth={DEFAULT_ROUTE_STROKE_WIDTH}
              draftWaypoints={draftWaypoints}
              draftAnnotation={draftAnnotationPreview}
              className={
                activeFieldSpan > 34
                  ? 'lg:max-h-[calc(100vh-10.5rem)] mx-auto'
                  : 'lg:max-h-[calc(100vh-11.5rem)] mx-auto'
              }
              onSelectPlayer={(id) => {
                setSelectedPlayerId(id);
                if (id) setSelectedAnnotationId(null);
                setSelectedJoint(null);
                setDraftAnnotationAnchor(null);
                setDrawingMode(false);
                setDraftWaypoints([]);
              }}
              onSelectAnnotation={(id) => {
                setSelectedAnnotationId(id);
                setSelectedJoint(null);
                setDraftAnnotationAnchor(null);
                if (id) {
                  setSelectedPlayerId(null);
                  setDrawingMode(false);
                  setDraftWaypoints([]);
                }
              }}
              onSelectJoint={(joint) => {
                setSelectedJoint(joint);
                setDraftAnnotationAnchor(null);
              }}
              onMovePlayer={handleMovePlayer}
              onMoveAnnotation={handleMoveAnnotation}
              onResizeShapeAnnotation={handleResizeShapeAnnotation}
              onMoveAnnotationPoint={handleMoveAnnotationPoint}
              onInsertAnnotationPoint={handleInsertAnnotationPoint}
              onMovePlayerRoutePoint={handleMovePlayerRoutePoint}
              onInsertPlayerRoutePoint={handleInsertPlayerRoutePoint}
              onMovePlayerMotionPoint={handleMovePlayerMotionPoint}
              onInsertPlayerMotionPoint={handleInsertPlayerMotionPoint}
              onUpdateZone={handleUpdateZone}
              onLinkManTarget={handleLinkManTarget}
              onFieldClick={handleFieldClickWaypoint}
              onPanView={handlePanView}
            />
          </div>
        </div>

        {/* Rechte Spalte: Einheitliche 2-Tab-Sidebar ("Grafik" | "Text") */}
        <aside className="rounded-xl border border-sl-border bg-sl-surface md:sticky md:top-4 md:max-h-[calc(100vh-5.5rem)] flex flex-col overflow-hidden">
          {!readOnly ? (
            <div className="grid grid-cols-2 border-b border-sl-border bg-sl-canvas/60 p-1 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSidebarTab('graphics')}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  sidebarTab === 'graphics'
                    ? 'bg-sl-surface text-sl-heading border border-sl-border'
                    : 'text-sl-muted hover:text-sl-primary border border-transparent'
                }`}
              >
                {t('sidebarGraphics')}
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('text')}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  sidebarTab === 'text'
                    ? 'bg-sl-surface text-sl-heading border border-sl-border'
                    : 'text-sl-muted hover:text-sl-primary border border-transparent'
                }`}
              >
                {t('sidebarText')}
              </button>
            </div>
          ) : (
            <div className="border-b border-sl-border px-3 py-2 shrink-0">
              <h3 className="text-xs font-semibold text-sl-heading">{t('sidebarText')}</h3>
            </div>
          )}

          <div className="p-3 overflow-y-auto flex-1">
            {sidebarTab === 'graphics' && !readOnly ? (
              <div className="space-y-3">
                {/* Oben: Allgemeine Zeichenwerkzeuge (immer sichtbar) */}
                <GeneralToolPanel
                  activeTool={activeAnnotationTool}
                  strokeStyle={annStrokeStyle}
                  color={annColor}
                  strokeWidth={annStrokeWidth}
                  filled={annFilled}
                  draftPointCount={draftAnnotationPoints.length}
                  selectedAnnotation={selectedAnnotation}
                  anchorOriginLabel={draftAnchorOriginLabel}
                  locale={effectiveLocale}
                  t={t}
                  onSelectTool={handleSelectGeneralTool}
                  onChangeStrokeStyle={setAnnStrokeStyle}
                  onChangeColor={setAnnColor}
                  onChangeStrokeWidth={setAnnStrokeWidth}
                  onToggleFilled={() => setAnnFilled((prev) => !prev)}
                  onFinishDraft={handleFinishGeneralPath}
                  onCancelDraft={() => {
                    setDraftAnnotationPoints([]);
                    setDraftAnnotationAnchor(null);
                  }}
                  onUpdateAnnotation={handleUpdateAnnotation}
                  onDeleteAnnotation={handleDeleteAnnotation}
                />

                {/* Unten: 1-Klick Sport-Pack-Switcher (Football | Drillbook | Fußball) */}
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-sl-muted">
                      {t('packSwitcherTitle')}
                    </div>
                    <div className="grid grid-cols-3 gap-1 rounded-lg border border-sl-border bg-sl-canvas/70 p-0.5">
                      {SPORT_PACK_TABS.map((pack) => {
                        const isActive = activeSportPack === pack.id;
                        return (
                          <button
                            key={pack.id}
                            type="button"
                            onClick={() => {
                              setActiveSportPack(pack.id);
                              if (pack.id === 'football') {
                                setActiveEquipmentKind(null);
                              }
                            }}
                            className={`rounded-md px-1.5 py-1 text-[10px] font-semibold transition-colors truncate ${
                              isActive
                                ? 'bg-sl-surface text-sl-heading border border-sl-border'
                                : 'text-sl-muted hover:text-sl-primary border border-transparent'
                            }`}
                          >
                            {effectiveLocale === 'en' ? pack.labelEn : pack.labelDe}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activeSportPack === 'football' && (
                    <RouteToolPanel
                      isOffense={isOffense}
                      primarySide={diagram.primarySide}
                      opposingSide={opposingSide}
                      opposingFormation={diagram.opposingFormation}
                      selectedPlayer={selectedPlayer}
                      selectedJointLabel={selectedJointLabel}
                      canRemoveSelectedJoint={canRemoveSelectedJoint}
                      maxHalfWidthYards={Math.round((activeSurface.width / 2 - 1) * 2) / 2}
                      minPlayerYYards={
                        isFootballSurface ? fieldGeom.oppEndzoneBackY + 0.5 : activeSurface.minY + 0.5
                      }
                      maxPlayerYYards={
                        isFootballSurface ? fieldGeom.ownEndzoneBackY - 0.5 : activeSurface.maxY - 0.5
                      }
                      drawingMode={drawingMode}
                      drawingRouteKind={drawingRouteKind}
                      draftWaypointCount={draftWaypoints.length}
                      drawModeOptions={drawModeOptions}
                      blockDirection={blockDirection}
                      manCoverageTag={manCoverageTag}
                      formatRouteLabel={formatRouteLabel}
                      t={t}
                      onSelectDrawMode={(kind) => {
                        setActiveEquipmentKind(null);
                        setActiveAnnotationTool(null);
                        setDraftAnnotationPoints([]);
                        setDraftAnnotationAnchor(null);
                        if (drawingMode && drawingRouteKind === kind) {
                          setDrawingMode(false);
                          setDraftWaypoints([]);
                          return;
                        }
                        setDrawingRouteKind(kind);
                        setDraftWaypoints([]);
                        if (selectedPlayer && selectedPlayer.side === diagram.primarySide) {
                          setPanMode(false);
                          setDrawingMode(true);
                        }
                      }}
                      onFinishDrawing={handleFinishCustomRoute}
                      onCancelDrawing={() => {
                        setDrawingMode(false);
                        setDraftWaypoints([]);
                      }}
                      onMovePlayerCoords={handleMovePlayer}
                      onRenamePlayerLabel={handleRenamePlayerLabel}
                      onApplyRouteTemplate={handleApplyRouteTemplate}
                      onChangeRouteDepth={handleChangeRouteDepth}
                      onChangeBlockDirection={handleChangeBlockDirection}
                      onClearMotionOnly={handleClearMotionOnly}
                      onClearPostSnapOnly={handleClearPostSnapOnly}
                      onUpdateZone={handleUpdateZone}
                      onChangeManTag={handleChangeManTag}
                      onSetPlayerRotation={handleSetPlayerRotation}
                      onAddOpposingDummy={handleAddOpposingDummy}
                      onResetOpposingFormation={() =>
                        handleToggleOpposingFormation(diagram.opposingFormation ?? '')
                      }
                      onRemoveOpposingDummy={handleRemoveOpposingDummy}
                      onRemoveSelectedJoint={handleRemoveSelectedJoint}
                    />
                  )}

                  {activeSportPack === 'drillbook' && (
                    <DrillEquipmentPanel
                      activeEquipment={activeEquipmentKind}
                      selectedEquipment={
                        selectedAnnotation && isEquipmentAnnotation(selectedAnnotation)
                          ? selectedAnnotation
                          : null
                      }
                      locale={effectiveLocale}
                      t={t}
                      onSelectEquipment={handleSelectEquipment}
                      onUpdateEquipment={(id, updater) =>
                        handleUpdateAnnotation(id, (ann) =>
                          isEquipmentAnnotation(ann) ? updater(ann) : ann
                        )
                      }
                      onDeleteEquipment={handleDeleteAnnotation}
                      onAddPlayer={handleAddBoardPlayer}
                    />
                  )}

                  {activeSportPack === 'soccer' && (
                    <SoccerToolPanel
                      selectedPlayer={selectedPlayer}
                      selectedJointLabel={selectedJointLabel}
                      canRemoveSelectedJoint={canRemoveSelectedJoint}
                      drawingMode={drawingMode}
                      draftWaypointCount={draftWaypoints.length}
                      activeEquipment={activeEquipmentKind}
                      locale={effectiveLocale}
                      t={t}
                      onApplyFormation={handleApplySoccerFormation}
                      onStartPlayerAction={(kind) => {
                        setActiveEquipmentKind(null);
                        setActiveAnnotationTool(null);
                        setDraftAnnotationPoints([]);
                        setDraftAnnotationAnchor(null);
                        setDrawingRouteKind(kind);
                        setDraftWaypoints([]);
                        setPanMode(false);
                        setDrawingMode(true);
                      }}
                      onFinishDrawing={handleFinishCustomRoute}
                      onCancelDrawing={() => {
                        setDrawingMode(false);
                        setDraftWaypoints([]);
                      }}
                      onClearPlayerAction={handleClearRoute}
                      onRenamePlayer={handleRenamePlayerLabel}
                      onRemovePlayer={handleRemoveBoardPlayer}
                      onAddPlayer={handleAddBoardPlayer}
                      onSelectEquipment={handleSelectEquipment}
                      onRemoveSelectedJoint={handleRemoveSelectedJoint}
                    />
                  )}
                </div>
              </div>
            ) : (
              <BlockEditor
                blocks={blocks}
                primaryPlayers={primaryPlayers}
                assignments={assignments}
                selectedPlayerId={selectedPlayerId}
                footballMeta={{
                  formationName,
                  playType,
                  tagsInput,
                  playTypePresets,
                  onChangeFormationName: (val) => {
                    setFormationName(val);
                    markDirty();
                  },
                  onChangePlayType: (val) => {
                    setPlayType(val);
                    markDirty();
                  },
                  onChangeTagsInput: (val) => {
                    setTagsInput(val);
                    markDirty();
                  },
                }}
                readOnly={readOnly}
                locale={effectiveLocale}
                t={t}
                formatRouteLabel={formatRouteLabel}
                onSelectPlayer={setSelectedPlayerId}
                onUpdateAssignment={handleUpdateAssignment}
                onChangeBlocks={(next) => {
                  setBlocks(next);
                  setBlocksExplicit(true);
                  markDirty();
                }}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
