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
  PlayerTuple,
} from '../domain/types.ts';

function apiBasis(teamId: string): string {
  return `/api/v1/plugins/playbook/teams/${encodeURIComponent(teamId)}`;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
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

export const playbookApi = {
  async listPlaybooks(teamId: string, season: string): Promise<PlaybookRecord[]> {
    const q = new URLSearchParams({ season }).toString();
    const res = await requestJson<{ playbooks: PlaybookRecord[] }>(
      `${apiBasis(teamId)}/playbooks?${q}`
    );
    return res.playbooks;
  },

  async createPlaybook(
    teamId: string,
    data: {
      name: string;
      format: PlayFormatKey;
      unit: PlayUnit;
      season: string;
      description?: string;
    }
  ): Promise<PlaybookRecord> {
    const res = await requestJson<{ playbook: PlaybookRecord }>(
      `${apiBasis(teamId)}/playbooks`,
      { method: 'POST', body: JSON.stringify(data) }
    );
    return res.playbook;
  },

  async deletePlaybook(teamId: string, playbookId: string): Promise<void> {
    await requestJson(`${apiBasis(teamId)}/playbooks/${encodeURIComponent(playbookId)}`, {
      method: 'DELETE',
    });
  },

  async listPlays(
    teamId: string,
    playbookId: string
  ): Promise<{ playbook: PlaybookRecord; plays: PlayRecord[] }> {
    return requestJson<{ playbook: PlaybookRecord; plays: PlayRecord[] }>(
      `${apiBasis(teamId)}/playbooks/${encodeURIComponent(playbookId)}/plays`
    );
  },

  async createPlay(
    teamId: string,
    playbookId: string,
    data: {
      name: string;
      side: PlaySide;
      formationName: string;
      opposingFormation?: string;
      ballHash: BallHash;
      tags?: string[];
      notes?: string;
    }
  ): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      `${apiBasis(teamId)}/playbooks/${encodeURIComponent(playbookId)}/plays`,
      { method: 'POST', body: JSON.stringify(data) }
    );
    return res.play;
  },

  async updatePlay(
    teamId: string,
    playId: string,
    data: {
      name: string;
      formationName: string;
      ballHash: BallHash;
      tags: string[];
      diagram: PlayDiagram;
      notes: string;
      assignments: PlayAssignment[];
    }
  ): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      `${apiBasis(teamId)}/plays/${encodeURIComponent(playId)}`,
      { method: 'PUT', body: JSON.stringify(data) }
    );
    return res.play;
  },

  async mirrorPlay(teamId: string, playId: string, name?: string): Promise<PlayRecord> {
    const res = await requestJson<{ play: PlayRecord }>(
      `${apiBasis(teamId)}/plays/${encodeURIComponent(playId)}/mirror`,
      { method: 'POST', body: JSON.stringify(name ? { name } : {}) }
    );
    return res.play;
  },

  async deletePlay(teamId: string, playId: string): Promise<void> {
    await requestJson(`${apiBasis(teamId)}/plays/${encodeURIComponent(playId)}`, {
      method: 'DELETE',
    });
  },

  async listFormations(teamId: string, format?: PlayFormatKey): Promise<FormationRecord[]> {
    const q = format ? `?${new URLSearchParams({ format }).toString()}` : '';
    const res = await requestJson<{ formations: FormationRecord[] }>(
      `${apiBasis(teamId)}/formations${q}`
    );
    return res.formations;
  },

  async saveFormation(
    teamId: string,
    data: {
      name: string;
      format: PlayFormatKey;
      side: PlaySide;
      players: PlayerTuple[];
    }
  ): Promise<FormationRecord> {
    const res = await requestJson<{ formation: FormationRecord }>(
      `${apiBasis(teamId)}/formations`,
      { method: 'POST', body: JSON.stringify(data) }
    );
    return res.formation;
  },

  async deleteFormation(teamId: string, formationId: string): Promise<void> {
    await requestJson(`${apiBasis(teamId)}/formations/${encodeURIComponent(formationId)}`, {
      method: 'DELETE',
    });
  },

  async exportPlaybook(teamId: string, playbookId: string): Promise<PlaybookExportBundle> {
    const res = await requestJson<{ bundle: PlaybookExportBundle }>(
      `${apiBasis(teamId)}/playbooks/${encodeURIComponent(playbookId)}/export`
    );
    return res.bundle;
  },

  async importPlaybook(
    teamId: string,
    rawJson: string,
    season: string
  ): Promise<{ playbookId: string; importedPlays: number; importedFormations: number; skipped: number }> {
    return requestJson(
      `${apiBasis(teamId)}/playbooks/import`,
      { method: 'POST', body: JSON.stringify({ rawJson, season }) }
    );
  },
};
