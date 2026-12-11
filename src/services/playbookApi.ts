import type {
  BallHash,
  FormationRecord,
  PlayAssignment,
  PlayDiagram,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookExportBundle,
  PlaybookRecord,
  PlaybookScopeType,
  PlaybookVisibility,
  PlayerTuple,
  WorkspaceTarget,
} from '../domain/types.ts';
import type {
  ConflictResolutionStrategy,
  GitHubRepoRef,
  GitHubSyncConfigPublic,
  PublicCatalogEntry,
  ThreeWaySyncPlan,
} from '../domain/githubSync.ts';

export type PluginApiFetch = (subPfad: string, init?: RequestInit) => Promise<Response>;

async function requestJson<T>(
  apiFetch: PluginApiFetch,
  subPfad: string,
  init?: RequestInit
): Promise<T> {
  const res = await apiFetch(subPfad, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const payload = (await res.json().catch(() => ({}))) as { fehler?: string; error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.fehler || payload.error || `API-Fehler (${res.status})`);
  }
  return payload;
}

/**
 * Lädt die kanonische `.play.md`-Datei eines Plays per Presigned URL in den
 * internen SidelineOS-Storage hoch (Option B: Hybrid SQL + Storage).
 * Bei nicht konfiguriertem Storage-Provider wird still und verlustfrei übersprungen.
 */
async function syncPlayFileToStorage(
  apiFetch: PluginApiFetch,
  playId: string
): Promise<PlayRecord | null> {
  try {
    const presign = await requestJson<{
      available: boolean;
      uploadUrl?: string;
      storageKey: string;
      contentSha256: string;
      markdown: string;
    }>(apiFetch, `/plays/${encodeURIComponent(playId)}/storage/presign-upload`, {
      method: 'POST',
      body: JSON.stringify({}),
    });

    if (!presign.available || !presign.uploadUrl) {
      return null;
    }

    const putRes = await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
      body: presign.markdown,
    });
    if (!putRes.ok) {
      return null;
    }

    const confirmed = await requestJson<{ play: PlayRecord }>(
      apiFetch,
      `/plays/${encodeURIComponent(playId)}/storage/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({
          storageKey: presign.storageKey,
          contentSha256: presign.contentSha256,
        }),
      }
    );
    return confirmed.play;
  } catch {
    // Graceful Degradation: SQL-Speicherung bleibt vollständig erhalten
    return null;
  }
}

async function syncPlaybookMetaToStorage(
  apiFetch: PluginApiFetch,
  playbookId: string
): Promise<void> {
  try {
    const presign = await requestJson<{
      available: boolean;
      uploadUrl?: string;
      content: string;
    }>(apiFetch, `/playbooks/${encodeURIComponent(playbookId)}/storage/presign-upload`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (!presign.available || !presign.uploadUrl) return;
    await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: presign.content,
    });
  } catch {
    // Nicht-blockierend
  }
}

export const playbookApi = {
  async listWorkspaces(apiFetch: PluginApiFetch): Promise<{
    currentScope: { scopeType: PlaybookScopeType; scopeId: string };
    workspaces: WorkspaceTarget[];
  }> {
    return requestJson(apiFetch, '/workspaces');
  },

  async listSeasons(apiFetch: PluginApiFetch): Promise<{ seasons: string[]; defaultSeason: string }> {
    return requestJson(apiFetch, '/seasons');
  },

  async listPlaybooks(apiFetch: PluginApiFetch, season: string): Promise<PlaybookRecord[]> {
    const q = new URLSearchParams({ season }).toString();
    const res = await requestJson<{ playbooks: PlaybookRecord[] }>(apiFetch, `/playbooks?${q}`);
    return res.playbooks;
  },

  async createPlaybook(
    apiFetch: PluginApiFetch,
    data: {
      name: string;
      format: PlayFormatKey;
      unit: PlayUnit;
      season: string;
      description?: string;
      visibility?: PlaybookVisibility;
      sharedWith?: string[];
    }
  ): Promise<PlaybookRecord> {
    const res = await requestJson<{ playbook: PlaybookRecord }>(apiFetch, '/playbooks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    void syncPlaybookMetaToStorage(apiFetch, res.playbook.id);
    return res.playbook;
  },

  async updatePlaybook(
    apiFetch: PluginApiFetch,
    playbookId: string,
    data: {
      name?: string;
      description?: string;
      visibility?: PlaybookVisibility;
      sharedWith?: string[];
    }
  ): Promise<PlaybookRecord> {
    const res = await requestJson<{ playbook: PlaybookRecord }>(
      apiFetch,
      `/playbooks/${encodeURIComponent(playbookId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
    void syncPlaybookMetaToStorage(apiFetch, playbookId);
    return res.playbook;
  },

  async clonePlaybook(
    apiFetch: PluginApiFetch,
    playbookId: string,
    data: {
      targetScopeType: PlaybookScopeType;
      targetScopeId: string;
      name?: string;
      season?: string;
    }
  ): Promise<{
    playbook: PlaybookRecord;
    clonedPlays: number;
    clonedFormations: number;
  }> {
    return requestJson(apiFetch, `/playbooks/${encodeURIComponent(playbookId)}/clone`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async clonePlay(
    apiFetch: PluginApiFetch,
    playId: string,
    data: {
      targetPlaybookId: string;
      targetScopeType?: PlaybookScopeType;
      targetScopeId?: string;
      name?: string;
    }
  ): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      apiFetch,
      `/plays/${encodeURIComponent(playId)}/clone`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
    return res.play;
  },

  async listProfilePlaybooks(
    apiFetch: PluginApiFetch,
    username: string
  ): Promise<{ username: string; playbooks: PlaybookRecord[] }> {
    return requestJson(apiFetch, `/profile/${encodeURIComponent(username)}/playbooks`);
  },

  async listProfilePlaybookPlays(
    apiFetch: PluginApiFetch,
    username: string,
    playbookId: string
  ): Promise<{ playbook: PlaybookRecord; plays: PlayRecord[] }> {
    return requestJson(
      apiFetch,
      `/profile/${encodeURIComponent(username)}/playbooks/${encodeURIComponent(playbookId)}/plays`
    );
  },

  async deletePlaybook(apiFetch: PluginApiFetch, playbookId: string): Promise<void> {
    await requestJson(apiFetch, `/playbooks/${encodeURIComponent(playbookId)}`, {
      method: 'DELETE',
    });
  },

  async listPlays(
    apiFetch: PluginApiFetch,
    playbookId: string
  ): Promise<{ playbook: PlaybookRecord; plays: PlayRecord[] }> {
    return requestJson<{ playbook: PlaybookRecord; plays: PlayRecord[] }>(
      apiFetch,
      `/playbooks/${encodeURIComponent(playbookId)}/plays`
    );
  },

  async createPlay(
    apiFetch: PluginApiFetch,
    playbookId: string,
    data: {
      name: string;
      side: PlaySide;
      formationName: string;
      playType?: string;
      opposingFormation?: string;
      ballHash: BallHash;
      tags?: string[];
      notes?: string;
    }
  ): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      apiFetch,
      `/playbooks/${encodeURIComponent(playbookId)}/plays`,
      { method: 'POST', body: JSON.stringify(data) }
    );
    const synced = await syncPlayFileToStorage(apiFetch, res.play.id);
    return synced ?? res.play;
  },

  async updatePlay(
    apiFetch: PluginApiFetch,
    playId: string,
    data: {
      name: string;
      formationName: string;
      playType?: string;
      ballHash: BallHash;
      tags: string[];
      diagram: PlayDiagram;
      notes: string;
      assignments: PlayAssignment[];
    }
  ): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      apiFetch,
      `/plays/${encodeURIComponent(playId)}`,
      { method: 'PUT', body: JSON.stringify(data) }
    );
    const synced = await syncPlayFileToStorage(apiFetch, res.play.id);
    return synced ?? res.play;
  },

  async mirrorPlay(apiFetch: PluginApiFetch, playId: string, name?: string): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      apiFetch,
      `/plays/${encodeURIComponent(playId)}/mirror`,
      { method: 'POST', body: JSON.stringify(name ? { name } : {}) }
    );
    const synced = await syncPlayFileToStorage(apiFetch, res.play.id);
    return synced ?? res.play;
  },

  async deletePlay(apiFetch: PluginApiFetch, playId: string): Promise<void> {
    await requestJson(apiFetch, `/plays/${encodeURIComponent(playId)}`, {
      method: 'DELETE',
    });
  },

  async getPlayFile(
    apiFetch: PluginApiFetch,
    playId: string
  ): Promise<{
    filename: string;
    storageKey: string;
    contentSha256: string;
    syncedAt: string | null;
    markdown: string;
    downloadUrl?: string;
  }> {
    return requestJson(apiFetch, `/plays/${encodeURIComponent(playId)}/file`);
  },

  async importPlayFile(
    apiFetch: PluginApiFetch,
    playbookId: string,
    rawMarkdown: string
  ): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      apiFetch,
      `/playbooks/${encodeURIComponent(playbookId)}/plays/import-file`,
      { method: 'POST', body: JSON.stringify({ rawMarkdown }) }
    );
    const synced = await syncPlayFileToStorage(apiFetch, res.play.id);
    return synced ?? res.play;
  },

  async listFormations(apiFetch: PluginApiFetch, format?: PlayFormatKey): Promise<FormationRecord[]> {
    const q = format ? `?${new URLSearchParams({ format }).toString()}` : '';
    const res = await requestJson<{ formations: FormationRecord[] }>(apiFetch, `/formations${q}`);
    return res.formations;
  },

  async saveFormation(
    apiFetch: PluginApiFetch,
    data: {
      name: string;
      format: PlayFormatKey;
      side: PlaySide;
      players: PlayerTuple[];
    }
  ): Promise<FormationRecord> {
    const res = await requestJson<{ formation: FormationRecord }>(apiFetch, '/formations', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.formation;
  },

  async updateFormation(
    apiFetch: PluginApiFetch,
    formationId: string,
    data: {
      name: string;
      format: PlayFormatKey;
      side: PlaySide;
      players: PlayerTuple[];
    }
  ): Promise<FormationRecord> {
    const res = await requestJson<{ formation: FormationRecord }>(
      apiFetch,
      `/formations/${encodeURIComponent(formationId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(data),
      }
    );
    return res.formation;
  },

  async deleteFormation(apiFetch: PluginApiFetch, formationId: string): Promise<void> {
    await requestJson(apiFetch, `/formations/${encodeURIComponent(formationId)}`, {
      method: 'DELETE',
    });
  },

  async exportPlaybook(apiFetch: PluginApiFetch, playbookId: string): Promise<PlaybookExportBundle> {
    const res = await requestJson<{ bundle: PlaybookExportBundle }>(
      apiFetch,
      `/playbooks/${encodeURIComponent(playbookId)}/export`
    );
    return res.bundle;
  },

  async importPlaybook(
    apiFetch: PluginApiFetch,
    rawJson: string,
    season: string
  ): Promise<{
    playbookId: string;
    importedPlays: number;
    importedPlayIds?: string[];
    importedFormations: number;
    skipped: number;
  }> {
    const res = await requestJson<{
      playbookId: string;
      importedPlays: number;
      importedPlayIds?: string[];
      importedFormations: number;
      skipped: number;
    }>(apiFetch, '/playbooks/import', {
      method: 'POST',
      body: JSON.stringify({ rawJson, season }),
    });
    void syncPlaybookMetaToStorage(apiFetch, res.playbookId);
    if (Array.isArray(res.importedPlayIds)) {
      for (const playId of res.importedPlayIds) {
        void syncPlayFileToStorage(apiFetch, playId);
      }
    }
    return res;
  },

  async browsePublicGitHubRepo(
    apiFetch: PluginApiFetch,
    params: { repo?: string; branch?: string; basePath?: string; refresh?: boolean }
  ): Promise<{
    repo: GitHubRepoRef;
    source: 'catalog' | 'tree';
    entries: PublicCatalogEntry[];
    cached: boolean;
  }> {
    const q = new URLSearchParams();
    if (params.repo) q.set('repo', params.repo);
    if (params.branch) q.set('branch', params.branch);
    if (params.basePath) q.set('basePath', params.basePath);
    if (params.refresh) q.set('refresh', '1');
    const qs = q.toString();
    return requestJson(apiFetch, `/github/public/browse${qs ? `?${qs}` : ''}`);
  },

  async importFromPublicGitHubRepo(
    apiFetch: PluginApiFetch,
    data: {
      repo?: string;
      branch?: string;
      basePath?: string;
      targetPlaybookId?: string | null;
      items: Array<{ kind: 'formation' | 'play'; path: string }>;
    }
  ): Promise<{
    importedFormations: number;
    importedPlays: number;
    targetPlaybookId: string | null;
    formations: FormationRecord[];
    plays: PlayRecord[];
    errors: string[];
  }> {
    return requestJson(apiFetch, '/github/public/import', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getGitHubConfig(apiFetch: PluginApiFetch): Promise<GitHubSyncConfigPublic> {
    const res = await requestJson<{ config: GitHubSyncConfigPublic }>(apiFetch, '/github/config');
    return res.config;
  },

  async saveGitHubConfig(
    apiFetch: PluginApiFetch,
    data: {
      repoInput?: string;
      owner?: string;
      repo?: string;
      branch?: string;
      basePath?: string;
      token?: string;
      clearToken?: boolean;
      autoSync?: boolean;
    }
  ): Promise<GitHubSyncConfigPublic> {
    const res = await requestJson<{ config: GitHubSyncConfigPublic }>(apiFetch, '/github/config', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.config;
  },

  async deleteGitHubConfig(apiFetch: PluginApiFetch): Promise<void> {
    await requestJson(apiFetch, '/github/config', { method: 'DELETE' });
  },

  async getGitHubSyncStatus(apiFetch: PluginApiFetch): Promise<{
    config: GitHubSyncConfigPublic;
    headCommitSha: string;
    plan: ThreeWaySyncPlan;
  }> {
    return requestJson(apiFetch, '/github/status');
  },

  async pushToGitHub(
    apiFetch: PluginApiFetch,
    data: {
      message?: string;
      paths?: string[];
      resolveKeepLocalPaths?: string[];
    }
  ): Promise<{
    pushed: number;
    commitSha: string;
    syncedAt?: string;
    message?: string;
  }> {
    return requestJson(apiFetch, '/github/push', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async pullFromGitHub(
    apiFetch: PluginApiFetch,
    data: {
      defaultPlaybookId?: string | null;
      resolutions?: Record<string, ConflictResolutionStrategy>;
    }
  ): Promise<{
    pulledPlays: number;
    pulledFormations: number;
    headCommitSha: string;
    errors: string[];
  }> {
    return requestJson(apiFetch, '/github/pull', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};
