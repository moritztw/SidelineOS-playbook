import React from 'react';
import { Plus, RotateCw, Trash2, X } from 'lucide-react';
import type { EquipmentAnnotation, EquipmentKind } from '../domain/annotations.ts';
import { DRILL_EQUIPMENT_ITEMS } from '../domain/sportPacks.ts';
import type { PlaySide } from '../domain/types.ts';

interface DrillEquipmentPanelProps {
  activeEquipment: EquipmentKind | null;
  selectedEquipment: EquipmentAnnotation | null;
  locale: 'de' | 'en';
  t: (key: string) => string;
  onSelectEquipment: (kind: EquipmentKind | null) => void;
  onUpdateEquipment: (
    id: string,
    updater: (eq: EquipmentAnnotation) => EquipmentAnnotation
  ) => void;
  onDeleteEquipment: (id: string) => void;
  onAddPlayer: (side: PlaySide) => void;
}

const SCALE_PRESETS = [
  { label: 'S', value: 0.75 },
  { label: 'M', value: 1 },
  { label: 'L', value: 1.4 },
];

const ROTATION_PRESETS = [0, 45, 90, 180, -45];

export function EquipmentMiniIcon({
  kind,
  className = 'h-4 w-4',
}: {
  kind: EquipmentKind;
  className?: string;
}) {
  switch (kind) {
    case 'cone':
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className}>
          <path d="M10 3 L15.5 15.5 H4.5 Z" strokeLinejoin="round" />
          <line x1="7.2" y1="10" x2="12.8" y2="10" />
          <line x1="3" y1="16.5" x2="17" y2="16.5" strokeLinecap="round" />
        </svg>
      );
    case 'ball':
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className}>
          <ellipse cx="10" cy="10" rx="7" ry="4.5" />
          <line x1="7" y1="10" x2="13" y2="10" />
          <line x1="8.5" y1="8.5" x2="8.5" y2="11.5" />
          <line x1="11.5" y1="8.5" x2="11.5" y2="11.5" />
        </svg>
      );
    case 'dummy':
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className}>
          <rect x="6.5" y="3" width="7" height="11" rx="3" />
          <line x1="4.5" y1="16.5" x2="15.5" y2="16.5" strokeLinecap="round" />
          <line x1="8" y1="6.5" x2="12" y2="10.5" />
          <line x1="12" y1="6.5" x2="8" y2="10.5" />
        </svg>
      );
    case 'goal':
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className}>
          <path d="M2.5 14.5 V5.5 H17.5 V14.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6.5 5.5 V14 M10 5.5 V14 M13.5 5.5 V14 M2.5 10 H17.5" strokeOpacity="0.45" strokeWidth="1" />
        </svg>
      );
    case 'fieldgoal':
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
          <path d="M10 17.5 V11 M4.5 3 V11 H15.5 V3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'bags':
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className={className}>
          <rect x="2.5" y="4" width="3.5" height="12" rx="1.5" />
          <rect x="8.25" y="4" width="3.5" height="12" rx="1.5" />
          <rect x="14" y="4" width="3.5" height="12" rx="1.5" />
        </svg>
      );
  }
}

export function DrillEquipmentPanel({
  activeEquipment,
  selectedEquipment,
  locale,
  t,
  onSelectEquipment,
  onUpdateEquipment,
  onDeleteEquipment,
  onAddPlayer,
}: DrillEquipmentPanelProps) {
  return (
    <div className="space-y-3">
      {/* 6 Drillbook-Equipment-Werkzeuge im 3×2-Raster */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-sl-muted">
            {t('drillEquipmentTitle')}
          </span>
          {activeEquipment && (
            <button
              type="button"
              onClick={() => onSelectEquipment(null)}
              className="inline-flex items-center gap-0.5 text-[10px] text-sl-muted hover:text-sl-heading"
            >
              <X className="h-3 w-3" />
              {t('cancel')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {DRILL_EQUIPMENT_ITEMS.map((item) => {
            const isActive = activeEquipment === item.kind;
            const label = locale === 'en' ? item.labelEn : item.labelDe;
            return (
              <button
                key={item.kind}
                type="button"
                onClick={() => onSelectEquipment(isActive ? null : item.kind)}
                className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-[10px] font-medium transition-colors ${
                  isActive
                    ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                    : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-accent hover:text-sl-heading'
                }`}
                title={label}
              >
                <EquipmentMiniIcon kind={item.kind} className="h-4 w-4" />
                <span className="truncate max-w-full">{label}</span>
              </button>
            );
          })}
        </div>

        {activeEquipment && (
          <p className="rounded-lg border border-sl-accent/40 bg-sl-canvas/70 px-2 py-1.5 text-[10px] text-sl-primary">
            {t('placeEquipmentHint')}
          </p>
        )}
      </div>

      {/* Eigenschaften für selektiertes Equipment */}
      {selectedEquipment && (
        <div className="rounded-lg border border-sl-border bg-sl-canvas/70 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-sl-heading">
              {(() => {
                const spec = DRILL_EQUIPMENT_ITEMS.find((i) => i.kind === selectedEquipment.equipment);
                return spec ? (locale === 'en' ? spec.labelEn : spec.labelDe) : selectedEquipment.equipment;
              })()}
            </span>
            <button
              type="button"
              onClick={() => onDeleteEquipment(selectedEquipment.id)}
              className="inline-flex items-center gap-1 rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-danger-text hover:bg-sl-elevated"
            >
              <Trash2 className="h-3 w-3" />
              <span>{t('deleteHotkeyHint')}</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-sl-muted">{t('equipmentScale')}</span>
            <div className="inline-flex items-center gap-1">
              {SCALE_PRESETS.map((preset) => {
                const active = Math.abs((selectedEquipment.scale ?? 1) - preset.value) < 0.12;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      onUpdateEquipment(selectedEquipment.id, (eq) => ({
                        ...eq,
                        scale: preset.value === 1 ? undefined : preset.value,
                      }))
                    }
                    className={`rounded border px-2 py-0.5 text-[10px] font-mono ${
                      active
                        ? 'border-sl-accent bg-sl-surface text-sl-heading font-semibold'
                        : 'border-sl-border text-sl-muted hover:text-sl-primary'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1 text-[10px] text-sl-muted">
              <RotateCw className="h-3 w-3" />
              <span>{t('equipmentRotation')}</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {ROTATION_PRESETS.map((deg) => {
                const active = (selectedEquipment.rotation ?? 0) === deg;
                return (
                  <button
                    key={deg}
                    type="button"
                    onClick={() =>
                      onUpdateEquipment(selectedEquipment.id, (eq) => ({
                        ...eq,
                        rotation: deg === 0 ? undefined : deg,
                      }))
                    }
                    className={`rounded border px-1 py-0.5 text-[10px] font-mono ${
                      active
                        ? 'border-sl-accent bg-sl-surface text-sl-heading font-semibold'
                        : 'border-sl-border text-sl-muted hover:text-sl-primary'
                    }`}
                  >
                    {deg}°
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="text"
            maxLength={16}
            value={selectedEquipment.label ?? ''}
            placeholder={t('equipmentLabelPlaceholder')}
            onChange={(e) => {
              const val = e.target.value;
              onUpdateEquipment(selectedEquipment.id, (eq) => ({
                ...eq,
                label: val.trim() ? val : undefined,
              }));
            }}
            className="w-full rounded border border-sl-border bg-sl-surface px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
          />
        </div>
      )}

      {/* Schnelle Spieler-Marker für Drills */}
      <div className="grid grid-cols-2 gap-1.5 border-t border-sl-border pt-2.5">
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
  );
}
