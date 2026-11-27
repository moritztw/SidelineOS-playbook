import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { buildInitialDiagram, FORMATS, PLAY_FORMAT_KEYS } from '../domain/formations.ts';
import type { FormationRecord, PlayFormatKey, PlaySide } from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';

interface FormationLibraryViewProps {
  formations: FormationRecord[];
  readOnly: boolean;
  canCreatePlay: boolean;
  t: (key: string) => string;
  onCreatePlayFromFormation: (formation: FormationRecord) => Promise<void>;
  onDeleteCustomFormation: (formationId: string) => Promise<void>;
}

export function FormationLibraryView({
  formations,
  readOnly,
  canCreatePlay,
  t,
  onCreatePlayFromFormation,
  onDeleteCustomFormation,
}: FormationLibraryViewProps) {
  const [formatFilter, setFormatFilter] = useState<PlayFormatKey>('11-man tackle');
  const [sideFilter, setSideFilter] = useState<PlaySide>('offense');

  const filtered = useMemo(
    () =>
      formations.filter(
        (f) => f.format === formatFilter && f.side === sideFilter
      ),
    [formations, formatFilter, sideFilter]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sl-border pb-3">
        <div>
          <h2 className="text-lg font-semibold text-sl-heading">{t('tabFormations')}</h2>
          <p className="text-xs text-sl-muted mt-0.5">
            Eingebaute Standard-Formationen und eigene Team-Vorlagen ({FORMATS[formatFilter].labelDe} ·{' '}
            {FORMATS[formatFilter].width} yd Feldbreite)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-sl-surface p-1 border border-sl-border">
            {PLAY_FORMAT_KEYS.map((fk) => (
              <button
                key={fk}
                type="button"
                onClick={() => setFormatFilter(fk)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  formatFilter === fk
                    ? 'bg-sl-elevated text-sl-heading'
                    : 'text-sl-muted hover:text-sl-primary'
                }`}
              >
                {FORMATS[fk].labelDe}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg bg-sl-surface p-1 border border-sl-border">
            {(['offense', 'defense'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => setSideFilter(side)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  sideFilter === side
                    ? 'bg-sl-elevated text-sl-heading'
                    : 'text-sl-muted hover:text-sl-primary'
                }`}
              >
                {side === 'offense' ? t('offense') : t('defense')}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((form) => {
          const preview = buildInitialDiagram({
            format: form.format,
            primarySide: form.side,
            primaryPlayers: form.players,
            ballHash: 'middle',
          }).diagram;

          return (
            <article
              key={form.id}
              className="rounded-xl border border-sl-border bg-sl-surface p-3.5 space-y-2.5 flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-sl-heading truncate">{form.name}</h3>
                  <p className="text-xs text-sl-muted tabular-nums mt-0.5">
                    {form.players.length} {t('playersUnitCount')} ·{' '}
                    {form.isBuiltIn ? t('builtIn') : t('custom')}
                  </p>
                </div>

                {!readOnly && !form.isBuiltIn && (
                  <button
                    type="button"
                    onClick={() => void onDeleteCustomFormation(form.id)}
                    title="Eigene Formation löschen"
                    className="p-1 text-sl-muted hover:text-sl-danger-text transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="rounded-lg border border-sl-border overflow-hidden">
                <FieldSvg diagram={preview} compact />
              </div>

              {!readOnly && canCreatePlay && (
                <button
                  type="button"
                  onClick={() => void onCreatePlayFromFormation(form)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('createFromFormation')}
                </button>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
