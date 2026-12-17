import React, { useState } from 'react';
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Info,
  ListChecks,
  Plus,
  Table2,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  createBlockId,
  createDefaultBlock,
  MAX_BOARD_BLOCKS,
  type BoardBlock,
  type BoardBlockKind,
} from '../domain/blocks.ts';
import { normalizePlayType, playTypeLabel } from '../domain/playTypes.ts';
import { parseTags, tagLabel } from '../domain/tags.ts';
import type { DiagramPlayer, PlayAssignment } from '../domain/types.ts';

export interface FootballMetaBinding {
  formationName: string;
  playType: string;
  tagsInput: string;
  playTypePresets: ReadonlyArray<{ value: string; labelDe: string; labelEn: string }>;
  onChangeFormationName: (value: string) => void;
  onChangePlayType: (value: string) => void;
  onChangeTagsInput: (value: string) => void;
}

interface BlockEditorProps {
  blocks: BoardBlock[];
  primaryPlayers: DiagramPlayer[];
  assignments: PlayAssignment[];
  selectedPlayerId: string | null;
  footballMeta?: FootballMetaBinding;
  readOnly: boolean;
  locale: 'de' | 'en';
  t: (key: string) => string;
  formatRouteLabel: (player: DiagramPlayer) => string | null;
  onSelectPlayer: (playerId: string) => void;
  onUpdateAssignment: (playerId: string, position: string, text: string) => void;
  onChangeBlocks: (next: BoardBlock[]) => void;
}

const BLOCK_KIND_ICON: Record<BoardBlockKind, React.ComponentType<{ className?: string }>> = {
  football_meta: Tag,
  assignments: ListChecks,
  richtext: AlignLeft,
  table: Table2,
  checklist: CheckSquare,
  meta: Info,
};

export function BlockEditor({
  blocks,
  primaryPlayers,
  assignments,
  selectedPlayerId,
  footballMeta,
  readOnly,
  locale,
  t,
  formatRouteLabel,
  onSelectPlayer,
  onUpdateAssignment,
  onChangeBlocks,
}: BlockEditorProps) {
  const [customPlayTypeInput, setCustomPlayTypeInput] = useState(false);

  const hasAssignmentsBlock = blocks.some((b) => b.kind === 'assignments');
  const hasFootballMetaBlock = blocks.some((b) => b.kind === 'football_meta');
  const canAddMore = !readOnly && blocks.length < MAX_BOARD_BLOCKS;

  const updateBlock = (id: string, updater: (block: BoardBlock) => BoardBlock) => {
    onChangeBlocks(blocks.map((b) => (b.id === id ? updater(b) : b)));
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChangeBlocks(next);
  };

  const removeBlock = (id: string) => {
    onChangeBlocks(blocks.filter((b) => b.id !== id));
  };

  const addBlock = (kind: BoardBlockKind) => {
    if (!canAddMore) return;
    onChangeBlocks([...blocks, createDefaultBlock(kind, locale)]);
  };

  const addChoices: Array<{ kind: BoardBlockKind; label: string }> = [
    { kind: 'richtext', label: t('blockKindRichtext') },
    { kind: 'table', label: t('blockKindTable') },
    { kind: 'checklist', label: t('blockKindChecklist') },
    { kind: 'meta', label: t('blockKindMeta') },
    ...(footballMeta && !hasFootballMetaBlock
      ? [{ kind: 'football_meta' as const, label: t('blockKindFootballMeta') }]
      : []),
    ...(!hasAssignmentsBlock
      ? [{ kind: 'assignments' as const, label: t('blockKindAssignments') }]
      : []),
  ];

  const normalizedPlayType = footballMeta ? normalizePlayType(footballMeta.playType) : '';
  const isCustomPlayTypeExisting = Boolean(
    footballMeta &&
      normalizedPlayType !== '' &&
      !footballMeta.playTypePresets.some((p) => p.value === normalizedPlayType)
  );

  return (
    <div className="space-y-3">
      {blocks.length === 0 && (
        <p className="rounded-lg border border-dashed border-sl-border px-3 py-4 text-center text-xs text-sl-muted">
          {t('textModulesEmpty')}
        </p>
      )}

      {blocks.map((block, index) => {
        const Icon = BLOCK_KIND_ICON[block.kind];
        return (
          <section
            key={block.id}
            className="rounded-lg border border-sl-border bg-sl-canvas/50 p-2.5 space-y-2"
          >
            {/* Block-Kopfzeile */}
            <div className="flex items-center gap-1.5">
              <Icon className="h-3.5 w-3.5 shrink-0 text-sl-muted" />
              {readOnly ? (
                <h4 className="flex-1 min-w-0 truncate text-xs font-semibold text-sl-heading">
                  {block.title}
                </h4>
              ) : (
                <input
                  type="text"
                  value={block.title}
                  onChange={(e) =>
                    updateBlock(block.id, (b) => ({ ...b, title: e.target.value }))
                  }
                  aria-label={t('blockTitleLabel')}
                  className="flex-1 min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold text-sl-heading hover:border-sl-border focus:border-sl-accent focus:bg-sl-surface focus:outline-none"
                />
              )}

              {!readOnly && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveBlock(index, -1)}
                    title={t('moveBlockUp')}
                    className="rounded p-1 text-sl-muted hover:bg-sl-elevated hover:text-sl-heading disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={index === blocks.length - 1}
                    onClick={() => moveBlock(index, 1)}
                    title={t('moveBlockDown')}
                    className="rounded p-1 text-sl-muted hover:bg-sl-elevated hover:text-sl-heading disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeBlock(block.id)}
                    title={t('deleteBlock')}
                    className="rounded p-1 text-sl-muted hover:bg-sl-elevated hover:text-sl-danger-text"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Block-Inhalt: Football-Metadaten (Formation, Play-Type, Tags) */}
            {block.kind === 'football_meta' && footballMeta && (
              <div className="space-y-2">
                <div>
                  <label
                    htmlFor={`meta-formation-${block.id}`}
                    className="block text-[10px] font-medium text-sl-muted mb-0.5"
                  >
                    Formation
                  </label>
                  {readOnly ? (
                    <div className="text-xs text-sl-primary">
                      {footballMeta.formationName || '—'}
                    </div>
                  ) : (
                    <input
                      id={`meta-formation-${block.id}`}
                      type="text"
                      value={footballMeta.formationName}
                      onChange={(e) => footballMeta.onChangeFormationName(e.target.value)}
                      className="w-full rounded-md border border-sl-border bg-sl-surface px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    />
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`meta-playtype-${block.id}`}
                    className="block text-[10px] font-medium text-sl-muted mb-0.5"
                  >
                    {t('playTypeLabel')}
                  </label>
                  {readOnly ? (
                    <div className="text-xs text-sl-primary">
                      {playTypeLabel(footballMeta.playType, locale) || '—'}
                    </div>
                  ) : customPlayTypeInput ? (
                    <div className="flex items-center gap-1">
                      <input
                        id={`meta-playtype-${block.id}`}
                        type="text"
                        maxLength={40}
                        value={footballMeta.playType}
                        onChange={(e) => footballMeta.onChangePlayType(e.target.value)}
                        placeholder="z. B. Goal-Line Run"
                        className="w-full rounded-md border border-sl-border bg-sl-surface px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setCustomPlayTypeInput(false)}
                        className="rounded-md border border-sl-border px-1.5 py-1 text-xs text-sl-muted hover:text-sl-primary"
                        title={t('cancel')}
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <select
                      id={`meta-playtype-${block.id}`}
                      value={normalizedPlayType}
                      onChange={(e) => {
                        if (e.target.value === '__CUSTOM__') {
                          setCustomPlayTypeInput(true);
                          return;
                        }
                        footballMeta.onChangePlayType(e.target.value);
                      }}
                      className="w-full rounded-md border border-sl-border bg-sl-surface px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    >
                      <option value="">{t('playTypeNone')}</option>
                      {footballMeta.playTypePresets.map((preset) => (
                        <option key={preset.value} value={preset.value}>
                          {locale === 'en' ? preset.labelEn : preset.labelDe}
                        </option>
                      ))}
                      {isCustomPlayTypeExisting && (
                        <option value={normalizedPlayType}>{normalizedPlayType}</option>
                      )}
                      <option value="__CUSTOM__">{t('playTypeCustom')}</option>
                    </select>
                  )}
                </div>

                <div>
                  <label
                    htmlFor={`meta-tags-${block.id}`}
                    className="block text-[10px] font-medium text-sl-muted mb-0.5"
                  >
                    {t('tagsLabel')}
                  </label>
                  {readOnly ? (
                    <div className="flex flex-wrap gap-1">
                      {parseTags(footballMeta.tagsInput).length > 0 ? (
                        parseTags(footballMeta.tagsInput).map((tag) => (
                          <span
                            key={tag}
                            className="rounded border border-sl-border bg-sl-surface px-1.5 py-0.5 text-[10px] text-sl-primary"
                          >
                            {tagLabel(tag)}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-sl-muted">—</span>
                      )}
                    </div>
                  ) : (
                    <input
                      id={`meta-tags-${block.id}`}
                      type="text"
                      value={footballMeta.tagsInput}
                      onChange={(e) => footballMeta.onChangeTagsInput(e.target.value)}
                      placeholder="red zone, 3rd down, pass"
                      className="w-full rounded-md border border-sl-border bg-sl-surface px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Block-Inhalt: Live Spieler-Assignments */}
            {block.kind === 'assignments' && (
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
                      onClick={() => onSelectPlayer(player.id)}
                      className={`flex items-center gap-2 py-1.5 cursor-pointer transition-colors ${
                        isSelected ? 'bg-sl-elevated/70 -mx-1.5 px-1.5 rounded-md' : ''
                      }`}
                    >
                      <span className="w-14 shrink-0 font-mono text-[11px] font-semibold text-sl-heading truncate">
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
                            onUpdateAssignment(player.id, player.assignmentKey, e.target.value)
                          }
                          placeholder={autoSummary ? `${autoSummary}…` : 'Aufgabe…'}
                          className="flex-1 min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-xs text-sl-primary hover:border-sl-border focus:border-sl-accent focus:bg-sl-surface focus:outline-none"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Block-Inhalt: Freitext */}
            {block.kind === 'richtext' &&
              (readOnly ? (
                <p className="text-xs text-sl-primary whitespace-pre-wrap">
                  {block.content.trim() || '—'}
                </p>
              ) : (
                <textarea
                  rows={3}
                  value={block.content}
                  onChange={(e) =>
                    updateBlock(block.id, (b) =>
                      b.kind === 'richtext' ? { ...b, content: e.target.value } : b
                    )
                  }
                  placeholder={t('blockRichtextPlaceholder')}
                  className="w-full rounded-md border border-sl-border bg-sl-surface px-2 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                />
              ))}

            {/* Block-Inhalt: Tabelle */}
            {block.kind === 'table' && (
              <div className="space-y-1.5">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-sl-border">
                        {block.columns.map((col, colIdx) => (
                          <th key={colIdx} className="p-0.5 text-left font-semibold text-sl-heading">
                            {readOnly ? (
                              <span className="block px-1 py-0.5">{col}</span>
                            ) : (
                              <input
                                type="text"
                                value={col}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => {
                                    if (b.kind !== 'table') return b;
                                    const nextCols = b.columns.map((c, i) =>
                                      i === colIdx ? e.target.value : c
                                    );
                                    return { ...b, columns: nextCols };
                                  })
                                }
                                className="w-full min-w-[64px] rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] font-semibold text-sl-heading hover:border-sl-border focus:border-sl-accent focus:bg-sl-surface focus:outline-none"
                              />
                            )}
                          </th>
                        ))}
                        {!readOnly && <th className="w-5" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sl-border/60">
                      {block.rows.map((row, rowIdx) => (
                        <tr key={rowIdx}>
                          {block.columns.map((_, colIdx) => (
                            <td key={colIdx} className="p-0.5">
                              {readOnly ? (
                                <span className="block px-1 py-0.5 text-sl-primary">
                                  {row[colIdx] || '—'}
                                </span>
                              ) : (
                                <input
                                  type="text"
                                  value={row[colIdx] ?? ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, (b) => {
                                      if (b.kind !== 'table') return b;
                                      const nextRows = b.rows.map((r, ri) =>
                                        ri === rowIdx
                                          ? b.columns.map((__, ci) =>
                                              ci === colIdx ? e.target.value : (r[ci] ?? '')
                                            )
                                          : r
                                      );
                                      return { ...b, rows: nextRows };
                                    })
                                  }
                                  className="w-full min-w-[64px] rounded border border-transparent bg-sl-surface/70 px-1 py-0.5 text-[11px] text-sl-primary hover:border-sl-border focus:border-sl-accent focus:bg-sl-surface focus:outline-none"
                                />
                              )}
                            </td>
                          ))}
                          {!readOnly && (
                            <td className="p-0.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  updateBlock(block.id, (b) =>
                                    b.kind === 'table'
                                      ? { ...b, rows: b.rows.filter((_, ri) => ri !== rowIdx) }
                                      : b
                                  )
                                }
                                className="rounded p-0.5 text-sl-muted hover:text-sl-danger-text"
                                aria-label={t('removeRow')}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {!readOnly && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      disabled={block.rows.length >= 40}
                      onClick={() =>
                        updateBlock(block.id, (b) =>
                          b.kind === 'table'
                            ? { ...b, rows: [...b.rows, b.columns.map(() => '')] }
                            : b
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-sl-border bg-sl-surface px-1.5 py-0.5 text-[10px] font-medium text-sl-primary hover:border-sl-accent disabled:opacity-40"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      {t('addRow')}
                    </button>
                    <button
                      type="button"
                      disabled={block.columns.length >= 8}
                      onClick={() =>
                        updateBlock(block.id, (b) =>
                          b.kind === 'table'
                            ? {
                                ...b,
                                columns: [
                                  ...b.columns,
                                  `${locale === 'en' ? 'Col' : 'Spalte'} ${b.columns.length + 1}`,
                                ],
                                rows: b.rows.map((r) => [...r, '']),
                              }
                            : b
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-sl-border bg-sl-surface px-1.5 py-0.5 text-[10px] font-medium text-sl-primary hover:border-sl-accent disabled:opacity-40"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      {t('addColumn')}
                    </button>
                    {block.columns.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) =>
                            b.kind === 'table' && b.columns.length > 1
                              ? {
                                  ...b,
                                  columns: b.columns.slice(0, -1),
                                  rows: b.rows.map((r) => r.slice(0, -1)),
                                }
                              : b
                          )
                        }
                        className="rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-muted hover:text-sl-danger-text"
                      >
                        {t('removeColumn')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Block-Inhalt: Checkliste */}
            {block.kind === 'checklist' && (
              <div className="space-y-1">
                {block.items.map((item) => (
                  <div key={item.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={item.done}
                      disabled={readOnly}
                      onChange={(e) =>
                        updateBlock(block.id, (b) =>
                          b.kind === 'checklist'
                            ? {
                                ...b,
                                items: b.items.map((it) =>
                                  it.id === item.id ? { ...it, done: e.target.checked } : it
                                ),
                              }
                            : b
                        )
                      }
                      className="h-3.5 w-3.5 rounded border-sl-border accent-sl-accent shrink-0"
                    />
                    {readOnly ? (
                      <span
                        className={`flex-1 text-xs ${
                          item.done ? 'line-through text-sl-muted' : 'text-sl-primary'
                        }`}
                      >
                        {item.text || '—'}
                      </span>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={item.text}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'checklist'
                                ? {
                                    ...b,
                                    items: b.items.map((it) =>
                                      it.id === item.id ? { ...it, text: e.target.value } : it
                                    ),
                                  }
                                : b
                            )
                          }
                          placeholder={t('checklistItemPlaceholder')}
                          className={`flex-1 min-w-0 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs hover:border-sl-border focus:border-sl-accent focus:bg-sl-surface focus:outline-none ${
                            item.done ? 'line-through text-sl-muted' : 'text-sl-primary'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'checklist'
                                ? { ...b, items: b.items.filter((it) => it.id !== item.id) }
                                : b
                            )
                          }
                          className="rounded p-0.5 text-sl-muted hover:text-sl-danger-text"
                          aria-label={t('deleteBlock')}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                ))}

                {!readOnly && block.items.length < 40 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateBlock(block.id, (b) =>
                        b.kind === 'checklist'
                          ? {
                              ...b,
                              items: [
                                ...b.items,
                                { id: createBlockId('chk'), text: '', done: false },
                              ],
                            }
                          : b
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-sl-border bg-sl-surface px-1.5 py-0.5 text-[10px] font-medium text-sl-primary hover:border-sl-accent"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    {t('addChecklistItem')}
                  </button>
                )}
              </div>
            )}

            {/* Block-Inhalt: Steckbrief (Key-Value) */}
            {block.kind === 'meta' && (
              <div className="space-y-1">
                {block.entries.map((entry, entryIdx) => (
                  <div key={entryIdx} className="flex items-center gap-1.5">
                    {readOnly ? (
                      <>
                        <span className="w-20 shrink-0 truncate text-[11px] font-semibold text-sl-muted">
                          {entry.key || '—'}
                        </span>
                        <span className="flex-1 text-xs text-sl-primary">
                          {entry.value || '—'}
                        </span>
                      </>
                    ) : (
                      <>
                        <input
                          type="text"
                          value={entry.key}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'meta'
                                ? {
                                    ...b,
                                    entries: b.entries.map((en, ei) =>
                                      ei === entryIdx ? { ...en, key: e.target.value } : en
                                    ),
                                  }
                                : b
                            )
                          }
                          placeholder={t('metaKeyPlaceholder')}
                          className="w-20 shrink-0 rounded border border-transparent bg-sl-surface/70 px-1.5 py-0.5 text-[11px] font-medium text-sl-heading hover:border-sl-border focus:border-sl-accent focus:bg-sl-surface focus:outline-none"
                        />
                        <input
                          type="text"
                          value={entry.value}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'meta'
                                ? {
                                    ...b,
                                    entries: b.entries.map((en, ei) =>
                                      ei === entryIdx ? { ...en, value: e.target.value } : en
                                    ),
                                  }
                                : b
                            )
                          }
                          placeholder={t('metaValuePlaceholder')}
                          className="flex-1 min-w-0 rounded border border-transparent bg-sl-surface/70 px-1.5 py-0.5 text-xs text-sl-primary hover:border-sl-border focus:border-sl-accent focus:bg-sl-surface focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'meta'
                                ? {
                                    ...b,
                                    entries: b.entries.filter((_, ei) => ei !== entryIdx),
                                  }
                                : b
                            )
                          }
                          className="rounded p-0.5 text-sl-muted hover:text-sl-danger-text"
                          aria-label={t('deleteBlock')}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                ))}

                {!readOnly && block.entries.length < 20 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateBlock(block.id, (b) =>
                        b.kind === 'meta'
                          ? { ...b, entries: [...b.entries, { key: '', value: '' }] }
                          : b
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-sl-border bg-sl-surface px-1.5 py-0.5 text-[10px] font-medium text-sl-primary hover:border-sl-accent"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    {t('addMetaField')}
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })}

      {/* Kompakte +Textmodul-Leiste */}
      {canAddMore && (
        <div className="rounded-lg border border-dashed border-sl-border bg-sl-canvas/30 p-2 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-sl-muted">
            {t('addTextModule')}
          </div>
          <div className="flex flex-wrap gap-1">
            {addChoices.map((choice) => (
              <button
                key={choice.kind}
                type="button"
                onClick={() => addBlock(choice.kind)}
                className="inline-flex items-center gap-1 rounded-md border border-sl-border bg-sl-surface px-2 py-1 text-[11px] font-medium text-sl-primary hover:border-sl-accent hover:text-sl-heading transition-colors"
              >
                <Plus className="h-3 w-3 text-sl-accent" />
                {choice.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
