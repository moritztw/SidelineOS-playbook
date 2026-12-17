import type { PluginDbScope, PluginStorageScope } from '@sidelineos/plugin-sdk';
import { buildInitialDiagram, FORMATS } from '../domain/formations.ts';
import {
  buildPlayStoragePath,
  buildPlaybookStoragePath,
  serializePlayMarkdown,
} from '../domain/playFile.ts';
import { createDiagramRoute } from '../domain/routes.ts';
import type { PlayAssignment, PlayDiagram } from '../domain/types.ts';

interface StoredPlaybook {
  id: string;
  team_id: string;
  scope_type: string;
  scope_id: string;
  season: string;
  name: string;
  book_type?: string;
  sport?: string;
  default_surface?: string;
  format: string;
  unit: string;
  description: string;
  visibility: string;
  shared_with_json: string;
  cloned_from_id: string | null;
  owner_username: string;
  storage_key: string | null;
  content_sha256: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface StoredFormation {
  id: string;
  team_id: string;
  scope_type: string;
  scope_id: string;
  format: string;
  side: string;
  name: string;
  players_json: string;
  storage_key: string | null;
  content_sha256: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface StoredPlay {
  id: string;
  playbook_id: string;
  team_id: string;
  scope_type: string;
  scope_id: string;
  season: string;
  name: string;
  side: string;
  formation_name: string;
  play_type: string;
  ball_hash: string;
  tags_json: string;
  diagram_json: string;
  notes: string;
  assignments_json: string;
  surface_id?: string;
  blocks_json?: string;
  document_md?: string | null;
  storage_key: string | null;
  content_sha256: string | null;
  storage_synced_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface StoredGitHubSync {
  scope_type: string;
  scope_id: string;
  owner: string;
  repo: string;
  branch: string;
  base_path: string;
  token_encrypted: string;
  token_hint: string;
  auto_sync: boolean;
  last_sync_at: string | null;
  last_commit_sha: string | null;
  updated_at: string;
}

interface StoredGitHubFileState {
  scope_type: string;
  scope_id: string;
  file_path: string;
  entity_type: string;
  entity_id: string;
  last_synced_sha256: string;
  remote_blob_sha: string | null;
  updated_at: string;
}

interface StoredAttachment {
  id: string;
  scope_type: string;
  scope_id: string;
  target_uri: string;
  target_type: string;
  target_label: string;
  item_type: string;
  item_id: string;
  item_title_snapshot: string;
  item_deleted_at: string | null;
  sort_order: number;
  note: string;
  created_by: string;
  created_at: string;
}

interface DbState {
  playbooks: StoredPlaybook[];
  formations: StoredFormation[];
  plays: StoredPlay[];
  githubSync?: StoredGitHubSync[];
  githubFileStates?: StoredGitHubFileState[];
  attachments?: StoredAttachment[];
}

function normalizeScopeValue(raw?: string | null): string {
  if (raw === 'user') return 'user';
  return 'space';
}

function normalizeLoadedState(parsed: DbState): DbState {
  return {
    playbooks: (parsed.playbooks ?? []).map((pb) => ({
      ...pb,
      scope_type: normalizeScopeValue(pb.scope_type),
      scope_id: pb.scope_id || pb.team_id,
      visibility: pb.visibility || 'private',
      shared_with_json: pb.shared_with_json || '[]',
      cloned_from_id: pb.cloned_from_id ?? null,
      owner_username: pb.owner_username ?? '',
    })),
    formations: (parsed.formations ?? []).map((f) => ({
      ...f,
      scope_type: normalizeScopeValue(f.scope_type),
      scope_id: f.scope_id || f.team_id,
    })),
    plays: (parsed.plays ?? []).map((p) => ({
      ...p,
      scope_type: normalizeScopeValue(p.scope_type),
      scope_id: p.scope_id || p.team_id,
    })),
    githubSync: (parsed.githubSync ?? []).map((g) => ({
      ...g,
      scope_type: normalizeScopeValue(g.scope_type),
    })),
    githubFileStates: (parsed.githubFileStates ?? []).map((f) => ({
      ...f,
      scope_type: normalizeScopeValue(f.scope_type),
    })),
    attachments: (parsed.attachments ?? []).map((a) => ({
      ...a,
      scope_type: normalizeScopeValue(a.scope_type),
    })),
  };
}

function buildSeedState(teamId: string, seedUser?: { uuid: string; username: string }): DbState {
  const now = new Date().toISOString();
  const pbOffId = 'pb_seed_offense_2026';
  const pbDefId = 'pb_seed_defense_2026';
  const pbFlagId = 'pb_seed_flag_2026';

  // Play 1: Mesh Rail Right (Spread 2x2 vs 4-3 Over)
  const meshInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'middle',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const meshDiagram: PlayDiagram = {
    ...meshInit.diagram,
    players: meshInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'X') return { ...p, route: createDiagramRoute('Post', p.x, 'offense') };
      if (p.label === 'Y') return { ...p, route: createDiagramRoute('Drag', p.x, 'offense') };
      if (p.label === 'H') return { ...p, route: createDiagramRoute('Corner', p.x, 'offense') };
      if (p.label === 'Z') return { ...p, route: createDiagramRoute('Go', p.x, 'offense') };
      if (p.label === 'RB') return { ...p, route: createDiagramRoute('Wheel', p.x, 'offense') };
      if (['LT', 'LG', 'C', 'RG', 'RT'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      return p;
    }),
  };
  const meshAssignments: PlayAssignment[] = meshInit.assignments.map((a) => {
    const map: Record<string, string> = {
      QB: 'Read: RB Wheel -> H Corner -> Y Drag (Checkdown)',
      X: '10 yd Post – Free Safety binden',
      Y: 'Shallow Drag auf 4 yd über die Mitte',
      H: '10 yd Corner über den Nickel/OLB',
      Z: 'Clear-Out Go-Route an der rechten Seitenlinie',
      RB: 'Wheel-Route links aus dem Backfield',
      LT: '5-Man Slide Protection links',
      LG: '5-Man Slide Protection links',
      C: 'Mike identifizieren, Protection callen',
      RG: 'Man Protection rechts',
      RT: 'Edge-Rusher nach außen lenken',
    };
    return { ...a, text: map[a.position] ?? '' };
  });

  // Play 2: Power Right (Spread 2x2)
  const powerInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
    ballHash: 'left',
    opposingFormation: '4-3 Over',
    opposingPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
  });
  const powerDiagram: PlayDiagram = {
    ...powerInit.diagram,
    players: powerInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'LG') {
        return { ...p, route: createDiagramRoute('Pull', p.x, 'offense', { direction: 'right' }) };
      }
      if (p.label === 'FB') {
        return {
          ...p,
          route: { kind: 'block', name: 'Kick-Out', points: [[0, 0], [3.5, -2.5], [4.5, -4]] },
        };
      }
      if (p.label === 'RB') {
        return {
          ...p,
          route: { kind: 'pass', name: 'C-Gap', points: [[0, 0], [2.5, -2.5], [3.5, -8.5]], curved: true },
        };
      }
      if (['LT', 'C', 'RG', 'RT', 'Y', 'X', 'Z'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      return p;
    }),
  };
  const powerAssignments: PlayAssignment[] = powerInit.assignments.map((a) => {
    const map: Record<string, string> = {
      QB: 'Reverse Pivot, sauberer Handoff an RB, Boot-Fake links',
      RB: 'Aiming Point rechte Hüfte RG, dem Pull-Guard ins C-Gap folgen',
      FB: 'Kick-Out Block auf Strong-Side Defensive End',
      LG: 'Pull um die rechte Seite, Play-Side Linebacker aufnehmen',
      Y: 'Double-Team mit RT auf 3-Tech, dann hoch zum Mike',
    };
    return { ...a, text: map[a.position] ?? '' };
  });

  // Play 3: Defense 4-3 Cover 3 Buzz
  const defInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'defense',
    primaryPlayers: FORMATS['11-man tackle'].defense['4-3 Over'],
    ballHash: 'middle',
    opposingFormation: 'Spread 2x2',
    opposingPlayers: FORMATS['11-man tackle'].offense['Spread 2x2'],
  });
  const defDiagram: PlayDiagram = {
    ...defInit.diagram,
    players: defInit.diagram.players.map((p) => {
      if (p.side !== 'defense') return p;
      if (p.label === 'C') return { ...p, route: createDiagramRoute('Deep Third', p.x, 'defense') };
      if (p.label === 'FS') return { ...p, route: createDiagramRoute('Deep Third', p.x, 'defense') };
      if (p.label === 'SS') return { ...p, route: createDiagramRoute('Hook/Curl', p.x, 'defense') };
      if (p.label === 'W' || p.label === 'S') {
        return { ...p, route: createDiagramRoute('Flat Zone', p.x, 'defense') };
      }
      if (p.label === 'M') return { ...p, route: createDiagramRoute('Hook/Curl', p.x, 'defense') };
      if (p.label === 'E' || p.label === 'T') {
        return { ...p, route: createDiagramRoute('Blitz', p.x, 'defense') };
      }
      return p;
    }),
  };
  const defAssignments: PlayAssignment[] = defInit.assignments.map((a) => {
    const map: Record<string, string> = {
      FS: 'Deep Middle Third – kein tiefer Post durch die Mitte',
      SS: 'Buzz-Rotation ins starke Hook/Curl-Fenster',
      M: 'Mid-Hook, Crossers aufnehmen',
      'C left': 'Deep Outside Third links',
      'C right': 'Deep Outside Third rechts',
    };
    return { ...a, text: map[a.position] ?? '' };
  });

  // Play 4: 5v5 Flag Flood Right
  const flagInit = buildInitialDiagram({
    format: '5v5 flag',
    primarySide: 'offense',
    primaryPlayers: FORMATS['5v5 flag'].offense['Spread 2x1'],
    ballHash: 'middle',
    opposingFormation: 'Zone 1-2-2',
    opposingPlayers: FORMATS['5v5 flag'].defense['Zone 1-2-2'],
  });
  const flagDiagram: PlayDiagram = {
    ...flagInit.diagram,
    players: flagInit.diagram.players.map((p) => {
      if (p.side !== 'offense') return p;
      if (p.label === 'X') return { ...p, route: createDiagramRoute('Corner', p.x, 'offense') };
      if (p.label === 'Y') return { ...p, route: createDiagramRoute('Out', p.x, 'offense') };
      if (p.label === 'Z') return { ...p, route: createDiagramRoute('Flat', p.x, 'offense') };
      if (p.label === 'C') return { ...p, route: createDiagramRoute('Drag', p.x, 'offense') };
      return p;
    }),
  };

  const pbOff: StoredPlaybook = {
    id: pbOffId,
    team_id: teamId,
    scope_type: 'space',
    scope_id: teamId,
    season: '2026',
    name: 'Seniors Offense Base',
    format: '11-man tackle',
    unit: 'OFFENSE',
    description: 'Basis-Install für Pass-Konzepte & Power Run Game.',
    visibility: 'private',
    shared_with_json: '[]',
    cloned_from_id: null,
    owner_username: '',
    storage_key: buildPlaybookStoragePath({ id: pbOffId, season: '2026', name: 'Seniors Offense Base' }),
    content_sha256: null,
    created_by: 'coach-1',
    created_at: now,
    updated_at: now,
  };
  const pbDef: StoredPlaybook = {
    id: pbDefId,
    team_id: teamId,
    scope_type: 'space',
    scope_id: teamId,
    season: '2026',
    name: 'Seniors Defense 4-3',
    format: '11-man tackle',
    unit: 'DEFENSE',
    description: 'Base-Fronts, Zone Coverages & Blitz-Pakete.',
    visibility: 'private',
    shared_with_json: '[]',
    cloned_from_id: null,
    owner_username: '',
    storage_key: buildPlaybookStoragePath({ id: pbDefId, season: '2026', name: 'Seniors Defense 4-3' }),
    content_sha256: null,
    created_by: 'coach-1',
    created_at: now,
    updated_at: now,
  };
  const pbFlag: StoredPlaybook = {
    id: pbFlagId,
    team_id: teamId,
    scope_type: 'space',
    scope_id: teamId,
    season: '2026',
    name: 'Flag 5v5 Jugend',
    format: '5v5 flag',
    unit: 'OFFENSE',
    description: 'Schnelle 3-Level-Floods für 5v5 Flag.',
    visibility: 'private',
    shared_with_json: '[]',
    cloned_from_id: null,
    owner_username: '',
    storage_key: buildPlaybookStoragePath({ id: pbFlagId, season: '2026', name: 'Flag 5v5 Jugend' }),
    content_sha256: null,
    created_by: 'coach-1',
    created_at: now,
    updated_at: now,
  };

  const playbooks: StoredPlaybook[] = [pbOff, pbDef, pbFlag];
  const plays: StoredPlay[] = [
    {
      id: 'pl_seed_mesh_rail',
      playbook_id: pbOffId,
      team_id: teamId,
      scope_type: 'space',
      scope_id: teamId,
      season: '2026',
      name: 'Mesh Rail Right',
      side: 'offense',
      formation_name: 'Shotgun Trips Right',
      play_type: 'Pass',
      ball_hash: 'middle',
      tags_json: JSON.stringify(['pass', '3rd-down', 'red-zone']),
      diagram_json: JSON.stringify(meshDiagram),
      notes: 'High-Low Read gegen Cover 3 / Man. Bei Man-Coverage sofort RB Wheel links suchen.',
      assignments_json: JSON.stringify(meshAssignments),
      storage_key: buildPlayStoragePath(pbOff, { id: 'pl_seed_mesh_rail', name: 'Mesh Rail Right' }),
      content_sha256: null,
      storage_synced_at: now,
      created_by: 'coach-1',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'pl_seed_power_right',
      playbook_id: pbOffId,
      team_id: teamId,
      scope_type: 'space',
      scope_id: teamId,
      season: '2026',
      name: 'Power Right',
      side: 'offense',
      formation_name: 'I-Form Pro',
      play_type: 'Run',
      ball_hash: 'left',
      tags_json: JSON.stringify(['run', 'short-yardage']),
      diagram_json: JSON.stringify(powerDiagram),
      notes: 'Physischer Downhill-Run in die weite Seite des Feldes ab linker Hash.',
      assignments_json: JSON.stringify(powerAssignments),
      storage_key: buildPlayStoragePath(pbOff, { id: 'pl_seed_power_right', name: 'Power Right' }),
      content_sha256: null,
      storage_synced_at: now,
      created_by: 'coach-1',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'pl_seed_cover3_buzz',
      playbook_id: pbDefId,
      team_id: teamId,
      scope_type: 'space',
      scope_id: teamId,
      season: '2026',
      name: '4-3 Cover 3 Buzz',
      side: 'defense',
      formation_name: '4-3 Over',
      play_type: 'Coverage',
      ball_hash: 'middle',
      tags_json: JSON.stringify(['zone', 'base']),
      diagram_json: JSON.stringify(defDiagram),
      notes: 'Späte Safety-Rotation nach dem Snap, um 2-High zu tarnen.',
      assignments_json: JSON.stringify(defAssignments),
      storage_key: buildPlayStoragePath(pbDef, { id: 'pl_seed_cover3_buzz', name: '4-3 Cover 3 Buzz' }),
      content_sha256: null,
      storage_synced_at: now,
      created_by: 'coach-1',
      created_at: now,
      updated_at: now,
    },
    {
      id: 'pl_seed_flag_flood',
      playbook_id: pbFlagId,
      team_id: teamId,
      scope_type: 'space',
      scope_id: teamId,
      season: '2026',
      name: 'Flood Right',
      side: 'offense',
      formation_name: 'Trips Right',
      play_type: 'Pass',
      ball_hash: 'middle',
      tags_json: JSON.stringify(['flag', 'zone-beater']),
      diagram_json: JSON.stringify(flagDiagram),
      notes: '3-Ebenen-Stretch (Corner / Out / Flat) gegen 1-2-2 Zone.',
      assignments_json: JSON.stringify(flagInit.assignments),
      storage_key: buildPlayStoragePath(pbFlag, { id: 'pl_seed_flag_flood', name: 'Flood Right' }),
      content_sha256: null,
      storage_synced_at: now,
      created_by: 'coach-1',
      created_at: now,
      updated_at: now,
    },
  ];

  // Optionales Beispiel-Playbook im persönlichen Coach-Workspace (für Preview Multi-Scope & Profil-Tab)
  if (seedUser) {
    const pbPersonalId = 'pb_seed_personal_lab';
    const userLegacyKey = `user:${seedUser.uuid}`;
    const pbPersonal: StoredPlaybook = {
      id: pbPersonalId,
      team_id: userLegacyKey,
      scope_type: 'user',
      scope_id: seedUser.uuid,
      season: '2026',
      name: 'Coach Air-Raid Lab',
      format: '11-man tackle',
      unit: 'OFFENSE',
      description: 'Persönliche Konzeptsammmlung – öffentlich im Coach-Profil sichtbar.',
      visibility: 'public_profile',
      shared_with_json: '[]',
      cloned_from_id: null,
      owner_username: seedUser.username.toLowerCase(),
      storage_key: buildPlaybookStoragePath({
        id: pbPersonalId,
        season: '2026',
        name: 'Coach Air-Raid Lab',
      }),
      content_sha256: null,
      created_by: seedUser.uuid,
      created_at: now,
      updated_at: now,
    };
    playbooks.push(pbPersonal);
    plays.push({
      id: 'pl_seed_personal_mesh',
      playbook_id: pbPersonalId,
      team_id: userLegacyKey,
      scope_type: 'user',
      scope_id: seedUser.uuid,
      season: '2026',
      name: 'Air Raid Mesh Concept',
      side: 'offense',
      formation_name: 'Shotgun Trips Right',
      play_type: 'Pass',
      ball_hash: 'middle',
      tags_json: JSON.stringify(['air-raid', 'mesh']),
      diagram_json: JSON.stringify(meshDiagram),
      notes: 'Öffentliches Beispiel-Konzept aus dem persönlichen Coach-Workspace.',
      assignments_json: JSON.stringify(meshAssignments),
      storage_key: buildPlayStoragePath(pbPersonal, {
        id: 'pl_seed_personal_mesh',
        name: 'Air Raid Mesh Concept',
      }),
      content_sha256: null,
      storage_synced_at: now,
      created_by: seedUser.uuid,
      created_at: now,
      updated_at: now,
    });
  }

  return { playbooks, formations: [], plays, githubSync: [], githubFileStates: [] };
}

/**
 * Schlanker In-Memory-Storage-Adapter für Preview & Tests (simuliert SDK v2.0 `PluginStorageScope`).
 */
export interface InMemoryStorageHandle {
  scope: PluginStorageScope;
  objects: Map<string, { content: string; contentType: string; updatedAt: string }>;
  handleSignedFetch(url: string, init?: RequestInit): Response | null;
}

export function createInMemoryStorageScope(prefix = 'teams/team_demo/playbook'): InMemoryStorageHandle {
  const objects = new Map<string, { content: string; contentType: string; updatedAt: string }>();

  const fullKey = (objectPath: string) =>
    `${prefix.replace(/\/+$/, '')}/${objectPath.replace(/^\/+/, '')}`;

  const scope: PluginStorageScope = {
    prefix,
    async getSignedUploadUrl(params) {
      const key = fullKey(params.objectPath);
      return {
        url: `/__preview_storage__/${encodeURIComponent(key)}`,
        key,
        expiresIn: params.expiresInSeconds ?? 300,
      };
    },
    async getSignedDownloadUrl(params) {
      const key = fullKey(params.objectPath);
      return {
        url: `/__preview_storage__/${encodeURIComponent(key)}`,
        key,
        expiresIn: params.expiresInSeconds ?? 300,
      };
    },
    async initiateMultipartUpload(params) {
      const key = fullKey(params.objectPath);
      return { uploadId: `mp_${Date.now()}`, key, maxFileSizeBytes: 50 * 1024 * 1024 };
    },
    async getSignedMultipartPartUrl(params) {
      const key = fullKey(params.objectPath);
      return {
        url: `/__preview_storage__/${encodeURIComponent(key)}?part=${params.partNumber}`,
        key,
        partNumber: params.partNumber,
        expiresIn: params.expiresInSeconds ?? 300,
      };
    },
    async completeMultipartUpload(params) {
      return { key: fullKey(params.objectPath), etag: '"mock-etag"' };
    },
    async abortMultipartUpload() {
      // No-op im In-Memory-Mock
    },
    async deleteObject(objectPath) {
      objects.delete(fullKey(objectPath));
    },
  };

  return {
    scope,
    objects,
    handleSignedFetch(url, init) {
      const marker = '/__preview_storage__/';
      const idx = url.indexOf(marker);
      if (idx < 0) return null;
      const key = decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT') {
        const content = typeof init?.body === 'string' ? init.body : '';
        objects.set(key, {
          content,
          contentType: 'text/markdown; charset=utf-8',
          updatedAt: new Date().toISOString(),
        });
        return new Response('', { status: 200 });
      }
      if (method === 'GET') {
        const entry = objects.get(key);
        if (!entry) return new Response('Not Found', { status: 404 });
        return new Response(entry.content, {
          status: 200,
          headers: { 'Content-Type': entry.contentType },
        });
      }
      return new Response('Method Not Allowed', { status: 405 });
    },
  };
}

/**
 * Schlanker In-Memory-SQL-Adapter (optional mit localStorage-Persistenz)
 * für Unit-Tests und den lokalen SidelineOS-Preview-Harness.
 * Im echten SidelineOS-Core wird stattdessen PGlite / PostgreSQL übergeben.
 */
export function createInMemoryPlaybookDb(options?: {
  storageKey?: string;
  seedTeamId?: string;
  seedUser?: { uuid: string; username: string };
}): PluginDbScope {
  const storageKey = options?.storageKey;
  const loadState = (): DbState => {
    if (storageKey && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as DbState;
          if (Array.isArray(parsed.playbooks) && Array.isArray(parsed.plays)) {
            return normalizeLoadedState(parsed);
          }
        }
      } catch {
        // Ignorieren, auf Seed zurückfallen
      }
    }
    return options?.seedTeamId
      ? buildSeedState(options.seedTeamId, options.seedUser)
      : { playbooks: [], formations: [], plays: [] };
  };

  let state = loadState();
  const persist = () => {
    if (storageKey && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {
        // Quota-Fehler still abfangen
      }
    }
  };

  return {
    schemaName: 'plugin_playbook',
    async query<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<{ rows: T[]; rowCount: number }> {
      const s = sql.replace(/\s+/g, ' ').trim();

      // --- SEASONS ---
      if (
        s.startsWith(
          'SELECT DISTINCT season FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const seasons = [
          ...new Set(
            state.playbooks
              .filter((r) => r.scope_type === params[0] && r.scope_id === params[1])
              .map((r) => r.season)
          ),
        ]
          .sort((a, b) => b.localeCompare(a))
          .map((season) => ({ season }));
        return { rows: seasons as unknown as T[], rowCount: seasons.length };
      }

      // --- PLAYBOOKS (PUBLIC / PROFILE) ---
      if (
        s.startsWith(
          "SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = 'user' AND scope_id = $2"
        )
      ) {
        const rows = state.playbooks.filter(
          (r) => r.id === params[0] && r.scope_type === 'user' && r.scope_id === params[1]
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          "SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = 'user' AND LOWER(owner_username) = $2"
        )
      ) {
        const rows = state.playbooks.filter(
          (r) =>
            r.id === params[0] &&
            r.scope_type === 'user' &&
            r.owner_username.toLowerCase() === String(params[1]).toLowerCase()
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          "SELECT * FROM mod_playbook_playbooks WHERE scope_type = 'user' AND scope_id = $1"
        )
      ) {
        const rows = state.playbooks
          .filter((r) => r.scope_type === 'user' && r.scope_id === params[0])
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          "SELECT * FROM mod_playbook_playbooks WHERE scope_type = 'user' AND LOWER(owner_username) = $1"
        )
      ) {
        const rows = state.playbooks
          .filter(
            (r) =>
              r.scope_type === 'user' &&
              r.owner_username.toLowerCase() === String(params[0]).toLowerCase()
          )
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }

      // --- PLAYBOOKS (SCOPED) ---
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 AND season = $3'
        )
      ) {
        const rows = state.playbooks
          .filter(
            (r) => r.scope_type === params[0] && r.scope_id === params[1] && r.season === params[2]
          )
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const rows = state.playbooks.filter(
          (r) => r.id === params[0] && r.scope_type === params[1] && r.scope_id === params[2]
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const rows = state.playbooks
          .filter((r) => r.scope_type === params[0] && r.scope_id === params[1])
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_playbooks')) {
        const hasV4Cols = s.includes('book_type, sport, default_surface');
        if (hasV4Cols) {
          state.playbooks.push({
            id: String(params[0]),
            team_id: String(params[1]),
            scope_type: String(params[2]),
            scope_id: String(params[3]),
            season: String(params[4]),
            name: String(params[5]),
            book_type: String(params[6] ?? 'playbook'),
            sport: String(params[7] ?? 'football'),
            default_surface: String(params[8] ?? 'football-11'),
            format: String(params[9]),
            unit: String(params[10]),
            description: String(params[11] ?? ''),
            visibility: String(params[12] ?? 'private'),
            shared_with_json: String(params[13] ?? '[]'),
            cloned_from_id: params[14] ? String(params[14]) : null,
            owner_username: String(params[15] ?? ''),
            storage_key: params[16] ? String(params[16]) : null,
            content_sha256: params[17] ? String(params[17]) : null,
            created_by: String(params[18]),
            created_at: String(params[19]),
            updated_at: String(params[20]),
          });
        } else {
          state.playbooks.push({
            id: String(params[0]),
            team_id: String(params[1]),
            scope_type: String(params[2]),
            scope_id: String(params[3]),
            season: String(params[4]),
            name: String(params[5]),
            book_type: 'playbook',
            sport: 'football',
            default_surface: 'football-11',
            format: String(params[6]),
            unit: String(params[7]),
            description: String(params[8] ?? ''),
            visibility: String(params[9] ?? 'private'),
            shared_with_json: String(params[10] ?? '[]'),
            cloned_from_id: params[11] ? String(params[11]) : null,
            owner_username: String(params[12] ?? ''),
            storage_key: params[13] ? String(params[13]) : null,
            content_sha256: params[14] ? String(params[14]) : null,
            created_by: String(params[15]),
            created_at: String(params[16]),
            updated_at: String(params[17]),
          });
        }
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (
        s.startsWith(
          'UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND scope_type = $3 AND scope_id = $4'
        )
      ) {
        let count = 0;
        state.playbooks = state.playbooks.map((r) => {
          if (r.id === params[1] && r.scope_type === params[2] && r.scope_id === params[3]) {
            count += 1;
            return { ...r, updated_at: String(params[0]) };
          }
          return r;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (s.startsWith('UPDATE mod_playbook_playbooks SET name = $1')) {
        let count = 0;
        state.playbooks = state.playbooks.map((r) => {
          if (r.id === params[8] && r.scope_type === params[9] && r.scope_id === params[10]) {
            count += 1;
            return {
              ...r,
              name: String(params[0]),
              description: String(params[1]),
              visibility: String(params[2]),
              shared_with_json: String(params[3]),
              owner_username: String(params[4]),
              storage_key: params[5] ? String(params[5]) : r.storage_key,
              content_sha256: params[6] ? String(params[6]) : r.content_sha256,
              updated_at: String(params[7]),
            };
          }
          return r;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (
        s.startsWith(
          'DELETE FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const before = state.playbooks.length;
        state.playbooks = state.playbooks.filter(
          (r) => !(r.id === params[0] && r.scope_type === params[1] && r.scope_id === params[2])
        );
        state.plays = state.plays.filter(
          (p) =>
            !(
              p.playbook_id === params[0] &&
              p.scope_type === params[1] &&
              p.scope_id === params[2]
            )
        );
        persist();
        return { rows: [], rowCount: before - state.playbooks.length };
      }

      // --- PLAYS ---
      if (
        s.startsWith(
          'SELECT playbook_id FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const rows = state.plays
          .filter((p) => p.scope_type === params[0] && p.scope_id === params[1])
          .map((p) => ({ playbook_id: p.playbook_id }));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          "SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = 'user' AND scope_id = $2"
        )
      ) {
        const rows = state.plays
          .filter(
            (p) => p.playbook_id === params[0] && p.scope_type === 'user' && p.scope_id === params[1]
          )
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const rows = state.plays
          .filter(
            (p) =>
              p.playbook_id === params[0] && p.scope_type === params[1] && p.scope_id === params[2]
          )
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const rows = state.plays.filter(
          (p) => p.id === params[0] && p.scope_type === params[1] && p.scope_id === params[2]
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_plays')) {
        const hasV3Cols = s.includes('surface_id, blocks_json, document_md');
        state.plays.push(
          hasV3Cols
            ? {
                id: String(params[0]),
                playbook_id: String(params[1]),
                team_id: String(params[2]),
                scope_type: String(params[3]),
                scope_id: String(params[4]),
                season: String(params[5]),
                name: String(params[6]),
                side: String(params[7]),
                formation_name: String(params[8]),
                play_type: String(params[9] ?? ''),
                ball_hash: String(params[10]),
                tags_json: String(params[11]),
                diagram_json: String(params[12]),
                notes: String(params[13] ?? ''),
                assignments_json: String(params[14]),
                surface_id: String(params[15] ?? 'football-11'),
                blocks_json: String(params[16] ?? '[]'),
                document_md: params[17] ? String(params[17]) : null,
                storage_key: params[18] ? String(params[18]) : null,
                content_sha256: params[19] ? String(params[19]) : null,
                storage_synced_at: null,
                created_by: String(params[20]),
                created_at: String(params[21]),
                updated_at: String(params[22]),
              }
            : {
                id: String(params[0]),
                playbook_id: String(params[1]),
                team_id: String(params[2]),
                scope_type: String(params[3]),
                scope_id: String(params[4]),
                season: String(params[5]),
                name: String(params[6]),
                side: String(params[7]),
                formation_name: String(params[8]),
                play_type: String(params[9] ?? ''),
                ball_hash: String(params[10]),
                tags_json: String(params[11]),
                diagram_json: String(params[12]),
                notes: String(params[13] ?? ''),
                assignments_json: String(params[14]),
                surface_id: 'football-11',
                blocks_json: '[]',
                document_md: null,
                storage_key: params[15] ? String(params[15]) : null,
                content_sha256: params[16] ? String(params[16]) : null,
                storage_synced_at: null,
                created_by: String(params[17]),
                created_at: String(params[18]),
                updated_at: String(params[19]),
              }
        );
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE mod_playbook_plays SET name = $1, side = $2')) {
        let count = 0;
        state.plays = state.plays.map((p) => {
          if (p.id === params[15] && p.scope_type === params[16] && p.scope_id === params[17]) {
            count += 1;
            return {
              ...p,
              name: String(params[0]),
              side: String(params[1]),
              formation_name: String(params[2]),
              play_type: String(params[3] ?? ''),
              ball_hash: String(params[4]),
              tags_json: String(params[5]),
              diagram_json: String(params[6]),
              notes: String(params[7]),
              assignments_json: String(params[8]),
              surface_id: String(params[9] ?? p.surface_id ?? 'football-11'),
              blocks_json: String(params[10] ?? '[]'),
              document_md: params[11] ? String(params[11]) : p.document_md ?? null,
              storage_key: params[12] ? String(params[12]) : p.storage_key,
              content_sha256: params[13] ? String(params[13]) : p.content_sha256,
              updated_at: String(params[14]),
            };
          }
          return p;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (s.startsWith('UPDATE mod_playbook_plays SET name = $1')) {
        const hasV3Cols = s.includes('surface_id = $9');
        let count = 0;
        state.plays = state.plays.map((p) => {
          const idIdx = hasV3Cols ? 14 : 11;
          if (p.id === params[idIdx] && p.scope_type === params[idIdx + 1] && p.scope_id === params[idIdx + 2]) {
            count += 1;
            return hasV3Cols
              ? {
                  ...p,
                  name: String(params[0]),
                  formation_name: String(params[1]),
                  play_type: String(params[2] ?? ''),
                  ball_hash: String(params[3]),
                  tags_json: String(params[4]),
                  diagram_json: String(params[5]),
                  notes: String(params[6]),
                  assignments_json: String(params[7]),
                  surface_id: String(params[8] ?? p.surface_id ?? 'football-11'),
                  blocks_json: String(params[9] ?? '[]'),
                  document_md: params[10] ? String(params[10]) : p.document_md ?? null,
                  storage_key: params[11] ? String(params[11]) : p.storage_key,
                  content_sha256: params[12] ? String(params[12]) : p.content_sha256,
                  updated_at: String(params[13]),
                }
              : {
                  ...p,
                  name: String(params[0]),
                  formation_name: String(params[1]),
                  play_type: String(params[2] ?? ''),
                  ball_hash: String(params[3]),
                  tags_json: String(params[4]),
                  diagram_json: String(params[5]),
                  notes: String(params[6]),
                  assignments_json: String(params[7]),
                  storage_key: params[8] ? String(params[8]) : p.storage_key,
                  content_sha256: params[9] ? String(params[9]) : p.content_sha256,
                  storage_synced_at: null,
                  updated_at: String(params[10]),
                };
          }
          return p;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (
        s.startsWith(
          'DELETE FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const before = state.plays.length;
        state.plays = state.plays.filter(
          (p) => !(p.id === params[0] && p.scope_type === params[1] && p.scope_id === params[2])
        );
        persist();
        return { rows: [], rowCount: before - state.plays.length };
      }

      // --- FORMATIONS ---
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 AND side = $4 AND name = $5'
        )
      ) {
        const rows = state.formations.filter(
          (f) =>
            f.scope_type === params[0] &&
            f.scope_id === params[1] &&
            f.format === params[2] &&
            f.side === params[3] &&
            f.name === params[4]
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_formations WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const rows = state.formations.filter(
          (f) => f.id === params[0] && f.scope_type === params[1] && f.scope_id === params[2]
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3'
        )
      ) {
        const rows = state.formations
          .filter(
            (f) => f.scope_type === params[0] && f.scope_id === params[1] && f.format === params[2]
          )
          .sort((a, b) => a.name.localeCompare(b.name));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const rows = state.formations
          .filter((f) => f.scope_type === params[0] && f.scope_id === params[1])
          .sort((a, b) => a.name.localeCompare(b.name));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_formations')) {
        const existingIdx = state.formations.findIndex(
          (f) =>
            f.team_id === params[1] &&
            f.format === params[4] &&
            f.side === params[5] &&
            f.name === params[6]
        );
        const rec: StoredFormation = {
          id: String(params[0]),
          team_id: String(params[1]),
          scope_type: String(params[2]),
          scope_id: String(params[3]),
          format: String(params[4]),
          side: String(params[5]),
          name: String(params[6]),
          players_json: String(params[7]),
          storage_key: params[8] ? String(params[8]) : null,
          content_sha256: params[9] ? String(params[9]) : null,
          created_by: String(params[10]),
          created_at: String(params[11]),
          updated_at: String(params[12]),
        };
        if (existingIdx >= 0) {
          state.formations[existingIdx] = {
            ...state.formations[existingIdx],
            players_json: rec.players_json,
            storage_key: rec.storage_key,
            content_sha256: rec.content_sha256,
            updated_at: rec.updated_at,
          };
        } else {
          state.formations.push(rec);
        }
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE mod_playbook_formations SET name = $1')) {
        let count = 0;
        state.formations = state.formations.map((f) => {
          if (f.id === params[7] && f.scope_type === params[8] && f.scope_id === params[9]) {
            count += 1;
            return {
              ...f,
              name: String(params[0]),
              format: String(params[1]),
              side: String(params[2]),
              players_json: String(params[3]),
              storage_key: params[4] ? String(params[4]) : f.storage_key,
              content_sha256: params[5] ? String(params[5]) : f.content_sha256,
              updated_at: String(params[6]),
            };
          }
          return f;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (
        s.startsWith(
          'DELETE FROM mod_playbook_formations WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const before = state.formations.length;
        state.formations = state.formations.filter(
          (f) => !(f.id === params[0] && f.scope_type === params[1] && f.scope_id === params[2])
        );
        persist();
        return { rows: [], rowCount: before - state.formations.length };
      }

      // ---- mod_playbook_formations Lookup nach format/side/name ----
      if (
        s.startsWith(
          'SELECT id FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 AND side = $4 AND LOWER(name) = LOWER($5)'
        )
      ) {
        const rows = state.formations
          .filter(
            (f) =>
              f.scope_type === params[0] &&
              f.scope_id === params[1] &&
              f.format === params[2] &&
              f.side === params[3] &&
              f.name.toLowerCase() === String(params[4]).toLowerCase()
          )
          .map((f) => ({ id: f.id }));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }

      if (s.startsWith('UPDATE mod_playbook_formations SET players_json = $1')) {
        let count = 0;
        state.formations = state.formations.map((f) => {
          if (f.id === params[4] && f.scope_type === params[5] && f.scope_id === params[6]) {
            count += 1;
            return {
              ...f,
              players_json: String(params[0]),
              storage_key: params[1] ? String(params[1]) : f.storage_key,
              content_sha256: params[2] ? String(params[2]) : f.content_sha256,
              updated_at: String(params[3]),
            };
          }
          return f;
        });
        persist();
        return { rows: [], rowCount: count };
      }

      // ---- mod_playbook_plays Scope-Liste (für GitHub Sync Snapshot) ----
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC'
        )
      ) {
        const rows = state.plays
          .filter((p) => p.scope_type === params[0] && p.scope_id === params[1])
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }

      // ---- mod_playbook_github_sync ----
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_github_sync WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const list = state.githubSync ?? [];
        const rows = list.filter((g) => g.scope_type === params[0] && g.scope_id === params[1]);
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_github_sync')) {
        if (!state.githubSync) state.githubSync = [];
        const rec: StoredGitHubSync = {
          scope_type: String(params[0]),
          scope_id: String(params[1]),
          owner: String(params[2]),
          repo: String(params[3]),
          branch: String(params[4]),
          base_path: String(params[5]),
          token_encrypted: String(params[6]),
          token_hint: String(params[7]),
          auto_sync: Boolean(params[8]),
          last_sync_at: params[9] ? String(params[9]) : null,
          last_commit_sha: params[10] ? String(params[10]) : null,
          updated_at: String(params[11]),
        };
        const idx = state.githubSync.findIndex(
          (g) => g.scope_type === rec.scope_type && g.scope_id === rec.scope_id
        );
        if (idx >= 0) {
          state.githubSync[idx] = {
            ...state.githubSync[idx],
            ...rec,
            last_sync_at: state.githubSync[idx].last_sync_at,
            last_commit_sha: state.githubSync[idx].last_commit_sha,
          };
        } else {
          state.githubSync.push(rec);
        }
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE mod_playbook_github_sync SET last_sync_at = $1')) {
        if (!state.githubSync) state.githubSync = [];
        let count = 0;
        state.githubSync = state.githubSync.map((g) => {
          if (g.scope_type === params[3] && g.scope_id === params[4]) {
            count += 1;
            return {
              ...g,
              last_sync_at: String(params[0]),
              last_commit_sha: params[1] ? String(params[1]) : g.last_commit_sha,
              updated_at: String(params[2]),
            };
          }
          return g;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (
        s.startsWith(
          'DELETE FROM mod_playbook_github_sync WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const list = state.githubSync ?? [];
        const before = list.length;
        state.githubSync = list.filter(
          (g) => !(g.scope_type === params[0] && g.scope_id === params[1])
        );
        persist();
        return { rows: [], rowCount: before - state.githubSync.length };
      }

      // ---- mod_playbook_github_file_state ----
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_github_file_state WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const list = state.githubFileStates ?? [];
        const rows = list.filter((f) => f.scope_type === params[0] && f.scope_id === params[1]);
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_github_file_state')) {
        if (!state.githubFileStates) state.githubFileStates = [];
        const rec: StoredGitHubFileState = {
          scope_type: String(params[0]),
          scope_id: String(params[1]),
          file_path: String(params[2]),
          entity_type: String(params[3]),
          entity_id: String(params[4]),
          last_synced_sha256: String(params[5]),
          remote_blob_sha: params[6] ? String(params[6]) : null,
          updated_at: String(params[7]),
        };
        const idx = state.githubFileStates.findIndex(
          (f) =>
            f.scope_type === rec.scope_type &&
            f.scope_id === rec.scope_id &&
            f.file_path === rec.file_path
        );
        if (idx >= 0) state.githubFileStates[idx] = rec;
        else state.githubFileStates.push(rec);
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (
        s.startsWith(
          'DELETE FROM mod_playbook_github_file_state WHERE scope_type = $1 AND scope_id = $2'
        )
      ) {
        const list = state.githubFileStates ?? [];
        const before = list.length;
        state.githubFileStates = list.filter(
          (f) => !(f.scope_type === params[0] && f.scope_id === params[1])
        );
        persist();
        return { rows: [], rowCount: before - state.githubFileStates.length };
      }

      // ---- Kind-Play-IDs für Tombstone-Markierung beim Playbook-Löschen ----
      if (
        s.startsWith(
          'SELECT id FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const rows = state.plays
          .filter(
            (p) =>
              p.playbook_id === params[0] &&
              p.scope_type === params[1] &&
              p.scope_id === params[2]
          )
          .map((p) => ({ id: p.id }));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }

      // ---- mod_playbook_attachments (Generische Entity-Attachments + Deleted Tombstone) ----
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_attachments WHERE scope_type = $1 AND scope_id = $2 AND target_uri = $3 ORDER BY sort_order ASC, created_at ASC'
        )
      ) {
        const list = state.attachments ?? [];
        const rows = list
          .filter(
            (a) =>
              a.scope_type === params[0] &&
              a.scope_id === params[1] &&
              a.target_uri === params[2]
          )
          .sort(
            (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)
          );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_attachments WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const list = state.attachments ?? [];
        const rows = list.filter(
          (a) => a.id === params[0] && a.scope_type === params[1] && a.scope_id === params[2]
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_attachments')) {
        if (!state.attachments) state.attachments = [];
        const rec: StoredAttachment = {
          id: String(params[0]),
          scope_type: String(params[1]),
          scope_id: String(params[2]),
          target_uri: String(params[3]),
          target_type: String(params[4]),
          target_label: String(params[5] ?? ''),
          item_type: String(params[6]),
          item_id: String(params[7]),
          item_title_snapshot: String(params[8] ?? ''),
          item_deleted_at: params[9] ? String(params[9]) : null,
          sort_order: Number(params[10] ?? 0),
          note: String(params[11] ?? ''),
          created_by: String(params[12] ?? ''),
          created_at: String(params[13]),
        };
        const idx = state.attachments.findIndex(
          (a) =>
            a.scope_type === rec.scope_type &&
            a.scope_id === rec.scope_id &&
            a.target_uri === rec.target_uri &&
            a.item_type === rec.item_type &&
            a.item_id === rec.item_id
        );
        if (idx >= 0) {
          state.attachments[idx] = {
            ...state.attachments[idx],
            item_title_snapshot: rec.item_title_snapshot,
            item_deleted_at: null,
            note: rec.note,
            target_label: rec.target_label,
          };
        } else {
          state.attachments.push(rec);
        }
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE mod_playbook_attachments SET item_deleted_at = $1')) {
        if (!state.attachments) state.attachments = [];
        let count = 0;
        state.attachments = state.attachments.map((a) => {
          if (
            a.scope_type === params[1] &&
            a.scope_id === params[2] &&
            a.item_type === params[3] &&
            a.item_id === params[4] &&
            a.item_deleted_at === null
          ) {
            count += 1;
            return { ...a, item_deleted_at: String(params[0]) };
          }
          return a;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (s.startsWith('UPDATE mod_playbook_attachments SET item_title_snapshot = $1')) {
        if (!state.attachments) state.attachments = [];
        let count = 0;
        state.attachments = state.attachments.map((a) => {
          if (
            a.scope_type === params[1] &&
            a.scope_id === params[2] &&
            a.item_type === params[3] &&
            a.item_id === params[4] &&
            a.item_deleted_at === null
          ) {
            count += 1;
            return { ...a, item_title_snapshot: String(params[0]) };
          }
          return a;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (s.startsWith('UPDATE mod_playbook_attachments SET note = $1, sort_order = $2')) {
        if (!state.attachments) state.attachments = [];
        let count = 0;
        state.attachments = state.attachments.map((a) => {
          if (a.id === params[2] && a.scope_type === params[3] && a.scope_id === params[4]) {
            count += 1;
            return { ...a, note: String(params[0] ?? ''), sort_order: Number(params[1] ?? a.sort_order) };
          }
          return a;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (
        s.startsWith(
          'DELETE FROM mod_playbook_attachments WHERE id = $1 AND scope_type = $2 AND scope_id = $3'
        )
      ) {
        const list = state.attachments ?? [];
        const before = list.length;
        state.attachments = list.filter(
          (a) => !(a.id === params[0] && a.scope_type === params[1] && a.scope_id === params[2])
        );
        persist();
        return { rows: [], rowCount: before - state.attachments.length };
      }

      throw new Error(`Nicht unterstützte In-Memory-SQL-Abfrage: ${s}`);
    },
  };
}

// Re-Export für bequemen Test-Zugriff
export { serializePlayMarkdown };
