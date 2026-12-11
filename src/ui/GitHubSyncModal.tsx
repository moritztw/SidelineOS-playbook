import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Download,
  GitBranch,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { FORMATS, PLAY_FORMAT_KEYS } from '../domain/formations.ts';
import {
  DEFAULT_BASEPLAYS_REPO,
  type ConflictResolutionStrategy,
  type GitHubSyncConfigPublic,
  type PublicCatalogEntry,
  type ThreeWaySyncPlan,
} from '../domain/githubSync.ts';
import type { PlayFormatKey, PlaySide, PlaybookRecord } from '../domain/types.ts';
import { playbookApi, type PluginApiFetch } from '../services/playbookApi.ts';

export type GitHubModalTab = 'public' | 'sync';
export type GitHubKindFilter = 'all' | 'formation' | 'play';

interface GitHubSyncModalProps {
  open: boolean;
  initialTab: GitHubModalTab;
  initialKindFilter?: GitHubKindFilter;
  apiFetch: PluginApiFetch;
  playbooks: PlaybookRecord[];
  activePlaybookId: string | null;
  readOnly: boolean;
  locale: 'de' | 'en';
  t: (key: string) => string;
  onClose: () => void;
  onDataChanged: (hint?: { targetPlaybookId?: string | null }) => Promise<void>;
}

export function GitHubSyncModal({
  open,
  initialTab,
  initialKindFilter = 'all',
  apiFetch,
  playbooks,
  activePlaybookId,
  readOnly,
  locale,
  t,
  onClose,
  onDataChanged,
}: GitHubSyncModalProps) {
  const [activeTab, setActiveTab] = useState<GitHubModalTab>(initialTab);

  // --- Tab 1: Base-Plays & Öffentliche Repos ---
  const defaultRepoSlug = `${DEFAULT_BASEPLAYS_REPO.owner}/${DEFAULT_BASEPLAYS_REPO.repo}`;
  const [publicRepoInput, setPublicRepoInput] = useState(defaultRepoSlug);
  const [publicBranch, setPublicBranch] = useState<string>(DEFAULT_BASEPLAYS_REPO.branch);
  const [publicBasePath, setPublicBasePath] = useState('');
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [publicInfo, setPublicInfo] = useState<string | null>(null);
  const [publicEntries, setPublicEntries] = useState<PublicCatalogEntry[]>([]);
  const [publicSource, setPublicSource] = useState<'catalog' | 'tree' | null>(null);
  const [kindFilter, setKindFilter] = useState<GitHubKindFilter>(initialKindFilter);
  const [formatFilter, setFormatFilter] = useState<'ALL' | PlayFormatKey>('ALL');
  const [sideFilter, setSideFilter] = useState<'ALL' | PlaySide>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [targetPlaybookId, setTargetPlaybookId] = useState<string>(activePlaybookId ?? '');
  const [importing, setImporting] = useState(false);

  // --- Tab 2: Eigener GitHub-Sync (Push & Pull) ---
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncInfo, setSyncInfo] = useState<string | null>(null);
  const [config, setConfig] = useState<GitHubSyncConfigPublic | null>(null);
  const [cfgRepoInput, setCfgRepoInput] = useState('');
  const [cfgBranch, setCfgBranch] = useState('main');
  const [cfgBasePath, setCfgBasePath] = useState('');
  const [cfgToken, setCfgToken] = useState('');
  const [cfgAutoSync, setCfgAutoSync] = useState(false);
  const [syncPlan, setSyncPlan] = useState<ThreeWaySyncPlan | null>(null);
  const [headCommitSha, setHeadCommitSha] = useState<string | null>(null);
  const [commitMessage, setCommitMessage] = useState(
    'chore(playbook): Playbooks aus SidelineOS synchronisiert'
  );
  const [conflictChoices, setConflictChoices] = useState<
    Record<string, ConflictResolutionStrategy>
  >({});

  const loadPublicCatalog = useCallback(
    async (refresh = false) => {
      setPublicLoading(true);
      setPublicError(null);
      setPublicInfo(null);
      try {
        const res = await playbookApi.browsePublicGitHubRepo(apiFetch, {
          repo: publicRepoInput.trim() || defaultRepoSlug,
          branch: publicBranch.trim() || 'main',
          basePath: publicBasePath.trim(),
          refresh,
        });
        setPublicEntries(res.entries);
        setPublicSource(res.source);
        setSelectedPaths(new Set());
      } catch (err) {
        setPublicEntries([]);
        setPublicSource(null);
        setPublicError(
          err instanceof Error ? err.message : t('githubPublicLoadError')
        );
      } finally {
        setPublicLoading(false);
      }
    },
    [apiFetch, publicRepoInput, publicBranch, publicBasePath, defaultRepoSlug, t]
  );

  const loadSyncConfig = useCallback(async () => {
    setSyncLoading(true);
    setSyncError(null);
    try {
      const cfg = await playbookApi.getGitHubConfig(apiFetch);
      setConfig(cfg);
      setCfgRepoInput(cfg.configured ? `${cfg.owner}/${cfg.repo}` : '');
      setCfgBranch(cfg.branch || 'main');
      setCfgBasePath(cfg.basePath || '');
      setCfgAutoSync(cfg.autoSync);
      setCfgToken('');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Konfiguration konnte nicht geladen werden.');
    } finally {
      setSyncLoading(false);
    }
  }, [apiFetch]);

  const checkSyncStatus = useCallback(async () => {
    setSyncBusy(true);
    setSyncError(null);
    setSyncInfo(null);
    try {
      const res = await playbookApi.getGitHubSyncStatus(apiFetch);
      setConfig(res.config);
      setSyncPlan(res.plan);
      setHeadCommitSha(res.headCommitSha);
      setConflictChoices((prev) => {
        const next: Record<string, ConflictResolutionStrategy> = {};
        for (const c of res.plan.conflicts) {
          next[c.path] = prev[c.path] ?? 'keep_local';
        }
        return next;
      });
    } catch (err) {
      setSyncPlan(null);
      setSyncError(err instanceof Error ? err.message : 'Sync-Status konnte nicht geprüft werden.');
    } finally {
      setSyncBusy(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setKindFilter(initialKindFilter);
    setTargetPlaybookId(activePlaybookId ?? playbooks[0]?.id ?? '');
    setPublicError(null);
    setPublicInfo(null);
    setSyncError(null);
    setSyncInfo(null);
    setSyncPlan(null);
    if (initialTab === 'public') {
      void loadPublicCatalog(false);
    } else {
      void loadSyncConfig();
    }
  }, [open, initialTab, initialKindFilter, activePlaybookId, playbooks, loadPublicCatalog, loadSyncConfig]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicEntries.filter((entry) => {
      if (kindFilter !== 'all' && entry.kind !== kindFilter) return false;
      if (formatFilter !== 'ALL' && entry.format !== formatFilter) return false;
      if (sideFilter !== 'ALL' && entry.side !== sideFilter) return false;
      if (q) {
        const hay = [
          entry.name,
          entry.formation ?? '',
          entry.playType ?? '',
          entry.descriptionDe ?? '',
          entry.descriptionEn ?? '',
          ...entry.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publicEntries, kindFilter, formatFilter, sideFilter, searchQuery]);

  if (!open) return null;

  const isDefaultBaseplays404 =
    Boolean(publicError) &&
    publicRepoInput.trim().toLowerCase().includes('sidelineos-playbook-baseplays') &&
    (publicError?.includes('404') || publicError?.toLowerCase().includes('nicht gefunden'));

  const toggleSelect = (relPath: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const visiblePaths = filteredEntries.map((e) => e.path);
    const allSelected =
      visiblePaths.length > 0 && visiblePaths.every((p) => selectedPaths.has(p));
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const p of visiblePaths) next.delete(p);
      } else {
        for (const p of visiblePaths) next.add(p);
      }
      return next;
    });
  };

  const handleImportSelected = async () => {
    if (readOnly || selectedPaths.size === 0) return;
    const byPath = new Map(publicEntries.map((e) => [e.path, e]));
    const items = Array.from(selectedPaths)
      .slice(0, 50)
      .map((p) => ({
        kind: byPath.get(p)?.kind ?? (p.endsWith('.formation.json') ? 'formation' : 'play'),
        path: p,
      }));
    setImporting(true);
    setPublicError(null);
    setPublicInfo(null);
    try {
      const res = await playbookApi.importFromPublicGitHubRepo(apiFetch, {
        repo: publicRepoInput.trim() || defaultRepoSlug,
        branch: publicBranch.trim() || 'main',
        basePath: publicBasePath.trim(),
        targetPlaybookId: targetPlaybookId || null,
        items,
      });
      await onDataChanged({ targetPlaybookId: res.targetPlaybookId });
      setSelectedPaths(new Set());
      const parts: string[] = [];
      if (res.importedFormations > 0) parts.push(`${res.importedFormations} Formationen`);
      if (res.importedPlays > 0) parts.push(`${res.importedPlays} Plays`);
      setPublicInfo(
        parts.length > 0
          ? `${t('githubImportDone')}: ${parts.join(', ')}.`
          : 'Keine neuen Elemente importiert.'
      );
      if (res.errors.length > 0) {
        setPublicError(res.errors.slice(0, 3).join(' · '));
      }
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Import fehlgeschlagen.');
    } finally {
      setImporting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !cfgRepoInput.trim()) return;
    setSyncBusy(true);
    setSyncError(null);
    setSyncInfo(null);
    try {
      const saved = await playbookApi.saveGitHubConfig(apiFetch, {
        repoInput: cfgRepoInput.trim(),
        branch: cfgBranch.trim() || 'main',
        basePath: cfgBasePath.trim(),
        token: cfgToken.trim() || undefined,
        autoSync: cfgAutoSync,
      });
      setConfig(saved);
      setCfgToken('');
      setSyncInfo(t('githubConfigSaved'));
      if (saved.configured && saved.hasToken) {
        await checkSyncStatus();
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDeleteConfig = async () => {
    if (readOnly) return;
    setSyncBusy(true);
    setSyncError(null);
    setSyncInfo(null);
    try {
      await playbookApi.deleteGitHubConfig(apiFetch);
      setConfig({
        configured: false,
        owner: '',
        repo: '',
        branch: 'main',
        basePath: '',
        hasToken: false,
        tokenHint: '',
        autoSync: false,
        lastSyncAt: null,
        lastCommitSha: null,
      });
      setCfgRepoInput('');
      setCfgBranch('main');
      setCfgBasePath('');
      setCfgToken('');
      setCfgAutoSync(false);
      setSyncPlan(null);
      setHeadCommitSha(null);
      setSyncInfo(t('githubConfigRemoved'));
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Verbindung konnte nicht getrennt werden.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePush = async () => {
    if (readOnly || !syncPlan) return;
    const resolveKeepLocalPaths = syncPlan.conflicts
      .filter((c) => conflictChoices[c.path] === 'keep_local')
      .map((c) => c.path);
    setSyncBusy(true);
    setSyncError(null);
    setSyncInfo(null);
    try {
      const res = await playbookApi.pushToGitHub(apiFetch, {
        message: commitMessage.trim() || undefined,
        resolveKeepLocalPaths,
      });
      setSyncInfo(
        res.pushed > 0
          ? `${res.pushed} Datei(en) als 1 Commit gepusht (${res.commitSha.slice(0, 7)}).`
          : res.message ?? 'Bereits synchron.'
      );
      await checkSyncStatus();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Push fehlgeschlagen.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePull = async () => {
    if (readOnly || !syncPlan) return;
    const resolutions: Record<string, ConflictResolutionStrategy> = {};
    for (const c of syncPlan.conflicts) {
      const choice = conflictChoices[c.path];
      if (choice === 'take_remote' || choice === 'duplicate') {
        resolutions[c.path] = choice;
      }
    }
    setSyncBusy(true);
    setSyncError(null);
    setSyncInfo(null);
    try {
      const res = await playbookApi.pullFromGitHub(apiFetch, {
        defaultPlaybookId: activePlaybookId,
        resolutions,
      });
      await onDataChanged();
      setSyncInfo(
        `Pull abgeschlossen: ${res.pulledPlays} Play(s), ${res.pulledFormations} Formation(en).`
      );
      if (res.errors.length > 0) {
        setSyncError(res.errors.slice(0, 3).join(' · '));
      }
      await checkSyncStatus();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Pull fehlgeschlagen.');
    } finally {
      setSyncBusy(false);
    }
  };

  const selectedCount = selectedPaths.size;
  const hasPushableItems =
    Boolean(syncPlan) &&
    ((syncPlan?.toPush.length ?? 0) > 0 ||
      (syncPlan?.conflicts.some((c) => conflictChoices[c.path] === 'keep_local') ?? false));
  const hasPullableItems =
    Boolean(syncPlan) &&
    ((syncPlan?.toPull.length ?? 0) > 0 ||
      (syncPlan?.conflicts.some(
        (c) => conflictChoices[c.path] === 'take_remote' || conflictChoices[c.path] === 'duplicate'
      ) ?? false));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('githubModalTitle')}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl border border-sl-border bg-sl-surface shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Kopfzeile */}
        <div className="flex items-center justify-between gap-3 border-b border-sl-border px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="h-4 w-4 text-sl-accent shrink-0" />
            <h2 className="text-sm font-semibold text-sl-heading truncate">
              {t('githubModalTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cancel')}
            className="rounded-md p-1 text-sl-muted hover:bg-sl-elevated hover:text-sl-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab-Umschalter */}
        <div className="flex items-center gap-1 border-b border-sl-border bg-sl-canvas px-5 py-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('public');
              if (publicEntries.length === 0 && !publicLoading) {
                void loadPublicCatalog(false);
              }
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'public'
                ? 'bg-sl-elevated text-sl-heading'
                : 'text-sl-muted hover:text-sl-primary'
            }`}
          >
            {t('githubTabPublic')}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('sync');
              if (!config && !syncLoading) {
                void loadSyncConfig();
              }
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'sync'
                ? 'bg-sl-elevated text-sl-heading'
                : 'text-sl-muted hover:text-sl-primary'
            }`}
          >
            {t('githubTabSync')}
          </button>
        </div>

        {/* Inhalt */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'public' ? (
            <>
              {/* Repo-Auswahl */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadPublicCatalog(true);
                }}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
              >
                <div className="sm:col-span-5">
                  <label className="block text-[11px] text-sl-muted mb-1">
                    {t('githubRepoLabel')}
                  </label>
                  <input
                    type="text"
                    value={publicRepoInput}
                    onChange={(e) => setPublicRepoInput(e.target.value)}
                    placeholder="moritztw/sidelineos-playbook-baseplays"
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-sl-muted mb-1">Branch</label>
                  <input
                    type="text"
                    value={publicBranch}
                    onChange={(e) => setPublicBranch(e.target.value)}
                    placeholder="main"
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-sl-muted mb-1">
                    {t('githubBasePathLabel')}
                  </label>
                  <input
                    type="text"
                    value={publicBasePath}
                    onChange={(e) => setPublicBasePath(e.target.value)}
                    placeholder="(optional)"
                    className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={publicLoading}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-sl-accent px-3 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${publicLoading ? 'animate-spin' : ''}`} />
                    {t('githubLoadRepo')}
                  </button>
                </div>
              </form>

              {publicInfo && (
                <div className="rounded-lg border border-sl-border bg-sl-elevated px-3.5 py-2 text-xs text-sl-success-text">
                  {publicInfo}
                </div>
              )}

              {publicError && (
                <div className="rounded-lg border border-sl-danger bg-sl-canvas px-3.5 py-2.5 text-xs text-sl-danger-text space-y-1">
                  <p>{publicError}</p>
                  {isDefaultBaseplays404 && (
                    <p className="text-sl-muted">
                      Hinweis: Das offizielle Repository{' '}
                      <code className="font-mono">moritztw/sidelineos-playbook-baseplays</code>{' '}
                      kann aus <code className="font-mono">build-release/sidelineos-playbook-baseplays/</code>{' '}
                      oder über <code className="font-mono">docs/AI_HANDSHAKE_BASEPLAYS.md</code> initialisiert werden.
                      Jedes andere öffentliche GitHub-Repo mit <code className="font-mono">.play.md</code>- oder{' '}
                      <code className="font-mono">.formation.json</code>-Dateien funktioniert sofort.
                    </p>
                  )}
                </div>
              )}

              {/* Filterzeile */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-md border border-sl-border bg-sl-canvas p-0.5">
                  {(
                    [
                      { value: 'all', label: 'Alle' },
                      { value: 'formation', label: t('tabFormations') },
                      { value: 'play', label: 'Plays' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setKindFilter(opt.value)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        kindFilter === opt.value
                          ? 'bg-sl-elevated text-sl-heading'
                          : 'text-sl-muted hover:text-sl-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <select
                  value={formatFilter}
                  onChange={(e) => setFormatFilter(e.target.value as 'ALL' | PlayFormatKey)}
                  className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  <option value="ALL">Alle Formate</option>
                  {PLAY_FORMAT_KEYS.map((fk) => (
                    <option key={fk} value={fk}>
                      {FORMATS[fk].labelDe}
                    </option>
                  ))}
                </select>

                <select
                  value={sideFilter}
                  onChange={(e) => setSideFilter(e.target.value as 'ALL' | PlaySide)}
                  className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                >
                  <option value="ALL">{t('allUnits')}</option>
                  <option value="offense">{t('offense')}</option>
                  <option value="defense">{t('defense')}</option>
                  <option value="special_teams">{t('specialTeams')}</option>
                </select>

                <div className="relative flex-1 min-w-[160px]">
                  <Search className="h-3.5 w-3.5 text-sl-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    className="w-full rounded-md border border-sl-border bg-sl-canvas pl-8 pr-2.5 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Ergebnisliste */}
              {publicLoading ? (
                <p className="py-8 text-center text-xs text-sl-muted">
                  Repository wird geladen…
                </p>
              ) : filteredEntries.length === 0 ? (
                <p className="py-8 text-center text-xs text-sl-muted">
                  Keine passenden Plays oder Formationen gefunden.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sl-muted">
                    <button
                      type="button"
                      onClick={toggleSelectAllVisible}
                      className="text-sl-primary hover:underline"
                    >
                      Alle sichtbaren ({filteredEntries.length}) an-/abwählen
                    </button>
                    <span>
                      Quelle: {publicSource === 'catalog' ? 'catalog.json' : 'GitHub-Dateibaum'}
                    </span>
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-sl-border rounded-lg border border-sl-border bg-sl-canvas">
                    {filteredEntries.map((entry) => {
                      const checked = selectedPaths.has(entry.path);
                      const desc = locale === 'en' ? entry.descriptionEn || entry.descriptionDe : entry.descriptionDe || entry.descriptionEn;
                      return (
                        <label
                          key={entry.path}
                          className="flex items-start gap-3 px-3 py-2 cursor-pointer hover:bg-sl-elevated/60"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={readOnly}
                            onChange={() => toggleSelect(entry.path)}
                            className="mt-0.5 rounded border-sl-border"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-sl-heading">
                                {entry.name}
                              </span>
                              <span className="rounded border border-sl-border bg-sl-surface px-1.5 py-0.5 text-[10px] text-sl-muted">
                                {entry.kind === 'formation' ? 'Formation' : 'Play'}
                              </span>
                              {entry.format && (
                                <span className="text-[11px] text-sl-muted">
                                  {FORMATS[entry.format]?.labelDe ?? entry.format}
                                </span>
                              )}
                              {entry.side && (
                                <span className="text-[11px] text-sl-muted">
                                  · {entry.side === 'special_teams' ? t('specialTeams') : entry.side === 'defense' ? t('defense') : t('offense')}
                                </span>
                              )}
                            </div>
                            {desc && (
                              <p className="text-[11px] text-sl-muted mt-0.5 truncate">{desc}</p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Import-Footer */}
              {!readOnly && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sl-border pt-3">
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-sl-muted whitespace-nowrap">
                      {t('githubTargetPlaybook')}:
                    </label>
                    <select
                      value={targetPlaybookId}
                      onChange={(e) => setTargetPlaybookId(e.target.value)}
                      className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                    >
                      <option value="">Automatisch (passendes Playbook)</option>
                      {playbooks.map((pb) => (
                        <option key={pb.id} value={pb.id}>
                          {pb.name} ({FORMATS[pb.format]?.labelDe ?? pb.format})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={importing || selectedCount === 0}
                    onClick={() => void handleImportSelected()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {importing
                      ? 'Importiert…'
                      : `${t('githubImportSelected')} (${selectedCount})`}
                  </button>
                </div>
              )}
            </>
          ) : (
            /* Tab 2: Eigener GitHub-Sync (Push & Pull) */
            <>
              {readOnly && (
                <div className="rounded-lg border border-sl-border bg-sl-elevated px-3.5 py-2 text-xs text-sl-warning-text">
                  {t('readOnlyHint')}
                </div>
              )}

              {syncInfo && (
                <div className="rounded-lg border border-sl-border bg-sl-elevated px-3.5 py-2 text-xs text-sl-success-text">
                  {syncInfo}
                </div>
              )}

              {syncError && (
                <div className="rounded-lg border border-sl-danger bg-sl-canvas px-3.5 py-2 text-xs text-sl-danger-text">
                  {syncError}
                </div>
              )}

              <form
                onSubmit={handleSaveConfig}
                className="rounded-lg border border-sl-border bg-sl-canvas p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-sl-heading">
                    {t('githubSyncConfigTitle')}
                  </h3>
                  {config?.configured && !readOnly && (
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => void handleDeleteConfig()}
                      className="inline-flex items-center gap-1 text-xs text-sl-danger-text hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      {t('githubDisconnect')}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-sl-muted mb-1">
                      {t('githubRepoLabel')}
                    </label>
                    <input
                      type="text"
                      required
                      disabled={readOnly}
                      value={cfgRepoInput}
                      onChange={(e) => setCfgRepoInput(e.target.value)}
                      placeholder="owner/mein-playbook-repo"
                      className="w-full rounded-md border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-sl-muted mb-1">Branch</label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={cfgBranch}
                        onChange={(e) => setCfgBranch(e.target.value)}
                        placeholder="main"
                        className="w-full rounded-md border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-sl-muted mb-1">
                        {t('githubBasePathLabel')}
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={cfgBasePath}
                        onChange={(e) => setCfgBasePath(e.target.value)}
                        placeholder="(optional)"
                        className="w-full rounded-md border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] text-sl-muted mb-1">
                      {t('githubTokenLabel')}
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      disabled={readOnly}
                      value={cfgToken}
                      onChange={(e) => setCfgToken(e.target.value)}
                      placeholder={
                        config?.hasToken
                          ? `Gespeichert (${config.tokenHint}) — leer lassen zum Behalten`
                          : 'github_pat_… (Contents: Read & Write)'
                      }
                      className="w-full rounded-md border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none disabled:opacity-60"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-sl-primary cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={cfgAutoSync}
                        onChange={(e) => setCfgAutoSync(e.target.checked)}
                      />
                      Auto-Sync aktivieren
                    </label>

                    {!readOnly && (
                      <button
                        type="submit"
                        disabled={syncBusy}
                        className="inline-flex items-center gap-1.5 rounded-md bg-sl-accent px-3.5 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {t('savePlay')}
                      </button>
                    )}
                  </div>
                </div>

                {config?.lastSyncAt && (
                  <p className="text-[11px] text-sl-muted">
                    Letzter Sync: {new Date(config.lastSyncAt).toLocaleString(locale === 'en' ? 'en-US' : 'de-DE')}
                    {config.lastCommitSha ? ` · Commit ${config.lastCommitSha.slice(0, 7)}` : ''}
                  </p>
                )}
              </form>

              {/* Sync-Status & Push/Pull */}
              {config?.configured && config.hasToken && !readOnly && (
                <div className="rounded-lg border border-sl-border bg-sl-canvas p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-sl-heading">
                      {t('githubSyncStatusTitle')}
                      {headCommitSha ? (
                        <span className="ml-2 font-mono font-normal text-sl-muted">
                          HEAD {headCommitSha.slice(0, 7)}
                        </span>
                      ) : null}
                    </h3>
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => void checkSyncStatus()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-sl-border bg-sl-surface px-3 py-1 text-xs font-medium text-sl-primary hover:bg-sl-elevated disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                      {t('githubCheckStatus')}
                    </button>
                  </div>

                  {syncPlan ? (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                        <div className="rounded-md border border-sl-border bg-sl-surface p-2">
                          <p className="text-base font-semibold text-sl-heading tabular-nums">
                            {syncPlan.toPush.length}
                          </p>
                          <p className="text-[11px] text-sl-muted">Zu pushen</p>
                        </div>
                        <div className="rounded-md border border-sl-border bg-sl-surface p-2">
                          <p className="text-base font-semibold text-sl-heading tabular-nums">
                            {syncPlan.toPull.length}
                          </p>
                          <p className="text-[11px] text-sl-muted">Zu pullen</p>
                        </div>
                        <div className="rounded-md border border-sl-border bg-sl-surface p-2">
                          <p className="text-base font-semibold text-sl-warning-text tabular-nums">
                            {syncPlan.conflicts.length}
                          </p>
                          <p className="text-[11px] text-sl-muted">Konflikte</p>
                        </div>
                        <div className="rounded-md border border-sl-border bg-sl-surface p-2">
                          <p className="text-base font-semibold text-sl-success-text tabular-nums">
                            {syncPlan.unchangedCount}
                          </p>
                          <p className="text-[11px] text-sl-muted">Synchron</p>
                        </div>
                      </div>

                      {/* Konflikte einzeln lösen */}
                      {syncPlan.conflicts.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-sl-warning-text">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Konflikte auflösen ({syncPlan.conflicts.length})
                          </div>
                          <div className="divide-y divide-sl-border rounded-md border border-sl-border bg-sl-surface">
                            {syncPlan.conflicts.map((conflict) => (
                              <div
                                key={conflict.path}
                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium text-sl-heading truncate">
                                    {conflict.label}
                                  </p>
                                  <p className="text-[11px] font-mono text-sl-muted truncate">
                                    {conflict.path}
                                  </p>
                                </div>
                                <select
                                  value={conflictChoices[conflict.path] ?? 'keep_local'}
                                  onChange={(e) =>
                                    setConflictChoices((prev) => ({
                                      ...prev,
                                      [conflict.path]: e.target
                                        .value as ConflictResolutionStrategy,
                                    }))
                                  }
                                  className="rounded-md border border-sl-border bg-sl-canvas px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                                >
                                  <option value="keep_local">Lokal behalten (bei Push)</option>
                                  <option value="take_remote">GitHub übernehmen (bei Pull)</option>
                                  <option value="duplicate">Als Kopie anlegen (bei Pull)</option>
                                </select>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Push & Pull Aktionen */}
                      <div className="space-y-2 pt-1">
                        <div>
                          <label className="block text-[11px] text-sl-muted mb-1">
                            Commit-Nachricht
                          </label>
                          <input
                            type="text"
                            value={commitMessage}
                            onChange={(e) => setCommitMessage(e.target.value)}
                            className="w-full rounded-md border border-sl-border bg-sl-surface px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={syncBusy || !hasPullableItems}
                            onClick={() => void handlePull()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3.5 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated disabled:opacity-50"
                          >
                            <ArrowDownToLine className="h-3.5 w-3.5" />
                            {t('githubPullNow')}
                          </button>
                          <button
                            type="button"
                            disabled={syncBusy || !hasPushableItems}
                            onClick={() => void handlePush()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-50"
                          >
                            <ArrowUpFromLine className="h-3.5 w-3.5" />
                            {t('githubPushNow')}
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-sl-muted">
                      Klicke auf „{t('githubCheckStatus')}“, um lokale und GitHub-Änderungen zu vergleichen.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
