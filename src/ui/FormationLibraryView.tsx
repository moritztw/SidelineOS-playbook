import React, { useMemo, useState } from 'react';
import { Copy, GitBranch, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  buildInitialDiagram,
  FORMATS,
  getDefaultFieldSpanForFormation,
  PLAY_FORMAT_KEYS,
} from '../domain/formations.ts';
import type { FormationRecord, PlayFormatKey, PlaySide } from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';
import { FormationEditor, type FormationDraftPayload } from './FormationEditor.tsx';

interface FormationLibraryViewProps {
  formations: FormationRecord[];
  readOnly: boolean;
  canCreatePlay: boolean;
  t: (key: string) => string;
  onCreatePlayFromFormation: (formation: FormationRecord) => Promise<void>;
  onCreateFormation: (payload: FormationDraftPayload) => Promise<void>;
  onUpdateFormation: (formationId: string, payload: FormationDraftPayload) => Promise<void>;
  onDeleteCustomFormation: (formationId: string) => Promise<void>;
  onOpenGitHubFormations?: () => void;
}

type EditorState =
  | null
  | { mode: 'create'; formation: null }
  | { mode: 'edit' | 'duplicate'; formation: FormationRecord };

export function FormationLibraryView({
  formations,
  readOnly,
  canCreatePlay,
  t,
  onCreatePlayFromFormation,
  onCreateFormation,
  onUpdateFormation,
  onDeleteCustomFormation,
  onOpenGitHubFormations,
}: FormationLibraryViewProps) {
  const [formatFilter, setFormatFilter] = useState<PlayFormatKey>('11-man tackle');
  const [sideFilter, setSideFilter] = useState<PlaySide>('offense');
  const [editorState, setEditorState] = useState<EditorState>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      formations.filter(
        (f) => f.format === formatFilter && f.side === sideFilter
      ),
    [formations, formatFilter, sideFilter]
  );

  if (editorState && !readOnly) {
    return (
      <FormationEditor
        mode={editorState.mode}
        initialFormation={editorState.formation}
        defaultFormat={formatFilter}
        defaultSide={sideFilter}
        allFormations={formations}
        t={t}
        onCancel={() => setEditorState(null)}
        onSave={async (payload, editingId) => {
          if (editingId) {
            await onUpdateFormation(editingId, payload);
          } else {
            await onCreateFormation(payload);
          }
          setFormatFilter(payload.format);
          setSideFilter(payload.side);
          setEditorState(null);
        }}
      />
    );
  }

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
            {(['offense', 'defense', 'special_teams'] as const).map((side) => (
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
                {side === 'special_teams'
                  ? t('specialTeams')
                  : side === 'defense'
                    ? t('defense')
                    : t('offense')}
              </button>
            ))}
          </div>

          {!readOnly && onOpenGitHubFormations && (
            <button
              type="button"
              onClick={onOpenGitHubFormations}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap"
            >
              <GitBranch className="h-3.5 w-3.5" />
              {t('githubLoadFormations')}
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={() => setEditorState({ mode: 'create', formation: null })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('newFormation')}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((form) => {
          const preview = buildInitialDiagram({
            format: form.format,
            primarySide: form.side,
            primaryPlayers: form.players,
            ballHash: 'middle',
            fieldSpanYards: getDefaultFieldSpanForFormation(form.side, form.name),
          }).diagram;

          const isConfirmingDelete = confirmDeleteId === form.id;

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

                {!readOnly && (
                  <div className="flex items-center gap-1 shrink-0">
                    {!form.isBuiltIn && (
                      <button
                        type="button"
                        onClick={() => setEditorState({ mode: 'edit', formation: form })}
                        title={t('editFormation')}
                        aria-label={`${form.name} ${t('editFormation')}`}
                        className="rounded p-1 text-sl-muted hover:bg-sl-elevated hover:text-sl-primary transition-colors"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setEditorState({ mode: 'duplicate', formation: form })}
                      title={t('duplicateFormation')}
                      aria-label={`${form.name} ${t('duplicateFormation')}`}
                      className="rounded p-1 text-sl-muted hover:bg-sl-elevated hover:text-sl-primary transition-colors"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    {!form.isBuiltIn &&
                      (isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-muted hover:text-sl-primary"
                          >
                            {t('cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteCustomFormation(form.id);
                            }}
                            className="rounded bg-sl-danger px-1.5 py-0.5 text-[10px] font-semibold text-white"
                          >
                            {t('deletePlay')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(form.id)}
                          title="Eigene Formation löschen"
                          aria-label={`${form.name} löschen`}
                          className="rounded p-1 text-sl-muted hover:bg-sl-elevated hover:text-sl-danger-text transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ))}
                  </div>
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
