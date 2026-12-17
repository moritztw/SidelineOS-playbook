import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PluginAnsichtProps,
  PluginManifest,
  SidelinePlugin,
} from '@sidelineos/plugin-sdk';
import manifest from '../plugin.json';
import type {
  FormationRecord,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookRecord,
  PlaybookScopeType,
  PlaybookVisibility,
  PlayerTuple,
  WorkspaceTarget,
} from './domain/types.ts';
import {
  registerPlaybookExportProvider,
  type ExportScopeMode,
  type PlaybookExportProvider,
} from './domain/export.ts';
import { playbookApi } from './services/playbookApi.ts';
import { ExportModal } from './ui/ExportModal.tsx';
import { FieldEditor } from './ui/FieldEditor.tsx';
import { FormationLibraryView } from './ui/FormationLibraryView.tsx';
import {
  GitHubSyncModal,
  type GitHubKindFilter,
  type GitHubModalTab,
} from './ui/GitHubSyncModal.tsx';
import { translatePlaybook } from './ui/i18n.ts';
import { PlaybookManager } from './ui/PlaybookManager.tsx';
import { PrintPlaybookView } from './ui/PrintPlaybookView.tsx';
import { ProfilePlaybooksTab } from './ui/ProfilePlaybooksTab.tsx';

function PlaybookMainView({ ctx }: PluginAnsichtProps) {
  const t = useCallback(
    (key: string) => translatePlaybook(ctx.locale, key),
    [ctx.locale]
  );

  const scopeType: PlaybookScopeType =
    ctx.activeScope?.type ?? (ctx.space ? 'space' : 'user');
  const scopeId =
    scopeType === 'user'
      ? ctx.user?.uuid ?? ''
      : ctx.activeScope?.spaceId ?? ctx.space?.id ?? '';
  const scopeKey = `${scopeType}:${scopeId}`;

  const workspaceLabel =
    scopeType === 'user'
      ? `${t('workspacePersonal')} · ${ctx.user.vollerName}`
      : ctx.space?.name ?? t('workspaceTeam');

  const isLocked =
    scopeType === 'space' && (ctx.space?.status === 'LOCKED' || Boolean(ctx.lockInfo));
  const isArchived = scopeType === 'space' && ctx.space?.status === 'ARCHIVED';
  const isGuest = scopeType === 'space' && ctx.effectiveRole === 'GUEST';

  const canWrite =
    !ctx.isReadOnly &&
    !isLocked &&
    !isArchived &&
    (scopeType === 'user'
      ? Boolean(ctx.user?.uuid && scopeId === ctx.user.uuid)
      : ctx.effectiveRole === 'SPACE_ADMIN' || ctx.effectiveRole === 'STAFF');
  const readOnly = !canWrite;
  const activeView = ctx.activeView || 'playbooks';

  const apiFetchRef = useRef(ctx.apiFetch);
  apiFetchRef.current = ctx.apiFetch;

  const navStorageKey = `sidelineos_playbook_nav:${scopeKey}`;
  const readStoredNav = (key: string): { playbookId: string | null; playId: string | null } => {
    try {
      const raw = globalThis.sessionStorage?.getItem(key);
      if (!raw) return { playbookId: null, playId: null };
      const parsed = JSON.parse(raw) as { playbookId?: unknown; playId?: unknown };
      return {
        playbookId: typeof parsed.playbookId === 'string' ? parsed.playbookId : null,
        playId: typeof parsed.playId === 'string' ? parsed.playId : null,
      };
    } catch {
      return { playbookId: null, playId: null };
    }
  };
  const writeStoredNav = (key: string, playbookId: string | null, playId: string | null) => {
    try {
      globalThis.sessionStorage?.setItem(key, JSON.stringify({ playbookId, playId }));
    } catch {
      // sessionStorage im restriktiven Browser/SSR optional
    }
  };

  const initialNav = readStoredNav(navStorageKey);

  const currentYear = String(new Date().getFullYear());
  const [seasons, setSeasons] = useState<string[]>([currentYear]);
  const [selectedSeason, setSelectedSeason] = useState<string>('ALL');

  const [workspaces, setWorkspaces] = useState<WorkspaceTarget[]>([]);
  const [playbooks, setPlaybooks] = useState<PlaybookRecord[]>([]);
  const [activePlaybookId, setActivePlaybookId] = useState<string | null>(initialNav.playbookId);
  const [plays, setPlays] = useState<PlayRecord[]>([]);
  const [formations, setFormations] = useState<FormationRecord[]>([]);
  const [activePlayId, setActivePlayId] = useState<string | null>(initialNav.playId);
  const [loading, setLoading] = useState(true);
  const [playsLoading, setPlaysLoading] = useState(Boolean(initialNav.playbookId));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [printTargets, setPrintTargets] = useState<{
    playbook: PlaybookRecord | null;
    plays: PlayRecord[];
  }>({ playbook: null, plays: [] });
  const [exportDialog, setExportDialog] = useState<{
    open: boolean;
    mode: ExportScopeMode;
    playbook: PlaybookRecord | null;
    plays: PlayRecord[];
  }>({ open: false, mode: 'playbook', playbook: null, plays: [] });
  const [githubDialog, setGithubDialog] = useState<{
    open: boolean;
    initialTab: GitHubModalTab;
    initialKindFilter: GitHubKindFilter;
  }>({ open: false, initialTab: 'public', initialKindFilter: 'all' });

  const prevScopeKeyRef = useRef(scopeKey);

  useEffect(() => {
    if (prevScopeKeyRef.current !== scopeKey) return;
    writeStoredNav(navStorageKey, activePlaybookId, activePlayId);
  }, [navStorageKey, scopeKey, activePlaybookId, activePlayId]);

  const loadPlaybooksAndFormations = useCallback(async () => {
    if (!scopeId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const fetcher = apiFetchRef.current;
      const [wsInfo, seasonInfo, pbList, formList] = await Promise.all([
        playbookApi.listWorkspaces(fetcher).catch(() => ({
          currentScope: { scopeType, scopeId },
          workspaces: [] as WorkspaceTarget[],
        })),
        playbookApi.listSeasons(fetcher),
        playbookApi.listPlaybooks(fetcher, selectedSeason),
        playbookApi.listFormations(fetcher),
      ]);
      setWorkspaces(wsInfo.workspaces);
      setSeasons(seasonInfo.seasons);
      setPlaybooks(pbList);
      setFormations(formList);
      setActivePlaybookId((prev) => {
        if (prev && pbList.some((p) => p.id === prev)) return prev;
        return pbList[0]?.id ?? null;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Playbooks konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [scopeType, scopeId, selectedSeason]);

  const userTagsKey = (ctx.userTags ?? []).join(',');

  useEffect(() => {
    if (prevScopeKeyRef.current !== scopeKey) {
      prevScopeKeyRef.current = scopeKey;
      setActivePlayId(null);
      setActivePlaybookId(null);
      setPlays([]);
    }
    void loadPlaybooksAndFormations();
  }, [loadPlaybooksAndFormations, scopeKey, ctx.effectiveRole, userTagsKey]);

  const loadPlaysForPlaybook = useCallback(async (playbookId: string | null) => {
    if (!playbookId) {
      setPlays([]);
      setPlaysLoading(false);
      return;
    }
    setPlaysLoading(true);
    try {
      const res = await playbookApi.listPlays(apiFetchRef.current, playbookId);
      setPlays(res.plays);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Plays konnten nicht geladen werden.');
    } finally {
      setPlaysLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlaysForPlaybook(activePlaybookId);
  }, [activePlaybookId, scopeKey, loadPlaysForPlaybook]);

  const activePlay = plays.find((p) => p.id === activePlayId) ?? null;
  const activePlaybook = playbooks.find((pb) => pb.id === activePlaybookId) ?? null;

  const triggerPrint = (pb: PlaybookRecord | null, targetPlays: PlayRecord[]) => {
    setPrintTargets({ playbook: pb, plays: targetPlays });
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleCreatePlaybook = async (data: {
    name: string;
    format: PlayFormatKey;
    unit: PlayUnit;
    season: string;
    description: string;
  }) => {
    const created = await playbookApi.createPlaybook(ctx.apiFetch, data);
    setPlaybooks((prev) => [created, ...prev]);
    setSeasons((prev) =>
      prev.includes(created.season)
        ? prev
        : [created.season, ...prev].sort((a, b) => b.localeCompare(a))
    );
    setActivePlaybookId(created.id);
  };

  const handleDeletePlaybook = async (id: string) => {
    await playbookApi.deletePlaybook(ctx.apiFetch, id);
    const nextList = playbooks.filter((p) => p.id !== id);
    setPlaybooks(nextList);
    if (activePlaybookId === id) {
      setActivePlaybookId(nextList[0]?.id ?? null);
      setActivePlayId(null);
    }
  };

  const handleClonePlaybook = async (
    playbookId: string,
    payload: {
      targetScopeType: PlaybookScopeType;
      targetScopeId: string;
      name?: string;
      season?: string;
    }
  ) => {
    const res = await playbookApi.clonePlaybook(ctx.apiFetch, playbookId, payload);
    const targetMeta = workspaces.find(
      (w) => w.scopeType === payload.targetScopeType && w.scopeId === payload.targetScopeId
    );
    if (payload.targetScopeType === scopeType && payload.targetScopeId === scopeId) {
      setPlaybooks((prev) => [res.playbook, ...prev]);
      setActivePlaybookId(res.playbook.id);
    }
    return {
      clonedPlays: res.clonedPlays,
      clonedFormations: res.clonedFormations,
      targetLabel: targetMeta?.label ?? `${payload.targetScopeType}:${payload.targetScopeId}`,
    };
  };

  const handleUpdatePlaybookVisibility = async (
    playbookId: string,
    payload: { visibility: PlaybookVisibility; sharedWith: string[] }
  ) => {
    const updated = await playbookApi.updatePlaybook(ctx.apiFetch, playbookId, payload);
    setPlaybooks((prev) =>
      prev.map((pb) => (pb.id === playbookId ? { ...pb, ...updated } : pb))
    );
  };

  const handleCreatePlay = async (data: {
    name: string;
    side: PlaySide;
    formationName: string;
    playType?: string;
    opposingFormation?: string;
    ballHash: 'left' | 'middle' | 'right';
    tags: string;
    notes: string;
  }) => {
    if (!activePlaybookId) return;
    const created = await playbookApi.createPlay(ctx.apiFetch, activePlaybookId, {
      name: data.name,
      side: data.side,
      formationName: data.formationName,
      playType: data.playType,
      opposingFormation: data.opposingFormation,
      ballHash: data.ballHash,
      tags: data.tags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      notes: data.notes,
    });
    setPlays((prev) => [created, ...prev]);
    setPlaybooks((prev) =>
      prev.map((pb) =>
        pb.id === activePlaybookId ? { ...pb, playCount: (pb.playCount ?? 0) + 1 } : pb
      )
    );
    setActivePlayId(created.id);
    writeStoredNav(navStorageKey, activePlaybookId, created.id);
    ctx.navigateToView('editor');
  };

  const handleSavePlay = async (payload: Parameters<typeof playbookApi.updatePlay>[2]) => {
    if (!activePlayId) return;
    const updated = await playbookApi.updatePlay(ctx.apiFetch, activePlayId, payload);
    setPlays((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleMirrorPlay = async (playId: string) => {
    const mirrored = await playbookApi.mirrorPlay(ctx.apiFetch, playId);
    setPlays((prev) => [mirrored, ...prev]);
    setPlaybooks((prev) =>
      prev.map((pb) =>
        pb.id === mirrored.playbookId ? { ...pb, playCount: (pb.playCount ?? 0) + 1 } : pb
      )
    );
    setActivePlayId(mirrored.id);
    writeStoredNav(navStorageKey, mirrored.playbookId, mirrored.id);
    ctx.navigateToView('editor');
  };

  const handleDeletePlay = async (playId: string) => {
    await playbookApi.deletePlay(ctx.apiFetch, playId);
    setPlays((prev) => prev.filter((p) => p.id !== playId));
    setPlaybooks((prev) =>
      prev.map((pb) =>
        pb.id === activePlaybookId
          ? { ...pb, playCount: Math.max(0, (pb.playCount ?? 1) - 1) }
          : pb
      )
    );
    if (activePlayId === playId) {
      setActivePlayId(null);
      ctx.navigateToView('playbooks');
    }
  };

  const handleDownloadPlayFile = async (playId: string) => {
    const file = await playbookApi.getPlayFile(ctx.apiFetch, playId);
    const blob = new Blob([file.markdown], { type: 'text/markdown; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportPlayFile = async (playbookId: string, rawMarkdown: string) => {
    const created = await playbookApi.importPlayFile(ctx.apiFetch, playbookId, rawMarkdown);
    setPlays((prev) => [created, ...prev]);
    setPlaybooks((prev) =>
      prev.map((pb) =>
        pb.id === playbookId ? { ...pb, playCount: (pb.playCount ?? 0) + 1 } : pb
      )
    );
    setActivePlayId(created.id);
    writeStoredNav(navStorageKey, playbookId, created.id);
    ctx.navigateToView('editor');
  };

  const handleSaveCustomFormation = async (data: {
    name: string;
    format: PlayFormatKey;
    side: PlaySide;
    players: PlayerTuple[];
  }) => {
    const saved = await playbookApi.saveFormation(ctx.apiFetch, data);
    setFormations((prev) => {
      const filtered = prev.filter(
        (f) =>
          f.id !== saved.id &&
          !(f.format === saved.format && f.side === saved.side && f.name === saved.name && !f.isBuiltIn)
      );
      return [...filtered, saved];
    });
  };

  const handleUpdateCustomFormation = async (
    formationId: string,
    data: {
      name: string;
      format: PlayFormatKey;
      side: PlaySide;
      players: PlayerTuple[];
    }
  ) => {
    const updated = await playbookApi.updateFormation(ctx.apiFetch, formationId, data);
    setFormations((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
  };

  const handleDeleteCustomFormation = async (formationId: string) => {
    await playbookApi.deleteFormation(ctx.apiFetch, formationId);
    setFormations((prev) => prev.filter((f) => f.id !== formationId));
  };

  const handleCreatePlayFromFormation = async (formation: FormationRecord) => {
    const desiredUnit: PlayUnit =
      formation.side === 'special_teams'
        ? 'SPECIAL_TEAMS'
        : formation.side === 'defense'
          ? 'DEFENSE'
          : 'OFFENSE';
    const unitLabel =
      desiredUnit === 'SPECIAL_TEAMS'
        ? 'Special Teams'
        : desiredUnit === 'DEFENSE'
          ? 'Defense'
          : 'Offense';
    let targetPb =
      playbooks.find((pb) => pb.format === formation.format && pb.unit === desiredUnit) ??
      playbooks.find((pb) => pb.format === formation.format);
    if (!targetPb) {
      targetPb = await playbookApi.createPlaybook(ctx.apiFetch, {
        name: `${unitLabel} (${formation.format})`,
        format: formation.format,
        unit: desiredUnit,
        season: selectedSeason === 'ALL' ? seasons[0] ?? currentYear : selectedSeason,
      });
      setPlaybooks((prev) => [targetPb!, ...prev]);
    }
    const created = await playbookApi.createPlay(ctx.apiFetch, targetPb.id, {
      name: `${formation.name} Play`,
      side: formation.side,
      formationName: formation.name,
      ballHash: 'middle',
    });
    setActivePlaybookId(targetPb.id);
    setPlays((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    setActivePlayId(created.id);
    writeStoredNav(navStorageKey, targetPb.id, created.id);
    ctx.navigateToView('editor');
  };

  const handleExportPlaybook = async (playbookId: string) => {
    const bundle = await playbookApi.exportPlaybook(ctx.apiFetch, playbookId);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${bundle.playbook.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.playbook.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportPlaybook = async (rawJson: string) => {
    const res = await playbookApi.importPlaybook(
      ctx.apiFetch,
      rawJson,
      selectedSeason === 'ALL' ? seasons[0] ?? currentYear : selectedSeason
    );
    await loadPlaybooksAndFormations();
    setActivePlaybookId(res.playbookId);
  };

  if (!scopeId) {
    return (
      <div className="playbook-plugin-root">
        <section className="rounded-xl border border-sl-border bg-sl-surface p-8 text-center text-sm text-sl-muted">
          Kein Workspace ausgewählt.
        </section>
      </div>
    );
  }

  return (
    <div className="playbook-plugin-root">
      <div className="playbook-screen-root space-y-3">
        {(ctx.isReadOnly || isLocked || isArchived || isGuest) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sl-border bg-sl-elevated px-3.5 py-2 text-xs text-sl-warning-text">
            <span>
              {isLocked
                ? `${t('lockedReadOnlyBadge')}${ctx.lockInfo?.ownerNode ? ` (${ctx.lockInfo.ownerNode})` : ''}`
                : isGuest
                  ? t('guestReadOnlyBadge')
                  : t('archivedReadOnlyBadge')}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2.5 text-xs text-sl-danger-text">
            {errorMsg}
          </div>
        )}

        {activeView === 'editor' ? (
          activePlay ? (
            <FieldEditor
              play={activePlay}
              formations={formations}
              unit={activePlaybook?.unit}
              locale={ctx.locale}
              readOnly={readOnly}
              t={t}
              onBack={() => ctx.navigateToView('playbooks')}
              onSave={handleSavePlay}
              onMirrorCopy={() => handleMirrorPlay(activePlay.id)}
              onDelete={() => handleDeletePlay(activePlay.id)}
              onSaveFormation={handleSaveCustomFormation}
              onOpenExport={(p) =>
                setExportDialog({
                  open: true,
                  mode: 'play',
                  playbook: activePlaybook,
                  plays: [p],
                })
              }
            />
          ) : activePlayId && (loading || playsLoading) ? (
            <section className="rounded-xl border border-sl-border bg-sl-surface p-10 text-center text-sm text-sl-muted">
              Play wird geladen…
            </section>
          ) : (
            <section className="rounded-xl border border-sl-border bg-sl-surface p-10 text-center space-y-3">
              <h2 className="text-base font-semibold text-sl-heading">{t('noPlaySelected')}</h2>
              <p className="text-sm text-sl-muted">{t('noPlaySelectedHint')}</p>
              <button
                type="button"
                onClick={() => ctx.navigateToView('playbooks')}
                className="rounded-lg bg-sl-accent px-4 py-2 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
              >
                {t('backToPlaybooks')}
              </button>
            </section>
          )
        ) : activeView === 'formations' ? (
          <FormationLibraryView
            formations={formations}
            readOnly={readOnly}
            canCreatePlay={!readOnly}
            t={t}
            onCreatePlayFromFormation={handleCreatePlayFromFormation}
            onCreateFormation={handleSaveCustomFormation}
            onUpdateFormation={handleUpdateCustomFormation}
            onDeleteCustomFormation={handleDeleteCustomFormation}
            onOpenGitHubFormations={() =>
              setGithubDialog({
                open: true,
                initialTab: 'public',
                initialKindFilter: 'formation',
              })
            }
          />
        ) : (
          <PlaybookManager
            playbooks={playbooks}
            activePlaybookId={activePlaybookId}
            plays={plays}
            formations={formations}
            seasons={seasons}
            selectedSeason={selectedSeason}
            loading={loading || playsLoading}
            readOnly={readOnly}
            locale={ctx.locale}
            t={t}
            workspaceType={scopeType}
            workspaceLabel={workspaceLabel}
            workspaces={workspaces}
            onChangeSeason={setSelectedSeason}
            onSelectPlaybook={(id) => {
              setActivePlaybookId(id);
              setActivePlayId(null);
            }}
            onOpenPlay={(play) => {
              setActivePlayId(play.id);
              writeStoredNav(navStorageKey, play.playbookId ?? activePlaybookId, play.id);
              ctx.navigateToView('editor');
            }}
            onCreatePlaybook={handleCreatePlaybook}
            onDeletePlaybook={handleDeletePlaybook}
            onClonePlaybook={handleClonePlaybook}
            onUpdatePlaybookVisibility={handleUpdatePlaybookVisibility}
            onCreatePlay={handleCreatePlay}
            onMirrorPlay={handleMirrorPlay}
            onDeletePlay={handleDeletePlay}
            onImportPlaybook={handleImportPlaybook}
            onImportPlayFile={handleImportPlayFile}
            onOpenExport={(pb, list) =>
              setExportDialog({
                open: true,
                mode: 'playbook',
                playbook: pb,
                plays: list,
              })
            }
            onOpenGitHub={(tab) =>
              setGithubDialog({
                open: true,
                initialTab: tab,
                initialKindFilter: 'all',
              })
            }
          />
        )}
      </div>

      {/* Einheitlicher Drucken-/Exportieren-Dialog (SVG, PNG, JSON, .play.md, pdfme, Plugins) */}
      <ExportModal
        open={exportDialog.open}
        mode={exportDialog.mode}
        playbook={exportDialog.playbook}
        plays={exportDialog.plays}
        teamName={ctx.space?.name ?? ctx.user.vollerName}
        season={exportDialog.playbook?.season ?? activePlaybook?.season ?? selectedSeason}
        locale={ctx.locale === 'en' ? 'en' : 'de'}
        runtime={{
          scopeType,
          scopeId,
          spaceId: ctx.space?.id ?? null,
          isArchived,
          isLocked,
        }}
        t={t}
        onClose={() => setExportDialog((prev) => ({ ...prev, open: false }))}
        onTriggerBrowserPrint={triggerPrint}
        onExportPlaybookJson={handleExportPlaybook}
        onDownloadPlayFile={handleDownloadPlayFile}
      />

      {/* GitHub-Sync & Base-Plays-Import (#16) */}
      <GitHubSyncModal
        open={githubDialog.open}
        initialTab={githubDialog.initialTab}
        initialKindFilter={githubDialog.initialKindFilter}
        apiFetch={ctx.apiFetch}
        playbooks={playbooks}
        activePlaybookId={activePlaybookId}
        readOnly={readOnly}
        locale={ctx.locale === 'en' ? 'en' : 'de'}
        t={t}
        onClose={() => setGithubDialog((prev) => ({ ...prev, open: false }))}
        onDataChanged={async (hint) => {
          await loadPlaybooksAndFormations();
          const targetId = hint?.targetPlaybookId ?? activePlaybookId;
          if (hint?.targetPlaybookId) {
            setActivePlaybookId(hint.targetPlaybookId);
          }
          if (targetId) {
            await loadPlaysForPlaybook(targetId);
          }
        }}
      />

      {/* Dedizierte Druck-/PDF-Ausgabe */}
      <PrintPlaybookView
        teamName={ctx.space?.name ?? ctx.user.vollerName}
        season={activePlaybook?.season ?? selectedSeason}
        playbook={printTargets.playbook}
        plays={printTargets.plays}
      />
    </div>
  );
}

const plugin: SidelinePlugin = {
  manifest: manifest as PluginManifest,
  HauptAnsicht: PlaybookMainView,
  ProfileTab: ProfilePlaybooksTab,
};

export { registerPlaybookExportProvider, type PlaybookExportProvider };
export default plugin;
