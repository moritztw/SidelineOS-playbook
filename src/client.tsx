import React, { useCallback, useEffect, useState } from 'react';
import type {
  PluginLaufzeitKontext,
  SidelinePlugin,
} from '@sidelineos/plugin-sdk';
import { uebersetzeSchluessel } from '@sidelineos/plugin-sdk';
import manifest from '../plugin.manifest.json';
import type {
  FormationRecord,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookRecord,
  PlayerTuple,
} from './domain/types.ts';
import { playbookApi } from './services/playbookApi.ts';
import { FieldEditor } from './ui/FieldEditor.tsx';
import { FormationLibraryView } from './ui/FormationLibraryView.tsx';
import { PLAYBOOK_WOERTERBUCH } from './ui/i18n.ts';
import { PlaybookManager } from './ui/PlaybookManager.tsx';
import { PrintPlaybookView } from './ui/PrintPlaybookView.tsx';

function PlaybookMainView({ ctx }: { ctx: PluginLaufzeitKontext }) {
  const t = useCallback(
    (key: string) => uebersetzeSchluessel(PLAYBOOK_WOERTERBUCH, ctx.locale, key),
    [ctx.locale]
  );

  const readOnly = ctx.aktiveTeamAnsicht === 'PLAYER';
  const teamId = ctx.team.id;
  const season = ctx.gewaehlteSaison;

  const [playbooks, setPlaybooks] = useState<PlaybookRecord[]>([]);
  const [activePlaybookId, setActivePlaybookId] = useState<string | null>(null);
  const [plays, setPlays] = useState<PlayRecord[]>([]);
  const [formations, setFormations] = useState<FormationRecord[]>([]);
  const [activePlayId, setActivePlayId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [printTargets, setPrintTargets] = useState<{
    playbook: PlaybookRecord | null;
    plays: PlayRecord[];
  }>({ playbook: null, plays: [] });

  const loadPlaybooksAndFormations = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [pbList, formList] = await Promise.all([
        playbookApi.listPlaybooks(teamId, season),
        playbookApi.listFormations(teamId),
      ]);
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
  }, [teamId, season]);

  useEffect(() => {
    void loadPlaybooksAndFormations();
  }, [loadPlaybooksAndFormations, ctx.aktiveTeamAnsicht, ctx.userUnits?.join(',')]);

  const loadPlaysForPlaybook = useCallback(
    async (playbookId: string | null) => {
      if (!playbookId) {
        setPlays([]);
        return;
      }
      setLoading(true);
      try {
        const res = await playbookApi.listPlays(teamId, playbookId);
        setPlays(res.plays);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Plays konnten nicht geladen werden.');
      } finally {
        setLoading(false);
      }
    },
    [teamId]
  );

  useEffect(() => {
    void loadPlaysForPlaybook(activePlaybookId);
  }, [activePlaybookId, loadPlaysForPlaybook]);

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
    description: string;
  }) => {
    const created = await playbookApi.createPlaybook(teamId, {
      ...data,
      season: season === 'ALL' ? ctx.team.aktiveSaison : season,
    });
    setPlaybooks((prev) => [created, ...prev]);
    setActivePlaybookId(created.id);
  };

  const handleDeletePlaybook = async (id: string) => {
    await playbookApi.deletePlaybook(teamId, id);
    const nextList = playbooks.filter((p) => p.id !== id);
    setPlaybooks(nextList);
    if (activePlaybookId === id) {
      setActivePlaybookId(nextList[0]?.id ?? null);
      setActivePlayId(null);
    }
  };

  const handleCreatePlay = async (data: {
    name: string;
    side: PlaySide;
    formationName: string;
    opposingFormation?: string;
    ballHash: 'left' | 'middle' | 'right';
    tags: string;
    notes: string;
  }) => {
    if (!activePlaybookId) return;
    const created = await playbookApi.createPlay(teamId, activePlaybookId, {
      name: data.name,
      side: data.side,
      formationName: data.formationName,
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
    ctx.onTabWechseln('editor');
  };

  const handleSavePlay = async (payload: Parameters<typeof playbookApi.updatePlay>[2]) => {
    if (!activePlayId) return;
    const updated = await playbookApi.updatePlay(teamId, activePlayId, payload);
    setPlays((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleMirrorPlay = async (playId: string) => {
    const mirrored = await playbookApi.mirrorPlay(teamId, playId);
    setPlays((prev) => [mirrored, ...prev]);
    setPlaybooks((prev) =>
      prev.map((pb) =>
        pb.id === mirrored.playbookId ? { ...pb, playCount: (pb.playCount ?? 0) + 1 } : pb
      )
    );
    setActivePlayId(mirrored.id);
    ctx.onTabWechseln('editor');
  };

  const handleDeletePlay = async (playId: string) => {
    await playbookApi.deletePlay(teamId, playId);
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
      ctx.onTabWechseln('playbooks');
    }
  };

  const handleSaveCustomFormation = async (data: {
    name: string;
    format: PlayFormatKey;
    side: PlaySide;
    players: PlayerTuple[];
  }) => {
    const saved = await playbookApi.saveFormation(teamId, data);
    setFormations((prev) => {
      const filtered = prev.filter(
        (f) => !(f.format === saved.format && f.side === saved.side && f.name === saved.name && !f.isBuiltIn)
      );
      return [...filtered, saved];
    });
  };

  const handleDeleteCustomFormation = async (formationId: string) => {
    await playbookApi.deleteFormation(teamId, formationId);
    setFormations((prev) => prev.filter((f) => f.id !== formationId));
  };

  const handleCreatePlayFromFormation = async (formation: FormationRecord) => {
    let targetPb = playbooks.find((pb) => pb.format === formation.format);
    if (!targetPb) {
      targetPb = await playbookApi.createPlaybook(teamId, {
        name: `${formation.side === 'offense' ? 'Offense' : 'Defense'} (${formation.format})`,
        format: formation.format,
        unit: formation.side === 'offense' ? 'OFFENSE' : 'DEFENSE',
        season: season === 'ALL' ? ctx.team.aktiveSaison : season,
      });
      setPlaybooks((prev) => [targetPb!, ...prev]);
    }
    setActivePlaybookId(targetPb.id);
    const created = await playbookApi.createPlay(teamId, targetPb.id, {
      name: `${formation.name} Play`,
      side: formation.side,
      formationName: formation.name,
      ballHash: 'middle',
    });
    setPlays((prev) => [created, ...prev]);
    setActivePlayId(created.id);
    ctx.onTabWechseln('editor');
  };

  const handleExportPlaybook = async (playbookId: string) => {
    const bundle = await playbookApi.exportPlaybook(teamId, playbookId);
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
      teamId,
      rawJson,
      season === 'ALL' ? ctx.team.aktiveSaison : season
    );
    await loadPlaybooksAndFormations();
    setActivePlaybookId(res.playbookId);
  };

  return (
    <div className="space-y-4">
      <div className="playbook-screen-root space-y-4">
        {errorMsg && (
          <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2.5 text-xs text-sl-danger-text">
            {errorMsg}
          </div>
        )}

        {ctx.aktuellerTab === 'editor' ? (
          activePlay ? (
            <FieldEditor
              play={activePlay}
              formations={formations}
              readOnly={readOnly}
              t={t}
              onBack={() => ctx.onTabWechseln('playbooks')}
              onSave={handleSavePlay}
              onMirrorCopy={() => handleMirrorPlay(activePlay.id)}
              onDelete={() => handleDeletePlay(activePlay.id)}
              onSaveFormation={handleSaveCustomFormation}
              onPrintSingle={(p) => triggerPrint(activePlaybook, [p])}
            />
          ) : (
            <section className="rounded-xl border border-sl-border bg-sl-surface p-10 text-center space-y-3">
              <h2 className="text-base font-semibold text-sl-heading">{t('noPlaySelected')}</h2>
              <p className="text-sm text-sl-muted">{t('noPlaySelectedHint')}</p>
              <button
                type="button"
                onClick={() => ctx.onTabWechseln('playbooks')}
                className="rounded-lg bg-sl-accent px-4 py-2 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover"
              >
                {t('backToPlaybooks')}
              </button>
            </section>
          )
        ) : ctx.aktuellerTab === 'formations' ? (
          <FormationLibraryView
            formations={formations}
            readOnly={readOnly}
            canCreatePlay={!readOnly}
            t={t}
            onCreatePlayFromFormation={handleCreatePlayFromFormation}
            onDeleteCustomFormation={handleDeleteCustomFormation}
          />
        ) : (
          <PlaybookManager
            playbooks={playbooks}
            activePlaybookId={activePlaybookId}
            plays={plays}
            formations={formations}
            loading={loading}
            readOnly={readOnly}
            t={t}
            onSelectPlaybook={(id) => {
              setActivePlaybookId(id);
              setActivePlayId(null);
            }}
            onOpenPlay={(play) => {
              setActivePlayId(play.id);
              ctx.onTabWechseln('editor');
            }}
            onCreatePlaybook={handleCreatePlaybook}
            onDeletePlaybook={handleDeletePlaybook}
            onCreatePlay={handleCreatePlay}
            onMirrorPlay={handleMirrorPlay}
            onDeletePlay={handleDeletePlay}
            onExportPlaybook={handleExportPlaybook}
            onImportPlaybook={handleImportPlaybook}
            onPrintPlaybook={(pb, list) => triggerPrint(pb, list)}
          />
        )}
      </div>

      {/* Dedizierte Druck-/PDF-Ausgabe */}
      <PrintPlaybookView
        teamName={ctx.team.name}
        season={season}
        playbook={printTargets.playbook}
        plays={printTargets.plays}
      />
    </div>
  );
}

const plugin: SidelinePlugin = {
  manifest: manifest as SidelinePlugin['manifest'],
  defaultTab: 'playbooks',
  getTabs: ({ locale }) => [
    {
      id: 'playbooks',
      label: uebersetzeSchluessel(PLAYBOOK_WOERTERBUCH, locale, 'tabPlaybooks'),
    },
    {
      id: 'editor',
      label: uebersetzeSchluessel(PLAYBOOK_WOERTERBUCH, locale, 'tabEditor'),
    },
    {
      id: 'formations',
      label: uebersetzeSchluessel(PLAYBOOK_WOERTERBUCH, locale, 'tabFormations'),
    },
  ],
  renderMainView: (ctx) => <PlaybookMainView ctx={ctx} />,
};

export default plugin;
