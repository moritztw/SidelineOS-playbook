import React from 'react';
import { Check, Eraser, GitBranch, Plus, Trash2, X } from 'lucide-react';
import type { EquipmentKind } from '../domain/annotations.ts';
import { DRILL_EQUIPMENT_ITEMS, SOCCER_FORMATION_KEYS } from '../domain/sportPacks.ts';
import type { DiagramPlayer, PlaySide, RouteKind } from '../domain/types.ts';
import { EquipmentMiniIcon } from './DrillEquipmentPanel.tsx';

interface SoccerToolPanelProps {
  selectedPlayer: DiagramPlayer | null;
  selectedJointLabel?: string | null;
  canRemoveSelectedJoint?: boolean;
  drawingMode: boolean;
  draftWaypointCount: number;
  activeEquipment: EquipmentKind | null;
  locale: 'de' | 'en';
  t: (key: string) => string;
  onApplyFormation: (formationKey: string) => void;
  onStartPlayerAction: (kind: RouteKind) => void;
  onStartSoccerPass: () => void;
  onStartSoccerDribble: () => void;
  onFinishDrawing: () => void;
  onCancelDrawing: () => void;
  onClearPlayerAction: () => void;
  onRenamePlayer: (playerId: string, label: string) => void;
  onRemovePlayer: (playerId: string) => void;
  onAddPlayer: (side: PlaySide) => void;
  onSelectEquipment: (kind: EquipmentKind | null) => void;
  onRemoveSelectedJoint?: () => void;
}

const SOCCER_QUICK_EQUIPMENT: EquipmentKind[] = ['ball', 'cone', 'goal', 'dummy'];

export function SoccerToolPanel({
  selectedPlayer,
  selectedJointLabel = null,
  canRemoveSelectedJoint = false,
  drawingMode,
  draftWaypointCount,
  activeEquipment,
  locale,
  t,
  onApplyFormation,
  onStartPlayerAction,
  onStartSoccerPass,
  onStartSoccerDribble,
  onFinishDrawing,
  onCancelDrawing,
  onClearPlayerAction,
  onRenamePlayer,
  onRemovePlayer,
  onAddPlayer,
  onSelectEquipment,
  onRemoveSelectedJoint,
}: SoccerToolPanelProps) {
  return (
    <div className="space-y-3">
      {/* 1-Klick Fußball-Formationen */}
      <div className="space-y-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-sl-muted">
          {t('soccerFormationsTitle')}
        </span>
        <div className="grid grid-cols-2 gap-1">
          {SOCCER_FORMATION_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onApplyFormation(key)}
              className="rounded-lg border border-sl-border bg-sl-canvas px-2 py-1.5 text-left text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors truncate"
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {/* Fußball-Aktionen für den gewählten Spieler */}
      <div className="space-y-1.5 border-t border-sl-border pt-2.5">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-sl-muted">
          {t('soccerActionsTitle')}
        </span>

        {selectedJointLabel || selectedPlayer ? (
          <div className="rounded-lg border border-sl-border bg-sl-canvas/70 p-2 space-y-2">
            {selectedJointLabel ? (
              <div className="flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-sl-accent shrink-0" />
                <span className="text-[11px] font-semibold text-sl-heading truncate">
                  {selectedJointLabel}
                </span>
                {canRemoveSelectedJoint && onRemoveSelectedJoint && (
                  <button
                    type="button"
                    onClick={onRemoveSelectedJoint}
                    title={t('removeJoint')}
                    className="ml-auto inline-flex items-center gap-0.5 rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-danger-text hover:bg-sl-elevated"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ) : (
              selectedPlayer && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-sl-muted shrink-0">
                    {t('selectedPlayerLabel')}:
                  </span>
                  <input
                    type="text"
                    maxLength={5}
                    value={selectedPlayer.label}
                    onChange={(e) => onRenamePlayer(selectedPlayer.id, e.target.value)}
                    className="w-16 rounded border border-sl-border bg-sl-surface px-1.5 py-0.5 text-xs font-mono font-semibold text-sl-heading focus:border-sl-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onRemovePlayer(selectedPlayer.id)}
                    title={t('removePlayer')}
                    className="ml-auto inline-flex items-center gap-0.5 rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-danger-text hover:bg-sl-elevated"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )
            )}

            {drawingMode ? (
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] text-sl-muted">
                  {draftWaypointCount} {t('drawGeneralPoints')}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={draftWaypointCount === 0}
                    onClick={onFinishDrawing}
                    className="inline-flex items-center gap-0.5 rounded bg-sl-accent px-2 py-1 text-[10px] font-semibold text-sl-accent-contrast disabled:opacity-40"
                  >
                    <Check className="h-3 w-3" />
                    {t('finishDrawing')}
                  </button>
                  <button
                    type="button"
                    onClick={onCancelDrawing}
                    className="rounded border border-sl-border px-1.5 py-1 text-[10px] text-sl-muted hover:text-sl-heading"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onStartPlayerAction('pass')}
                  className="rounded-md border border-sl-border bg-sl-surface px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
                >
                  {t('soccerActionRun')}
                </button>
                <button
                  type="button"
                  onClick={onStartSoccerPass}
                  className="rounded-md border border-sl-border bg-sl-surface px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
                >
                  {t('soccerActionPass')}
                </button>
                <button
                  type="button"
                  onClick={onStartSoccerDribble}
                  className="rounded-md border border-sl-border bg-sl-surface px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
                >
                  {t('soccerActionDribble')}
                </button>
                {!selectedJointLabel && (
                  <button
                    type="button"
                    onClick={() => onStartPlayerAction('zone')}
                    className="rounded-md border border-sl-border bg-sl-surface px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
                  >
                    {t('soccerActionPress')}
                  </button>
                )}
              </div>
            )}

            {!selectedJointLabel && selectedPlayer?.route && (
              <button
                type="button"
                onClick={onClearPlayerAction}
                className="w-full inline-flex items-center justify-center gap-1 rounded border border-sl-border px-2 py-1 text-[10px] text-sl-muted hover:text-sl-danger-text transition-colors"
              >
                <Eraser className="h-3 w-3" />
                {t('clearRoute')}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={onStartSoccerPass}
              className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
            >
              {t('soccerActionPass')}
            </button>
            <button
              type="button"
              onClick={onStartSoccerDribble}
              className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
            >
              {t('soccerActionDribble')}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onAddPlayer('offense')}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('addBoardPlayer')}
          </button>
          <button
            type="button"
            onClick={() => onAddPlayer('defense')}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-sl-border bg-sl-canvas px-2 py-1.5 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('addBoardOpponent')}
          </button>
        </div>
      </div>

      {/* Schnellzugriff Fußball-Equipment */}
      <div className="space-y-1.5 border-t border-sl-border pt-2.5">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-sl-muted">
          {t('drillEquipmentTitle')}
        </span>
        <div className="grid grid-cols-4 gap-1">
          {SOCCER_QUICK_EQUIPMENT.map((kind) => {
            const spec = DRILL_EQUIPMENT_ITEMS.find((i) => i.kind === kind)!;
            const isActive = activeEquipment === kind;
            const label = locale === 'en' ? spec.labelEn : spec.labelDe;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => onSelectEquipment(isActive ? null : kind)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 text-[10px] font-medium transition-colors ${
                  isActive
                    ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                    : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-accent hover:text-sl-heading'
                }`}
                title={label}
              >
                <EquipmentMiniIcon kind={kind} className="h-3.5 w-3.5" />
                <span className="truncate max-w-full">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
