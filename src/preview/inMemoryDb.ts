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
  season: string;
  name: string;
  format: string;
  unit: string;
  description: string;
  storage_key: string | null;
  content_sha256: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface StoredFormation {
  id: string;
  team_id: string;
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
  storage_key: string | null;
  content_sha256: string | null;
  storage_synced_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface DbState {
  playbooks: StoredPlaybook[];
  formations: StoredFormation[];
  plays: StoredPlay[];
}

function buildSeedState(teamId: string): DbState {
  const now = new Date().toISOString();
  const pbOffId = 'pb_seed_offense_2026';
  const pbDefId = 'pb_seed_defense_2026';
  const pbFlagId = 'pb_seed_flag_2026';

  // Play 1: Mesh Rail Right (Shotgun Trips Right vs 4-3 Over)
  const meshInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['Shotgun Trips Right'],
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

  // Play 2: Power Right (I-Form Pro)
  const powerInit = buildInitialDiagram({
    format: '11-man tackle',
    primarySide: 'offense',
    primaryPlayers: FORMATS['11-man tackle'].offense['I-Form Pro'],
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
    primaryPlayers: FORMATS['5v5 flag'].offense['Trips Right'],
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

  const pbOff = {
    id: pbOffId,
    team_id: teamId,
    season: '2026',
    name: 'Seniors Offense Base',
    format: '11-man tackle',
    unit: 'OFFENSE',
    description: 'Basis-Install für Pass-Konzepte & Power Run Game.',
    storage_key: buildPlaybookStoragePath({ id: pbOffId, season: '2026', name: 'Seniors Offense Base' }),
    content_sha256: null,
    created_by: 'coach-1',
    created_at: now,
    updated_at: now,
  };
  const pbDef = {
    id: pbDefId,
    team_id: teamId,
    season: '2026',
    name: 'Seniors Defense 4-3',
    format: '11-man tackle',
    unit: 'DEFENSE',
    description: 'Base-Fronts, Zone Coverages & Blitz-Pakete.',
    storage_key: buildPlaybookStoragePath({ id: pbDefId, season: '2026', name: 'Seniors Defense 4-3' }),
    content_sha256: null,
    created_by: 'coach-1',
    created_at: now,
    updated_at: now,
  };
  const pbFlag = {
    id: pbFlagId,
    team_id: teamId,
    season: '2026',
    name: 'Flag 5v5 Jugend',
    format: '5v5 flag',
    unit: 'OFFENSE',
    description: 'Schnelle 3-Level-Floods für 5v5 Flag.',
    storage_key: buildPlaybookStoragePath({ id: pbFlagId, season: '2026', name: 'Flag 5v5 Jugend' }),
    content_sha256: null,
    created_by: 'coach-1',
    created_at: now,
    updated_at: now,
  };

  return {
    playbooks: [pbOff, pbDef, pbFlag],
    formations: [],
    plays: [
      {
        id: 'pl_seed_mesh_rail',
        playbook_id: pbOffId,
        team_id: teamId,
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
    ],
  };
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
}): PluginDbScope {
  const storageKey = options?.storageKey;
  const loadState = (): DbState => {
    if (storageKey && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as DbState;
          if (Array.isArray(parsed.playbooks) && Array.isArray(parsed.plays)) {
            return parsed;
          }
        }
      } catch {
        // Ignorieren, auf Seed zurückfallen
      }
    }
    return options?.seedTeamId
      ? buildSeedState(options.seedTeamId)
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
      if (s.startsWith('SELECT DISTINCT season FROM mod_playbook_playbooks WHERE team_id = $1')) {
        const seasons = [...new Set(state.playbooks.filter((r) => r.team_id === params[0]).map((r) => r.season))]
          .sort((a, b) => b.localeCompare(a))
          .map((season) => ({ season }));
        return { rows: seasons as unknown as T[], rowCount: seasons.length };
      }

      // --- PLAYBOOKS ---
      if (s.startsWith('SELECT * FROM mod_playbook_playbooks WHERE team_id = $1 AND season = $2')) {
        const rows = state.playbooks
          .filter((r) => r.team_id === params[0] && r.season === params[1])
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2')) {
        const rows = state.playbooks.filter((r) => r.id === params[0] && r.team_id === params[1]);
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('SELECT * FROM mod_playbook_playbooks WHERE team_id = $1')) {
        const rows = state.playbooks
          .filter((r) => r.team_id === params[0])
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_playbooks')) {
        state.playbooks.push({
          id: String(params[0]),
          team_id: String(params[1]),
          season: String(params[2]),
          name: String(params[3]),
          format: String(params[4]),
          unit: String(params[5]),
          description: String(params[6] ?? ''),
          storage_key: params[7] ? String(params[7]) : null,
          content_sha256: params[8] ? String(params[8]) : null,
          created_by: String(params[9]),
          created_at: String(params[10]),
          updated_at: String(params[11]),
        });
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND team_id = $3')) {
        let count = 0;
        state.playbooks = state.playbooks.map((r) => {
          if (r.id === params[1] && r.team_id === params[2]) {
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
          if (r.id === params[5] && r.team_id === params[6]) {
            count += 1;
            return {
              ...r,
              name: String(params[0]),
              description: String(params[1]),
              storage_key: params[2] ? String(params[2]) : r.storage_key,
              content_sha256: params[3] ? String(params[3]) : r.content_sha256,
              updated_at: String(params[4]),
            };
          }
          return r;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (s.startsWith('DELETE FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2')) {
        const before = state.playbooks.length;
        state.playbooks = state.playbooks.filter(
          (r) => !(r.id === params[0] && r.team_id === params[1])
        );
        state.plays = state.plays.filter(
          (p) => !(p.playbook_id === params[0] && p.team_id === params[1])
        );
        persist();
        return { rows: [], rowCount: before - state.playbooks.length };
      }

      // --- PLAYS ---
      if (s.startsWith('SELECT playbook_id FROM mod_playbook_plays WHERE team_id = $1')) {
        const rows = state.plays
          .filter((p) => p.team_id === params[0])
          .map((p) => ({ playbook_id: p.playbook_id }));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND team_id = $2')) {
        const rows = state.plays
          .filter((p) => p.playbook_id === params[0] && p.team_id === params[1])
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2')) {
        const rows = state.plays.filter((p) => p.id === params[0] && p.team_id === params[1]);
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_plays')) {
        state.plays.push({
          id: String(params[0]),
          playbook_id: String(params[1]),
          team_id: String(params[2]),
          season: String(params[3]),
          name: String(params[4]),
          side: String(params[5]),
          formation_name: String(params[6]),
          play_type: String(params[7] ?? ''),
          ball_hash: String(params[8]),
          tags_json: String(params[9]),
          diagram_json: String(params[10]),
          notes: String(params[11] ?? ''),
          assignments_json: String(params[12]),
          storage_key: params[13] ? String(params[13]) : null,
          content_sha256: params[14] ? String(params[14]) : null,
          storage_synced_at: null,
          created_by: String(params[15]),
          created_at: String(params[16]),
          updated_at: String(params[17]),
        });
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE mod_playbook_plays SET storage_key = $1, content_sha256 = $2, storage_synced_at = $3')) {
        let count = 0;
        state.plays = state.plays.map((p) => {
          if (p.id === params[3] && p.team_id === params[4]) {
            count += 1;
            return {
              ...p,
              storage_key: params[0] ? String(params[0]) : p.storage_key,
              content_sha256: params[1] ? String(params[1]) : p.content_sha256,
              storage_synced_at: params[2] ? String(params[2]) : null,
            };
          }
          return p;
        });
        persist();
        return { rows: [], rowCount: count };
      }
      if (s.startsWith('UPDATE mod_playbook_plays SET name = $1')) {
        let count = 0;
        state.plays = state.plays.map((p) => {
          if (p.id === params[11] && p.team_id === params[12]) {
            count += 1;
            return {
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
      if (s.startsWith('DELETE FROM mod_playbook_plays WHERE id = $1 AND team_id = $2')) {
        const before = state.plays.length;
        state.plays = state.plays.filter(
          (p) => !(p.id === params[0] && p.team_id === params[1])
        );
        persist();
        return { rows: [], rowCount: before - state.plays.length };
      }

      // --- FORMATIONS ---
      if (
        s.startsWith(
          'SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 AND side = $3 AND name = $4'
        )
      ) {
        const rows = state.formations.filter(
          (f) =>
            f.team_id === params[0] &&
            f.format === params[1] &&
            f.side === params[2] &&
            f.name === params[3]
        );
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('SELECT * FROM mod_playbook_formations WHERE id = $1 AND team_id = $2')) {
        const rows = state.formations.filter((f) => f.id === params[0] && f.team_id === params[1]);
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2')) {
        const rows = state.formations
          .filter((f) => f.team_id === params[0] && f.format === params[1])
          .sort((a, b) => a.name.localeCompare(b.name));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('SELECT * FROM mod_playbook_formations WHERE team_id = $1')) {
        const rows = state.formations
          .filter((f) => f.team_id === params[0])
          .sort((a, b) => a.name.localeCompare(b.name));
        return { rows: rows as unknown as T[], rowCount: rows.length };
      }
      if (s.startsWith('INSERT INTO mod_playbook_formations')) {
        const existingIdx = state.formations.findIndex(
          (f) =>
            f.team_id === params[1] &&
            f.format === params[2] &&
            f.side === params[3] &&
            f.name === params[4]
        );
        const rec: StoredFormation = {
          id: String(params[0]),
          team_id: String(params[1]),
          format: String(params[2]),
          side: String(params[3]),
          name: String(params[4]),
          players_json: String(params[5]),
          storage_key: params[6] ? String(params[6]) : null,
          content_sha256: params[7] ? String(params[7]) : null,
          created_by: String(params[8]),
          created_at: String(params[9]),
          updated_at: String(params[10]),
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
          if (f.id === params[7] && f.team_id === params[8]) {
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
      if (s.startsWith('DELETE FROM mod_playbook_formations WHERE id = $1 AND team_id = $2')) {
        const before = state.formations.length;
        state.formations = state.formations.filter(
          (f) => !(f.id === params[0] && f.team_id === params[1])
        );
        persist();
        return { rows: [], rowCount: before - state.formations.length };
      }

      throw new Error(`Nicht unterstützte In-Memory-SQL-Abfrage: ${s}`);
    },
  };
}

// Re-Export für bequemen Test-Zugriff
export { serializePlayMarkdown };
