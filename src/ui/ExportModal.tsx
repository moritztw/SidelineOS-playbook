import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileCode2,
  FileDown,
  FileImage,
  FileJson,
  FileText,
  Loader2,
  Printer,
  Puzzle,
  X,
} from 'lucide-react';
import {
  buildPlayExportRecord,
  buildSinglePlayJsonPayload,
  buildStoreZip,
  listRegisteredExportProviders,
  slugifyExportFilename,
  type ExportScopeMode,
  type ExportVisualStyle,
  type PlaybookExportContext,
  type PlaybookExportProvider,
  type PlaybookExportRuntimeInfo,
} from '../domain/export.ts';
import type { PlayRecord, PlaybookRecord } from '../domain/types.ts';
import {
  renderDiagramToPng,
  renderDiagramToSvg,
  triggerBrowserDownload,
} from './diagramExport.ts';
import {
  createPdfmeHandoff,
  fetchPdfmeTemplates,
  PDFME_MAX_RECORDS_PER_EXPORT,
  renderPdfmeDirectPdf,
  type PdfmeExportTemplate,
} from './pdfmeExport.ts';

export interface ExportModalProps {
  open: boolean;
  mode: ExportScopeMode;
  playbook: PlaybookRecord | null;
  plays: PlayRecord[];
  teamName: string;
  season: string;
  locale: 'de' | 'en';
  runtime: PlaybookExportRuntimeInfo;
  t: (key: string) => string;
  onClose: () => void;
  onTriggerBrowserPrint: (playbook: PlaybookRecord | null, plays: PlayRecord[]) => void;
  onExportPlaybookJson?: (playbookId: string) => Promise<void>;
  onDownloadPlayFile?: (playId: string) => Promise<void>;
}

function pdfmeScopeBadge(scopeType: PdfmeExportTemplate['scopeType'], locale: 'de' | 'en'): string {
  if (scopeType === 'user') return locale === 'en' ? 'Personal' : 'Persönlich';
  if (scopeType === 'club') return locale === 'en' ? 'Club' : 'Verein';
  return 'Team';
}

/**
 * Einheitlicher „Drucken / Exportieren“-Dialog für Einzel-Plays und ganze Playbooks.
 * Integriert Browser-Druck, SVG, PNG, JSON, `.play.md`, `sidelineos-pdfme` v0.4.0
 * sowie das offene `PlaybookExportProvider`-Plugin-Interface.
 */
export function ExportModal({
  open,
  mode,
  playbook,
  plays,
  teamName,
  season,
  locale,
  runtime,
  t,
  onClose,
  onTriggerBrowserPrint,
  onExportPlaybookJson,
  onDownloadPlayFile,
}: ExportModalProps) {
  const [style, setStyle] = useState<ExportVisualStyle>('field');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [pdfmeLoading, setPdfmeLoading] = useState(false);
  const [pdfmeAvailable, setPdfmeAvailable] = useState(false);
  const [pdfmeTemplates, setPdfmeTemplates] = useState<PdfmeExportTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');

  const [externalProviders, setExternalProviders] = useState<PlaybookExportProvider[]>([]);

  const targetBaseName = useMemo(() => {
    if (mode === 'play' && plays[0]) {
      return slugifyExportFilename(plays[0].name, 'play');
    }
    return slugifyExportFilename(playbook?.name || 'playbook', 'playbook');
  }, [mode, plays, playbook]);

  // ESC zum Schließen
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busyAction, onClose]);

  // Lazy Discovery für pdfme-Vorlagen und registrierte Dritt-Provider beim Öffnen
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErrorMsg(null);
    setSuccessMsg(null);
    setProgressText(null);
    setPdfmeLoading(true);

    void fetchPdfmeTemplates(runtime, 'playbook').then((res) => {
      if (cancelled) return;
      setPdfmeAvailable(res.available);
      setPdfmeTemplates(res.templates);
      setSelectedTemplateId((prev) =>
        prev && res.templates.some((tpl) => tpl.id === prev)
          ? prev
          : res.templates[0]?.id ?? ''
      );
      setPdfmeLoading(false);
    });

    const candidates = listRegisteredExportProviders(mode);
    void Promise.all(
      candidates.map(async (provider) => {
        if (!provider.isAvailable) return provider;
        try {
          const ok = await provider.isAvailable(runtime);
          return ok ? provider : null;
        } catch {
          return null;
        }
      })
    ).then((resolved) => {
      if (cancelled) return;
      setExternalProviders(resolved.filter((p): p is PlaybookExportProvider => p !== null));
    });

    return () => {
      cancelled = true;
    };
  }, [open, mode, runtime.scopeType, runtime.scopeId, runtime.clubId, runtime.teamId]);

  if (!open) return null;

  const hasPlays = plays.length > 0;
  const isMulti = plays.length > 1;
  const selectedTemplate = pdfmeTemplates.find((tpl) => tpl.id === selectedTemplateId) ?? null;

  const buildUniqueEntryName = (play: PlayRecord, idx: number, ext: string): string => {
    const prefix = String(idx + 1).padStart(2, '0');
    return `${prefix}-${slugifyExportFilename(play.name, `play-${idx + 1}`)}.${ext}`;
  };

  const runAction = async (actionId: string, fn: () => Promise<void>) => {
    setBusyAction(actionId);
    setErrorMsg(null);
    setSuccessMsg(null);
    setProgressText(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export fehlgeschlagen.');
    } finally {
      setBusyAction(null);
      setProgressText(null);
    }
  };

  const handleBrowserPrint = () => {
    if (!hasPlays) return;
    onClose();
    onTriggerBrowserPrint(playbook, plays);
  };

  const handleExportSvg = () =>
    runAction('svg', async () => {
      if (!hasPlays) return;
      if (plays.length === 1) {
        const { svgMarkup } = renderDiagramToSvg(plays[0].diagram, style);
        const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
        triggerBrowserDownload(blob, `${targetBaseName}.svg`);
        setSuccessMsg(t('exportDone'));
        return;
      }

      const encoder = new TextEncoder();
      const entries = [];
      for (let i = 0; i < plays.length; i += 1) {
        setProgressText(`SVG ${i + 1} / ${plays.length}…`);
        const { svgMarkup } = renderDiagramToSvg(plays[i].diagram, style);
        entries.push({
          name: buildUniqueEntryName(plays[i], i, 'svg'),
          data: encoder.encode(svgMarkup),
        });
      }
      const zipBytes = buildStoreZip(entries);
      triggerBrowserDownload(
        new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }),
        `${targetBaseName}-svg.zip`
      );
      setSuccessMsg(`${plays.length} SVGs als ZIP exportiert.`);
    });

  const handleExportPng = () =>
    runAction('png', async () => {
      if (!hasPlays) return;
      if (plays.length === 1) {
        setProgressText('PNG wird gerendert…');
        const { blob } = await renderDiagramToPng(plays[0].diagram, style);
        triggerBrowserDownload(blob, `${targetBaseName}.png`);
        setSuccessMsg(t('exportDone'));
        return;
      }

      const entries = [];
      for (let i = 0; i < plays.length; i += 1) {
        setProgressText(`PNG ${i + 1} / ${plays.length}…`);
        const { blob } = await renderDiagramToPng(plays[i].diagram, style);
        const buf = new Uint8Array(await blob.arrayBuffer());
        entries.push({
          name: buildUniqueEntryName(plays[i], i, 'png'),
          data: buf,
        });
      }
      const zipBytes = buildStoreZip(entries);
      triggerBrowserDownload(
        new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }),
        `${targetBaseName}-png.zip`
      );
      setSuccessMsg(`${plays.length} PNGs als ZIP exportiert.`);
    });

  const handleExportJson = () =>
    runAction('json', async () => {
      if (mode === 'playbook' && playbook && onExportPlaybookJson) {
        await onExportPlaybookJson(playbook.id);
        setSuccessMsg(t('exportDone'));
        return;
      }
      if (plays[0]) {
        const json = buildSinglePlayJsonPayload({
          play: plays[0],
          playbook,
          teamName,
          season,
        });
        triggerBrowserDownload(
          new Blob([json], { type: 'application/json;charset=utf-8' }),
          `${targetBaseName}.play.json`
        );
        setSuccessMsg(t('exportDone'));
      }
    });

  const handleExportPlayMd = () =>
    runAction('playmd', async () => {
      if (plays[0] && onDownloadPlayFile) {
        await onDownloadPlayFile(plays[0].id);
        setSuccessMsg(t('exportDone'));
      }
    });

  const buildPdfmeInputs = async (template: PdfmeExportTemplate): Promise<Record<string, unknown>[]> => {
    const needsDiagramImage =
      !Array.isArray(template.fields) ||
      template.fields.length === 0 ||
      template.fields.some((f) => f.type === 'image' || f.name === 'diagramImage');

    const inputs: Record<string, unknown>[] = [];
    for (let i = 0; i < plays.length; i += 1) {
      let diagramImage: string | undefined;
      if (needsDiagramImage) {
        setProgressText(`Diagramm ${i + 1} / ${plays.length} für pdfme…`);
        const { dataUrl } = await renderDiagramToPng(plays[i].diagram, style, {
          scale: 2,
          maxWidthPx: 1600,
        });
        diagramImage = dataUrl;
      }
      inputs.push(
        buildPlayExportRecord({
          play: plays[i],
          playbook,
          teamName,
          season,
          locale,
          diagramImage,
        })
      );
    }
    return inputs;
  };

  const handlePdfmeDirect = () =>
    runAction('pdfme-direct', async () => {
      if (!selectedTemplate || !hasPlays) return;
      const inputs = await buildPdfmeInputs(selectedTemplate);
      setProgressText('PDF wird in pdfme generiert…');
      const result = await renderPdfmeDirectPdf(runtime, {
        templateId: selectedTemplate.id,
        fileName: targetBaseName,
        inputs,
      });
      triggerBrowserDownload(result.blob, result.fileName);
      setSuccessMsg(`PDF erstellt (${result.pageCount} ${result.pageCount === 1 ? 'Seite' : 'Seiten'}).`);
    });

  const handlePdfmeHandoff = () =>
    runAction('pdfme-handoff', async () => {
      if (!selectedTemplate || !hasPlays) return;
      const inputs = await buildPdfmeInputs(selectedTemplate);
      setProgressText('Übergabe an pdfme wird vorbereitet…');
      const handoff = await createPdfmeHandoff(runtime, {
        templateId: selectedTemplate.id,
        fileName: targetBaseName,
        inputs,
      });
      window.location.assign(handoff.targetUrl);
    });

  const handleRunExternalProvider = (provider: PlaybookExportProvider) =>
    runAction(`provider:${provider.id}`, async () => {
      const exportCtx: PlaybookExportContext = {
        mode,
        style,
        playbook,
        plays,
        teamName,
        season,
        locale,
        runtime,
        renderSvg: async (play, overrideStyle) =>
          renderDiagramToSvg(play.diagram, overrideStyle ?? style).svgMarkup,
        renderPngDataUrl: async (play, overrideStyle) =>
          (await renderDiagramToPng(play.diagram, overrideStyle ?? style)).dataUrl,
        renderPngBlob: async (play, overrideStyle) =>
          (await renderDiagramToPng(play.diagram, overrideStyle ?? style)).blob,
        buildExportRecord: (play, diagramImage) =>
          buildPlayExportRecord({
            play,
            playbook,
            teamName,
            season,
            locale,
            diagramImage,
          }),
      };
      const result = await provider.execute(exportCtx);
      setSuccessMsg(result?.message ?? t('exportDone'));
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="playbook-export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyAction) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-sl-border bg-sl-surface shadow-2xl overflow-hidden">
        {/* Kopfzeile */}
        <div className="flex items-start justify-between gap-3 border-b border-sl-border px-5 py-4">
          <div className="min-w-0">
            <h2
              id="playbook-export-modal-title"
              className="text-base font-semibold text-sl-heading"
            >
              {t('printAndExport')}
            </h2>
            <p className="mt-0.5 truncate text-xs text-sl-muted">
              {mode === 'play' && plays[0]
                ? `${plays[0].name} · ${plays[0].formationName}`
                : `${playbook?.name ?? 'Playbook'} · ${plays.length} ${plays.length === 1 ? 'Play' : 'Plays'}`}
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            aria-label={t('cancel')}
            className="rounded-lg border border-sl-border p-1.5 text-sl-muted hover:bg-sl-elevated hover:text-sl-primary transition-colors disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] overflow-y-auto p-5 space-y-5">
          {/* Diagramm-Stil für SVG / PNG / pdfme */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sl-border bg-sl-elevated/60 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-sl-heading">{t('exportStyleLabel')}</p>
              <p className="text-[11px] text-sl-muted">{t('exportStyleHint')}</p>
            </div>
            <div className="inline-flex rounded-lg border border-sl-border bg-sl-surface p-0.5">
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setStyle('field')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  style === 'field'
                    ? 'bg-sl-accent text-sl-accent-contrast'
                    : 'text-sl-muted hover:text-sl-primary'
                }`}
              >
                {t('exportStyleField')}
              </button>
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setStyle('print')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  style === 'print'
                    ? 'bg-sl-accent text-sl-accent-contrast'
                    : 'text-sl-muted hover:text-sl-primary'
                }`}
              >
                {t('exportStylePrint')}
              </button>
            </div>
          </div>

          {/* Fortschritt / Feedback */}
          {progressText && (
            <div className="flex items-center gap-2 rounded-lg border border-sl-border bg-sl-elevated px-3.5 py-2 text-xs text-sl-primary">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sl-accent" />
              <span>{progressText}</span>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-lg border border-sl-danger bg-sl-surface px-3.5 py-2 text-xs text-sl-danger-text">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="rounded-lg border border-sl-success bg-sl-surface px-3.5 py-2 text-xs text-sl-success-text">
              {successMsg}
            </div>
          )}

          {/* Sektion 1: Integrierte Formate */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-sl-muted">
              {t('exportBuiltinSection')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!hasPlays || Boolean(busyAction)}
                onClick={handleBrowserPrint}
                className="flex items-center gap-3 rounded-xl border border-sl-border bg-sl-surface p-3 text-left hover:bg-sl-elevated transition-colors disabled:opacity-40"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sl-elevated text-sl-heading">
                  <Printer className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-sl-heading">
                    {t('exportBrowserPrint')}
                  </span>
                  <span className="block text-[11px] text-sl-muted">
                    {t('exportBrowserPrintHint')}
                  </span>
                </span>
              </button>

              <button
                type="button"
                disabled={!hasPlays || Boolean(busyAction)}
                onClick={() => void handleExportSvg()}
                className="flex items-center gap-3 rounded-xl border border-sl-border bg-sl-surface p-3 text-left hover:bg-sl-elevated transition-colors disabled:opacity-40"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sl-elevated text-sl-heading">
                  {busyAction === 'svg' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCode2 className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-sl-heading">
                    {isMulti ? t('exportSvgZip') : t('exportSvg')}
                  </span>
                  <span className="block text-[11px] text-sl-muted">
                    {t('exportSvgHint')}
                  </span>
                </span>
              </button>

              <button
                type="button"
                disabled={!hasPlays || Boolean(busyAction)}
                onClick={() => void handleExportPng()}
                className="flex items-center gap-3 rounded-xl border border-sl-border bg-sl-surface p-3 text-left hover:bg-sl-elevated transition-colors disabled:opacity-40"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sl-elevated text-sl-heading">
                  {busyAction === 'png' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileImage className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-sl-heading">
                    {isMulti ? t('exportPngZip') : t('exportPng')}
                  </span>
                  <span className="block text-[11px] text-sl-muted">
                    {t('exportPngHint')}
                  </span>
                </span>
              </button>

              <button
                type="button"
                disabled={(!hasPlays && mode === 'play') || Boolean(busyAction)}
                onClick={() => void handleExportJson()}
                className="flex items-center gap-3 rounded-xl border border-sl-border bg-sl-surface p-3 text-left hover:bg-sl-elevated transition-colors disabled:opacity-40"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sl-elevated text-sl-heading">
                  {busyAction === 'json' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileJson className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-sl-heading">
                    {t('exportJson')}
                  </span>
                  <span className="block text-[11px] text-sl-muted">
                    {mode === 'playbook' ? '.playbook.json' : '.play.json'}
                  </span>
                </span>
              </button>

              {mode === 'play' && onDownloadPlayFile && plays[0] && (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleExportPlayMd()}
                  className="flex items-center gap-3 rounded-xl border border-sl-border bg-sl-surface p-3 text-left hover:bg-sl-elevated transition-colors disabled:opacity-40 sm:col-span-2"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sl-elevated text-sl-heading">
                    {busyAction === 'playmd' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileDown className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-sl-heading">
                      {t('exportPlayMd')}
                    </span>
                    <span className="block text-[11px] text-sl-muted">
                      {t('exportPlayMdHint')}
                    </span>
                  </span>
                </button>
              )}
            </div>
          </section>

          {/* Sektion 2: sidelineos-pdfme Templates (nur sichtbar, wenn pdfme aktiv) */}
          {(pdfmeLoading || pdfmeAvailable) && (
            <section className="space-y-2.5 border-t border-sl-border pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sl-muted">
                  <FileText className="h-3.5 w-3.5" />
                  {t('exportPdfmeSection')}
                </h3>
                {plays.length > PDFME_MAX_RECORDS_PER_EXPORT && (
                  <span className="text-[11px] text-sl-warning-text">
                    Max. {PDFME_MAX_RECORDS_PER_EXPORT} Plays
                  </span>
                )}
              </div>

              {pdfmeLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-sl-border bg-sl-elevated/40 px-3.5 py-3 text-xs text-sl-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t('exportPdfmeLoading')}</span>
                </div>
              ) : pdfmeTemplates.length === 0 ? (
                <div className="rounded-xl border border-sl-border bg-sl-elevated/40 px-3.5 py-3 text-xs text-sl-muted">
                  {t('exportPdfmeEmpty')}
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-sl-border bg-sl-elevated/40 p-3.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-sl-muted">
                      {t('exportPdfmeTemplateLabel')}
                    </span>
                    <select
                      value={selectedTemplateId}
                      disabled={Boolean(busyAction)}
                      onChange={(e) => setSelectedTemplateId(e.target.value)}
                      className="w-full rounded-lg border border-sl-border bg-sl-surface px-3 py-2 text-xs text-sl-primary focus:outline-none focus:border-sl-accent"
                    >
                      {pdfmeTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} ({pdfmeScopeBadge(tpl.scopeType, locale)})
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedTemplate?.description && (
                    <p className="text-[11px] text-sl-muted">{selectedTemplate.description}</p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        !selectedTemplate ||
                        !hasPlays ||
                        plays.length > PDFME_MAX_RECORDS_PER_EXPORT ||
                        Boolean(busyAction)
                      }
                      onClick={() => void handlePdfmeDirect()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sl-accent px-3.5 py-2 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover transition-colors disabled:opacity-40 whitespace-nowrap"
                    >
                      {busyAction === 'pdfme-direct' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {t('exportPdfmeDirect')}
                    </button>

                    <button
                      type="button"
                      disabled={
                        !selectedTemplate ||
                        !hasPlays ||
                        plays.length > PDFME_MAX_RECORDS_PER_EXPORT ||
                        Boolean(busyAction)
                      }
                      onClick={() => void handlePdfmeHandoff()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3.5 py-2 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors disabled:opacity-40 whitespace-nowrap"
                    >
                      {busyAction === 'pdfme-handoff' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="h-3.5 w-3.5" />
                      )}
                      {t('exportPdfmeHandoff')}
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Sektion 3: Weitere registrierte Export-Plugins (z. B. Social Media Plugin) */}
          {externalProviders.length > 0 && (
            <section className="space-y-2.5 border-t border-sl-border pt-4">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sl-muted">
                <Puzzle className="h-3.5 w-3.5" />
                {t('exportPluginsSection')}
              </h3>
              <div className="space-y-2">
                {externalProviders.map((provider) => (
                  <button
                    key={provider.id}
                    type="button"
                    disabled={!hasPlays || Boolean(busyAction)}
                    onClick={() => void handleRunExternalProvider(provider)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-sl-border bg-sl-surface p-3 text-left hover:bg-sl-elevated transition-colors disabled:opacity-40"
                  >
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-sl-heading">
                        {provider.label}
                      </span>
                      {provider.description && (
                        <span className="block text-[11px] text-sl-muted">
                          {provider.description}
                        </span>
                      )}
                    </div>
                    {busyAction === `provider:${provider.id}` ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sl-accent" />
                    ) : provider.badge ? (
                      <span className="shrink-0 rounded-md border border-sl-border bg-sl-elevated px-2 py-0.5 text-[10px] font-medium text-sl-muted">
                        {provider.badge}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
