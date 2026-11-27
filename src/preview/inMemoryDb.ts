import type { PluginDbQueryResult, PluginDbScope } from '@sidelineos/plugin-sdk';
import { buildInitialDiagram, FORMATS } from '../domain/formations.ts';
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
  ball_hash: string;
  tags_json: string;
  diagram_json: string;
  notes: string;
  assignments_json: string;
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
      if (p.label === 'LG') return { ...p, route: createDiagramRoute('Pull', p.x, 'offense') };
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
      if (['LT', 'C', 'RG', 'RT', 'Y'].includes(p.label)) {
        return { ...p, route: createDiagramRoute('Block', p.x, 'offense') };
      }
      if (p.label === 'X' || p.label === 'Z') {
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

  return {
    playbooks: [
      {
        id: pbOffId,
        team_id: teamId,
        season: '2026',
        name: 'Seniors Offense Base',
        format: '11-man tackle',
        unit: 'OFFENSE',
        description: 'Basis-Install für Pass-Konzepte & Power Run Game.',
        created_by: 'coach-1',
        created_at: now,
        updated_at: now,
      },
      {
        id: pbDefId,
        team_id: teamId,
        season: '2026',
        name: 'Seniors Defense 4-3',
        format: '11-man tackle',
        unit: 'DEFENSE',
        description: 'Base-Fronts, Zone Coverages & Blitz-Pakete.',
        created_by: 'coach-1',
        created_at: now,
        updated_at: now,
      },
      {
        id: pbFlagId,
        team_id: teamId,
        season: '2026',
        name: 'Flag 5v5 Jugend',
        format: '5v5 flag',
        unit: 'OFFENSE',
        description: 'Schnelle 3-Level-Floods für 5v5 Flag.',
        created_by: 'coach-1',
        created_at: now,
        updated_at: now,
      },
    ],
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
        ball_hash: 'middle',
        tags_json: JSON.stringify(['pass', '3rd-down', 'red-zone']),
        diagram_json: JSON.stringify(meshDiagram),
        notes: 'High-Low Read gegen Cover 3 / Man. Bei Man-Coverage sofort RB Wheel links suchen.',
        assignments_json: JSON.stringify(meshAssignments),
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
        ball_hash: 'left',
        tags_json: JSON.stringify(['run', 'short-yardage']),
        diagram_json: JSON.stringify(powerDiagram),
        notes: 'Physischer Downhill-Run in die weite Seite des Feldes ab linker Hash.',
        assignments_json: JSON.stringify(powerAssignments),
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
        ball_hash: 'middle',
        tags_json: JSON.stringify(['zone', 'base']),
        diagram_json: JSON.stringify(defDiagram),
        notes: 'Späte Safety-Rotation nach dem Snap, um 2-High zu tarnen.',
        assignments_json: JSON.stringify(defAssignments),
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
        ball_hash: 'middle',
        tags_json: JSON.stringify(['flag', 'zone-beater']),
        diagram_json: JSON.stringify(flagDiagram),
        notes: '3-Ebenen-Stretch (Corner / Out / Flat) gegen 1-2-2 Zone.',
        assignments_json: JSON.stringify(flagInit.assignments),
        created_by: 'coach-1',
        created_at: now,
        updated_at: now,
      },
    ],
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
    ): Promise<PluginDbQueryResult<T>> {
      const s = sql.replace(/\s+/g, ' ').trim();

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
          created_by: String(params[7]),
          created_at: String(params[8]),
          updated_at: String(params[9]),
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
          if (r.id === params[3] && r.team_id === params[4]) {
            count += 1;
            return {
              ...r,
              name: String(params[0]),
              description: String(params[1]),
              updated_at: String(params[2]),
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
      if (s.startsWith('DELETE FROM mod_playbook_playbooks WHERE team_id = $1')) {
        const before = state.playbooks.length;
        state.playbooks = state.playbooks.filter((r) => r.team_id !== params[0]);
        state.plays = state.plays.filter((p) => p.team_id !== params[0]);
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
      if (s.startsWith('SELECT * FROM mod_playbook_plays WHERE team_id = $1')) {
        const rows = state.plays.filter((p) => p.team_id === params[0]);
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
          ball_hash: String(params[7]),
          tags_json: String(params[8]),
          diagram_json: String(params[9]),
          notes: String(params[10] ?? ''),
          assignments_json: String(params[11]),
          created_by: String(params[12]),
          created_at: String(params[13]),
          updated_at: String(params[14]),
        });
        persist();
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('UPDATE mod_playbook_plays SET name = $1')) {
        let count = 0;
        state.plays = state.plays.map((p) => {
          if (p.id === params[8] && p.team_id === params[9]) {
            count += 1;
            return {
              ...p,
              name: String(params[0]),
              formation_name: String(params[1]),
              ball_hash: String(params[2]),
              tags_json: String(params[3]),
              diagram_json: String(params[4]),
              notes: String(params[5]),
              assignments_json: String(params[6]),
              updated_at: String(params[7]),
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
          created_by: String(params[6]),
          created_at: String(params[7]),
          updated_at: String(params[8]),
        };
        if (existingIdx >= 0) {
          state.formations[existingIdx] = {
            ...state.formations[existingIdx],
            players_json: rec.players_json,
            updated_at: rec.updated_at,
          };
        } else {
          state.formations.push(rec);
        }
        persist();
        return { rows: [], rowCount: 1 };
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
