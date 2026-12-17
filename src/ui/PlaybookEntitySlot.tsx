import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { PluginEntitySlotProps } from '@sidelineos/plugin-sdk';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ExternalLink,
  LayoutGrid,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AttachmentItemType, PlaybookAttachmentRecord } from '../domain/attachments.ts';
import { playbookApi, type AttachmentPickerCatalog } from '../services/playbookApi.ts';
import { translatePlaybook } from './i18n.ts';

function formatShortDate(iso: string | null | undefined, locale: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString(locale === 'en' ? 'en-US' : 'de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * Generischer SDK-v3.0-EntitySlot (Option 4B):
 * Ermöglicht das Anhängen von 1..n Playbooks, Drillbooks, Taktik-Büchern oder einzelnen Boards
 * an beliebige SidelineOS-Entitäten (z. B. Kalender-Termine, Meetings, Trainingspläne).
 * Gelöschte Originale bleiben sichtbar als „Gelöscht“-Eintrag mit Snapshot-Titel (kein toter Link).
 */
export function PlaybookEntitySlot({
  entityType,
  entityUri,
  entityMeta,
  ctx,
}: PluginEntitySlotProps) {
  const t = useCallback((key: string) => translatePlaybook(ctx.locale, key), [ctx.locale]);

  const scopeType = ctx.activeScope?.type ?? (ctx.space ? 'space' : 'user');
  const scopeId =
    scopeType === 'user'
      ? ctx.user?.uuid ?? ''
      : ctx.activeScope?.spaceId ?? ctx.space?.id ?? '';

  const isLocked =
    scopeType === 'space' && (ctx.space?.status === 'LOCKED' || Boolean(ctx.lockInfo));
  const isArchived = scopeType === 'space' && ctx.space?.status === 'ARCHIVED';
  const canWrite =
    !ctx.isReadOnly &&
    !isLocked &&
    !isArchived &&
    (scopeType === 'user'
      ? Boolean(ctx.user?.uuid && scopeId === ctx.user.uuid)
      : ctx.effectiveRole === 'SPACE_ADMIN' || ctx.effectiveRole === 'STAFF');

  const [attachments, setAttachments] = useState<PlaybookAttachmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'playbooks' | 'plays'>('playbooks');
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerNote, setPickerNote] = useState('');
  const [catalog, setCatalog] = useState<AttachmentPickerCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  const loadAttachments = useCallback(async () => {
    if (!entityUri) {
      setAttachments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await playbookApi.listAttachments(ctx.apiFetch, entityUri);
      setAttachments(res.attachments);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verknüpfungen konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [ctx.apiFetch, entityUri]);

  useEffect(() => {
    void loadAttachments();
  }, [loadAttachments]);

  const openPicker = async () => {
    setPickerOpen(true);
    setSelectedKeys(new Set());
    setPickerNote('');
    setPickerSearch('');
    if (!catalog) {
      setCatalogLoading(true);
      try {
        const data = await playbookApi.listAttachmentPickerCatalog(ctx.apiFetch);
        setCatalog(data);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Katalog konnte nicht geladen werden.');
      } finally {
        setCatalogLoading(false);
      }
    }
  };

  const toggleSelection = (itemType: AttachmentItemType, itemId: string) => {
    const key = `${itemType}:${itemId}`;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleAttachSelected = async () => {
    if (selectedKeys.size === 0 || !entityUri) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const items = [...selectedKeys].map((key) => {
        const idx = key.indexOf(':');
        return {
          itemType: key.slice(0, idx) as AttachmentItemType,
          itemId: key.slice(idx + 1),
          note: pickerNote.trim(),
        };
      });
      await playbookApi.addAttachments(ctx.apiFetch, {
        targetUri: entityUri,
        targetType: entityType,
        targetLabel: typeof entityMeta?.title === 'string' ? entityMeta.title : '',
        items,
      });
      setPickerOpen(false);
      setSelectedKeys(new Set());
      setPickerNote('');
      await loadAttachments();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verknüpfung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    setErrorMsg(null);
    try {
      await playbookApi.deleteAttachment(ctx.apiFetch, attachmentId);
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verknüpfung konnte nicht entfernt werden.');
    }
  };

  const handleOpenAttachment = (att: PlaybookAttachmentRecord) => {
    if (att.isDeleted || !att.uri) return;
    if (ctx.navigateToUri) {
      ctx.navigateToUri(att.uri);
      return;
    }
    ctx.navigateToView(att.itemType === 'playbook' ? 'playbooks' : 'editor');
  };

  const existingActiveKeys = useMemo(
    () =>
      new Set(
        attachments.filter((a) => !a.isDeleted).map((a) => `${a.itemType}:${a.itemId}`)
      ),
    [attachments]
  );

  const normalizedSearch = pickerSearch.trim().toLowerCase();
  const filteredBooks = useMemo(() => {
    const list = catalog?.playbooks ?? [];
    if (!normalizedSearch) return list;
    return list.filter((pb) =>
      `${pb.name} ${pb.season} ${pb.unit} ${pb.bookType} ${pb.sport}`
        .toLowerCase()
        .includes(normalizedSearch)
    );
  }, [catalog, normalizedSearch]);

  const filteredPlays = useMemo(() => {
    const list = catalog?.plays ?? [];
    if (!normalizedSearch) return list;
    return list.filter((p) =>
      `${p.name} ${p.playbookName} ${p.formationName}`.toLowerCase().includes(normalizedSearch)
    );
  }, [catalog, normalizedSearch]);

  return (
    <div className="playbook-plugin-root">
      <section className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="h-4 w-4 text-sl-accent shrink-0" />
            <h3 className="text-sm font-semibold text-sl-heading truncate">{t('slotTitle')}</h3>
            {attachments.length > 0 && (
              <span className="rounded-md bg-sl-elevated px-1.5 py-0.5 text-[11px] font-medium text-sl-muted">
                {attachments.length}
              </span>
            )}
          </div>

          {canWrite && (
            <button
              type="button"
              onClick={() => (pickerOpen ? setPickerOpen(false) : void openPicker())}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors"
            >
              {pickerOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {pickerOpen ? t('cancel') : t('slotAttachButton')}
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-sl-danger bg-sl-canvas px-3 py-2 text-xs text-sl-danger-text">
            {errorMsg}
          </div>
        )}

        {/* Mehrfach-Auswahl zum Verknüpfen von Büchern & einzelnen Boards */}
        {pickerOpen && canWrite && (
          <div className="rounded-lg border border-sl-border bg-sl-canvas p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-sl-heading">{t('slotPickerTitle')}</span>
              <div className="inline-flex rounded-lg border border-sl-border bg-sl-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setPickerTab('playbooks')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    pickerTab === 'playbooks'
                      ? 'bg-sl-elevated text-sl-heading'
                      : 'text-sl-muted hover:text-sl-primary'
                  }`}
                >
                  {t('slotPickerBooks')} ({catalog?.playbooks.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setPickerTab('plays')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    pickerTab === 'plays'
                      ? 'bg-sl-elevated text-sl-heading'
                      : 'text-sl-muted hover:text-sl-primary'
                  }`}
                >
                  {t('slotPickerBoards')} ({catalog?.plays.length ?? 0})
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-sl-muted" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder={t('slotSearchPlaceholder')}
                className="w-full rounded-md border border-sl-border bg-sl-surface pl-8 pr-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              />
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
              {catalogLoading ? (
                <p className="py-4 text-center text-xs text-sl-muted">{t('slotLoading')}</p>
              ) : pickerTab === 'playbooks' ? (
                filteredBooks.length === 0 ? (
                  <p className="py-4 text-center text-xs text-sl-muted">{t('slotPickerEmpty')}</p>
                ) : (
                  filteredBooks.map((pb) => {
                    const key = `playbook:${pb.id}`;
                    const checked = selectedKeys.has(key);
                    const alreadyLinked = existingActiveKeys.has(key);
                    return (
                      <button
                        key={pb.id}
                        type="button"
                        onClick={() => toggleSelection('playbook', pb.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                          checked
                            ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                            : 'border-sl-border bg-sl-surface text-sl-primary hover:bg-sl-elevated/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                                : 'border-sl-border bg-sl-canvas'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <BookOpen className="h-3.5 w-3.5 text-sl-muted shrink-0" />
                          <span className="truncate font-medium">{pb.name}</span>
                        </div>
                        <span className="text-[11px] text-sl-muted shrink-0">
                          {pb.playCount} · {pb.season}
                          {alreadyLinked ? ' ✓' : ''}
                        </span>
                      </button>
                    );
                  })
                )
              ) : filteredPlays.length === 0 ? (
                <p className="py-4 text-center text-xs text-sl-muted">{t('slotPickerEmpty')}</p>
              ) : (
                filteredPlays.map((play) => {
                  const key = `play:${play.id}`;
                  const checked = selectedKeys.has(key);
                  const alreadyLinked = existingActiveKeys.has(key);
                  return (
                    <button
                      key={play.id}
                      type="button"
                      onClick={() => toggleSelection('play', play.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                        checked
                          ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                          : 'border-sl-border bg-sl-surface text-sl-primary hover:bg-sl-elevated/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                              : 'border-sl-border bg-sl-canvas'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <LayoutGrid className="h-3.5 w-3.5 text-sl-muted shrink-0" />
                        <span className="truncate font-medium">{play.name}</span>
                      </div>
                      <span className="text-[11px] text-sl-muted truncate max-w-[140px]">
                        {play.playbookName}
                        {alreadyLinked ? ' ✓' : ''}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={pickerNote}
                onChange={(e) => setPickerNote(e.target.value)}
                placeholder={t('slotPickerNotePlaceholder')}
                maxLength={300}
                className="flex-1 min-w-[160px] rounded-md border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              />
              <button
                type="button"
                disabled={selectedKeys.size === 0 || submitting}
                onClick={() => void handleAttachSelected()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-40 transition-colors"
              >
                {t('slotPickerConfirm')}
                {selectedKeys.size > 0 ? ` (${selectedKeys.size})` : ''}
              </button>
            </div>
          </div>
        )}

        {/* Liste der verknüpften Bücher & Boards (inkl. Tombstones für gelöschte Elemente) */}
        {loading ? (
          <p className="py-3 text-xs text-sl-muted">{t('slotLoading')}</p>
        ) : attachments.length === 0 ? (
          <p className="py-2 text-xs text-sl-muted">{t('slotEmpty')}</p>
        ) : (
          <div className="space-y-2">
            {attachments.map((att) => {
              if (att.isDeleted) {
                const deletedDate = formatShortDate(att.deletedAt, ctx.locale);
                return (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-sl-border bg-sl-canvas px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="h-4 w-4 text-sl-danger-text shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-sl-muted line-through">
                            {att.title}
                          </span>
                          <span className="rounded border border-sl-danger px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sl-danger-text">
                            {t('slotDeletedBadge')}
                          </span>
                        </div>
                        <p className="text-[11px] text-sl-muted">
                          {t('slotDeletedHint')}
                          {deletedDate ? ` · ${deletedDate}` : ''}
                          {att.note ? ` · ${att.note}` : ''}
                        </p>
                      </div>
                    </div>

                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteAttachment(att.id)}
                        title={t('slotRemoveAttachment')}
                        className="rounded-md p-1.5 text-sl-muted hover:bg-sl-elevated hover:text-sl-danger-text transition-colors shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={att.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-sl-border bg-sl-canvas px-3 py-2 hover:bg-sl-elevated/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenAttachment(att)}
                    className="flex flex-1 items-center gap-2.5 min-w-0 text-left"
                  >
                    {att.itemType === 'playbook' ? (
                      <BookOpen className="h-4 w-4 text-sl-accent shrink-0" />
                    ) : (
                      <LayoutGrid className="h-4 w-4 text-sl-accent shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-sl-heading">
                          {att.title}
                        </span>
                        <span className="rounded bg-sl-elevated px-1.5 py-0.5 text-[10px] font-medium text-sl-muted">
                          {att.itemType === 'playbook' ? t('slotBookBadge') : t('slotBoardBadge')}
                        </span>
                        {att.itemType === 'playbook' && typeof att.playCount === 'number' && (
                          <span className="text-[11px] text-sl-muted">
                            {att.playCount} Boards
                          </span>
                        )}
                        {att.itemType === 'play' && att.formationName && (
                          <span className="text-[11px] text-sl-muted truncate">
                            {att.formationName}
                          </span>
                        )}
                      </div>
                      {(att.playbookName || att.note) && (
                        <p className="truncate text-[11px] text-sl-muted">
                          {[att.playbookName, att.note].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 text-sl-muted shrink-0" />
                  </button>

                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteAttachment(att.id)}
                      title={t('slotRemoveAttachment')}
                      className="rounded-md p-1.5 text-sl-muted hover:bg-sl-elevated hover:text-sl-danger-text transition-colors shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
