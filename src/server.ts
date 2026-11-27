import type {
  PluginBackendKontext,
  PluginExportScopeResult,
  PluginScopeItem,
  SidelineBackendPlugin,
} from '@sidelineos/plugin-sdk';
import manifest from '../plugin.manifest.json' with { type: 'json' };
import {
  buildInitialDiagram,
  FORMATS,
  isValidFormat,
} from './domain/formations.ts';
import {
  mirrorAssignments,
  mirrorDiagram,
  mirroredName,
  swapSides,
} from './domain/mirror.ts';
import {
  createPlaybookBundle,
  parsePlaybookBundle,
  sanitizeDiagram,
} from './domain/share.ts';
import { parseTags } from './domain/tags.ts';
import type {
  BallHash,
  FormationRecord,
  PlayAssignment,
  PlayDiagram,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookRecord,
  PlayerTuple,
} from './domain/types.ts';

const MIGRATION_001_SQL = `
CREATE TABLE IF NOT EXISTS mod_playbook_playbooks (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL,
  season TEXT NOT NULL,
  name TEXT NOT NULL,
  format TEXT NOT NULL,
  unit TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_playbooks_team_season
  ON mod_playbook_playbooks (team_id, season);

CREATE TABLE IF NOT EXISTS mod_playbook_formations (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL,
  format TEXT NOT NULL,
  side TEXT NOT NULL,
  name TEXT NOT NULL,
  players_json TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (team_id, format, side, name)
);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_formations_team
  ON mod_playbook_formations (team_id, format, side);

CREATE TABLE IF NOT EXISTS mod_playbook_plays (
  id TEXT PRIMARY KEY,
  playbook_id TEXT NOT NULL REFERENCES mod_playbook_playbooks(id) ON DELETE CASCADE,
  team_id TEXT NOT NULL,
  season TEXT NOT NULL,
  name TEXT NOT NULL,
  side TEXT NOT NULL,
  formation_name TEXT NOT NULL,
  ball_hash TEXT NOT NULL DEFAULT 'middle',
  tags_json TEXT NOT NULL DEFAULT '[]',
  diagram_json TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  assignments_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_plays_playbook
  ON mod_playbook_plays (playbook_id, team_id);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_plays_team_season
  ON mod_playbook_plays (team_id, season);
`.trim();

interface PlaybookRow {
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

interface FormationRow {
  id: string;
  team_id: string;
  format: string;
  side: string;
  name: string;
  players_json: string;
  created_by: string;
  updated_at: string;
}

interface PlayRow {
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

const VALID_UNITS = new Set<PlayUnit>(['OFFENSE', 'DEFENSE', 'SPECIAL_TEAMS']);
const VALID_SIDES = new Set<PlaySide>(['offense', 'defense']);
const VALID_HASHES = new Set<BallHash>(['left', 'middle', 'right']);

function neueId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function darfSchreiben(ctx: PluginBackendKontext): boolean {
  return ctx.teamRolle === 'TEAM_ADMIN' || ctx.teamRolle === 'COACH';
}

function darfUnitSehen(ctx: PluginBackendKontext, unit: PlayUnit): boolean {
  if (darfSchreiben(ctx)) return true;
  if (!ctx.userUnits || ctx.userUnits.length === 0) return true;
  return ctx.userUnits.includes(unit);
}

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapPlaybook(row: PlaybookRow, playCount?: number): PlaybookRecord {
  return {
    id: row.id,
    teamId: row.team_id,
    season: row.season,
    name: row.name,
    format: (isValidFormat(row.format) ? row.format : '11-man tackle') as PlayFormatKey,
    unit: (VALID_UNITS.has(row.unit as PlayUnit) ? row.unit : 'OFFENSE') as PlayUnit,
    description: row.description ?? '',
    ...(playCount !== undefined ? { playCount } : {}),
    createdBy: row.created_by,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapPlay(row: PlayRow): PlayRecord {
  const formatFallback: PlayFormatKey = '11-man tackle';
  const diagram = parseJsonSafe<PlayDiagram>(row.diagram_json, {
    format: formatFallback,
    primarySide: 'offense',
    ballHash: 'middle',
    players: [],
  });
  return {
    id: row.id,
    playbookId: row.playbook_id,
    teamId: row.team_id,
    season: row.season,
    name: row.name,
    side: (VALID_SIDES.has(row.side as PlaySide) ? row.side : 'offense') as PlaySide,
    formationName: row.formation_name,
    ballHash: (VALID_HASHES.has(row.ball_hash as BallHash) ? row.ball_hash : 'middle') as BallHash,
    tags: parseJsonSafe<string[]>(row.tags_json, []),
    diagram,
    notes: row.notes ?? '',
    assignments: parseJsonSafe<PlayAssignment[]>(row.assignments_json, []),
    createdBy: row.created_by,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapCustomFormation(row: FormationRow): FormationRecord {
  return {
    id: row.id,
    teamId: row.team_id,
    format: (isValidFormat(row.format) ? row.format : '11-man tackle') as PlayFormatKey,
    side: (VALID_SIDES.has(row.side as PlaySide) ? row.side : 'offense') as PlaySide,
    name: row.name,
    players: parseJsonSafe<PlayerTuple[]>(row.players_json, []),
    isBuiltIn: false,
    createdBy: row.created_by,
    updatedAt: String(row.updated_at),
  };
}

function listeEingebauteFormationen(formatFilter?: PlayFormatKey): FormationRecord[] {
  const ergebnis: FormationRecord[] = [];
  const keys = formatFilter ? [formatFilter] : (Object.keys(FORMATS) as PlayFormatKey[]);
  for (const formatKey of keys) {
    const def = FORMATS[formatKey];
    if (!def) continue;
    for (const side of ['offense', 'defense'] as const) {
      for (const [name, players] of Object.entries(def[side])) {
        ergebnis.push({
          id: `builtin:${formatKey}:${side}:${name}`,
          format: formatKey,
          side,
          name,
          players: players.map((p) => [...p] as PlayerTuple),
          isBuiltIn: true,
        });
      }
    }
  }
  return ergebnis;
}

function normalisierePfad(rawPath: string): string {
  const bereinigt = rawPath.split('?')[0].replace(/\/+$/, '');
  return bereinigt.startsWith('/') ? bereinigt : `/${bereinigt}`;
}

function leseStringFeld(obj: Record<string, unknown>, key: string, maxLen = 120): string {
  const val = obj[key];
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function validierePlayerTuples(raw: unknown): PlayerTuple[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 22) return null;
  const ergebnis: PlayerTuple[] = [];
  for (const item of raw) {
    if (!Array.isArray(item) || item.length !== 3) return null;
    const label = typeof item[0] === 'string' ? item[0].trim().slice(0, 8) : '';
    const x = typeof item[1] === 'number' && Number.isFinite(item[1]) ? item[1] : null;
    const depth = typeof item[2] === 'number' && Number.isFinite(item[2]) ? item[2] : null;
    if (!label || x === null || depth === null || Math.abs(x) > 35 || depth < 0 || depth > 35) {
      return null;
    }
    ergebnis.push([label, Math.round(x * 10) / 10 + 0, Math.round(depth * 10) / 10 + 0]);
  }
  return ergebnis;
}

const backendPlugin: SidelineBackendPlugin = {
  manifest: manifest as SidelineBackendPlugin['manifest'],
  migrations: [{ name: '001_playbook_init.sql', sql: MIGRATION_001_SQL }],

  async handleRequest(req, ctx) {
    const method = req.method.toUpperCase();
    const path = normalisierePfad(req.path || '/');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const querySeason =
      typeof req.query?.season === 'string' && req.query.season.trim()
        ? req.query.season.trim()
        : ctx.team.aktiveSaison;

    // ------------------------------------------------------------------
    // GET /playbooks — Liste aller Playbooks des Teams (gefiltert nach Saison & Unit)
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/playbooks') {
      const seasonAlle = querySeason === 'ALL';
      const pbRes = seasonAlle
        ? await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE team_id = $1 ORDER BY updated_at DESC`,
            [ctx.team.id]
          )
        : await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE team_id = $1 AND season = $2 ORDER BY updated_at DESC`,
            [ctx.team.id, querySeason]
          );

      const playsRes = await ctx.db.query<{ playbook_id: string }>(
        `SELECT playbook_id FROM mod_playbook_plays WHERE team_id = $1`,
        [ctx.team.id]
      );
      const countMap = new Map<string, number>();
      for (const row of playsRes.rows) {
        countMap.set(row.playbook_id, (countMap.get(row.playbook_id) ?? 0) + 1);
      }

      const playbooks = pbRes.rows
        .map((r) => mapPlaybook(r, countMap.get(r.id) ?? 0))
        .filter((pb) => darfUnitSehen(ctx, pb.unit));

      return { status: 200, body: { playbooks } };
    }

    // ------------------------------------------------------------------
    // POST /playbooks — Neues Playbook anlegen (nur Coach / Team-Admin)
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/playbooks') {
      if (!darfSchreiben(ctx)) {
        return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Playbooks anlegen.' } };
      }
      const name = leseStringFeld(body, 'name', 100);
      const format = body.format;
      const unit = VALID_UNITS.has(body.unit as PlayUnit) ? (body.unit as PlayUnit) : 'OFFENSE';
      const description = leseStringFeld(body, 'description', 600);
      const season = leseStringFeld(body, 'season', 20) || ctx.team.aktiveSaison;

      if (!name) {
        return { status: 400, body: { fehler: 'Playbook-Name ist erforderlich.' } };
      }
      if (!isValidFormat(format)) {
        return { status: 400, body: { fehler: 'Ungültiges Football-Format.' } };
      }

      const id = neueId('pb');
      const now = new Date().toISOString();
      await ctx.db.query(
        `INSERT INTO mod_playbook_playbooks
          (id, team_id, season, name, format, unit, description, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [id, ctx.team.id, season, name, format, unit, description, ctx.user.uuid, now, now]
      );

      const playbook: PlaybookRecord = {
        id,
        teamId: ctx.team.id,
        season,
        name,
        format,
        unit,
        description,
        playCount: 0,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      return { status: 201, body: { playbook } };
    }

    // ------------------------------------------------------------------
    // POST /playbooks/import — Validierten JSON-Export importieren
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/playbooks/import') {
      if (!darfSchreiben(ctx)) {
        return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Playbooks importieren.' } };
      }
      const rawJson = typeof body.rawJson === 'string' ? body.rawJson : JSON.stringify(body.bundle ?? '');
      let parsed: ReturnType<typeof parsePlaybookBundle>;
      try {
        parsed = parsePlaybookBundle(rawJson);
      } catch (err) {
        return {
          status: 400,
          body: { fehler: err instanceof Error ? err.message : 'Ungültige Import-Datei.' },
        };
      }

      const { bundle, skipped } = parsed;
      const now = new Date().toISOString();
      const season = leseStringFeld(body, 'season', 20) || ctx.team.aktiveSaison;
      const pbId = neueId('pb');

      await ctx.db.query(
        `INSERT INTO mod_playbook_playbooks
          (id, team_id, season, name, format, unit, description, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          pbId,
          ctx.team.id,
          season,
          bundle.playbook.name,
          bundle.playbook.format,
          bundle.playbook.unit,
          bundle.playbook.description,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      for (const form of bundle.customFormations) {
        const fId = neueId('fm');
        await ctx.db.query(
          `INSERT INTO mod_playbook_formations
            (id, team_id, format, side, name, players_json, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (team_id, format, side, name) DO UPDATE SET players_json = EXCLUDED.players_json, updated_at = EXCLUDED.updated_at`,
          [
            fId,
            ctx.team.id,
            bundle.playbook.format,
            form.side,
            form.name,
            JSON.stringify(form.players),
            ctx.user.uuid,
            now,
            now,
          ]
        );
      }

      for (const play of bundle.plays) {
        const playId = neueId('pl');
        await ctx.db.query(
          `INSERT INTO mod_playbook_plays
            (id, playbook_id, team_id, season, name, side, formation_name, ball_hash, tags_json, diagram_json, notes, assignments_json, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            playId,
            pbId,
            ctx.team.id,
            season,
            play.name,
            play.side,
            play.formationName,
            play.ballHash,
            JSON.stringify(play.tags),
            JSON.stringify(play.diagram),
            play.notes,
            JSON.stringify(play.assignments),
            ctx.user.uuid,
            now,
            now,
          ]
        );
      }

      return {
        status: 201,
        body: {
          playbookId: pbId,
          importedPlays: bundle.plays.length,
          importedFormations: bundle.customFormations.length,
          skipped,
        },
      };
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id/export
    // ------------------------------------------------------------------
    const exportMatch = path.match(/^\/playbooks\/([^/]+)\/export$/);
    if (method === 'GET' && exportMatch) {
      const pbId = exportMatch[1];
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [pbId, ctx.team.id]
      );
      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const playbook = mapPlaybook(pbRes.rows[0]);
      if (!darfUnitSehen(ctx, playbook.unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }
      const playsRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND team_id = $2 ORDER BY name ASC`,
        [pbId, ctx.team.id]
      );
      const formRes = await ctx.db.query<FormationRow>(
        `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2`,
        [ctx.team.id, playbook.format]
      );
      const bundle = createPlaybookBundle({
        playbook,
        plays: playsRes.rows.map(mapPlay),
        customFormations: formRes.rows.map(mapCustomFormation),
      });
      return { status: 200, body: { bundle } };
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id/plays (GET & POST)
    // ------------------------------------------------------------------
    const pbPlaysMatch = path.match(/^\/playbooks\/([^/]+)\/plays$/);
    if (pbPlaysMatch) {
      const pbId = pbPlaysMatch[1];
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [pbId, ctx.team.id]
      );
      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const playbook = mapPlaybook(pbRes.rows[0]);
      if (!darfUnitSehen(ctx, playbook.unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }

      if (method === 'GET') {
        const playsRes = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND team_id = $2 ORDER BY updated_at DESC`,
          [pbId, ctx.team.id]
        );
        return { status: 200, body: { playbook, plays: playsRes.rows.map(mapPlay) } };
      }

      if (method === 'POST') {
        if (!darfSchreiben(ctx)) {
          return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Plays erstellen.' } };
        }
        const name = leseStringFeld(body, 'name', 100);
        if (!name) {
          return { status: 400, body: { fehler: 'Play-Name ist erforderlich.' } };
        }
        const side: PlaySide = VALID_SIDES.has(body.side as PlaySide)
          ? (body.side as PlaySide)
          : playbook.unit === 'DEFENSE'
            ? 'defense'
            : 'offense';
        const ballHash: BallHash = VALID_HASHES.has(body.ballHash as BallHash)
          ? (body.ballHash as BallHash)
          : 'middle';
        const formatDef = FORMATS[playbook.format];
        const formationName =
          leseStringFeld(body, 'formationName', 80) || Object.keys(formatDef[side])[0];
        const opposingFormation = leseStringFeld(body, 'opposingFormation', 80) || undefined;
        const notes = leseStringFeld(body, 'notes', 2000);
        const tags = Array.isArray(body.tags)
          ? parseTags(body.tags.filter((t): t is string => typeof t === 'string').join(','))
          : typeof body.tags === 'string'
            ? parseTags(body.tags)
            : [];

        let diagram = body.diagram ? sanitizeDiagram(body.diagram, playbook.format) : null;
        let assignments: PlayAssignment[] = Array.isArray(body.assignments)
          ? (body.assignments as PlayAssignment[])
          : [];

        if (!diagram) {
          // Zuerst Team-Custom-Formation prüfen, sonst Built-in-Formation nutzen
          const customRes = await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 AND side = $3 AND name = $4`,
            [ctx.team.id, playbook.format, side, formationName]
          );
          const primaryPlayers: PlayerTuple[] =
            customRes.rows.length > 0
              ? parseJsonSafe<PlayerTuple[]>(customRes.rows[0].players_json, [])
              : formatDef[side][formationName] ?? Object.values(formatDef[side])[0];

          const oppSide: PlaySide = side === 'offense' ? 'defense' : 'offense';
          let opposingPlayers: PlayerTuple[] | undefined;
          if (opposingFormation) {
            const customOpp = await ctx.db.query<FormationRow>(
              `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 AND side = $3 AND name = $4`,
              [ctx.team.id, playbook.format, oppSide, opposingFormation]
            );
            opposingPlayers =
              customOpp.rows.length > 0
                ? parseJsonSafe<PlayerTuple[]>(customOpp.rows[0].players_json, [])
                : formatDef[oppSide][opposingFormation];
          }

          const init = buildInitialDiagram({
            format: playbook.format,
            primarySide: side,
            primaryPlayers,
            ballHash,
            opposingFormation,
            opposingPlayers,
          });
          diagram = init.diagram;
          assignments = init.assignments;
        }

        const playId = neueId('pl');
        const now = new Date().toISOString();
        await ctx.db.query(
          `INSERT INTO mod_playbook_plays
            (id, playbook_id, team_id, season, name, side, formation_name, ball_hash, tags_json, diagram_json, notes, assignments_json, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            playId,
            pbId,
            ctx.team.id,
            playbook.season,
            name,
            side,
            formationName,
            ballHash,
            JSON.stringify(tags),
            JSON.stringify(diagram),
            notes,
            JSON.stringify(assignments),
            ctx.user.uuid,
            now,
            now,
          ]
        );

        await ctx.db.query(
          `UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND team_id = $3`,
          [now, pbId, ctx.team.id]
        );

        const play: PlayRecord = {
          id: playId,
          playbookId: pbId,
          teamId: ctx.team.id,
          season: playbook.season,
          name,
          side,
          formationName,
          ballHash,
          tags,
          diagram,
          notes,
          assignments,
          createdBy: ctx.user.uuid,
          createdAt: now,
          updatedAt: now,
        };
        return { status: 201, body: { play } };
      }
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id (PATCH / DELETE)
    // ------------------------------------------------------------------
    const pbMatch = path.match(/^\/playbooks\/([^/]+)$/);
    if (pbMatch) {
      const pbId = pbMatch[1];
      if (!darfSchreiben(ctx)) {
        return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Playbooks ändern.' } };
      }
      if (method === 'DELETE') {
        const res = await ctx.db.query(
          `DELETE FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
          [pbId, ctx.team.id]
        );
        if (res.rowCount === 0) {
          return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
        }
        return { status: 200, body: { geloescht: true } };
      }
      if (method === 'PATCH') {
        const name = leseStringFeld(body, 'name', 100);
        const description = leseStringFeld(body, 'description', 600);
        if (!name) {
          return { status: 400, body: { fehler: 'Playbook-Name darf nicht leer sein.' } };
        }
        const now = new Date().toISOString();
        const res = await ctx.db.query(
          `UPDATE mod_playbook_playbooks SET name = $1, description = $2, updated_at = $3 WHERE id = $4 AND team_id = $5`,
          [name, description, now, pbId, ctx.team.id]
        );
        if (res.rowCount === 0) {
          return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
        }
        return { status: 200, body: { ok: true } };
      }
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/mirror — Gespiegelte Kopie eines Plays anlegen
    // ------------------------------------------------------------------
    const mirrorMatch = path.match(/^\/plays\/([^/]+)\/mirror$/);
    if (method === 'POST' && mirrorMatch) {
      if (!darfSchreiben(ctx)) {
        return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Plays spiegeln.' } };
      }
      const playId = mirrorMatch[1];
      const existing = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
        [playId, ctx.team.id]
      );
      if (existing.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const src = mapPlay(existing.rows[0]);
      const newDiagram = mirrorDiagram(src.diagram);
      const newName = leseStringFeld(body, 'name', 100) || mirroredName(src.name);
      const newFormation = swapSides(src.formationName);
      const newNotes = swapSides(src.notes);
      const newAssignments = mirrorAssignments(src.assignments);
      const newId = neueId('pl');
      const now = new Date().toISOString();

      await ctx.db.query(
        `INSERT INTO mod_playbook_plays
          (id, playbook_id, team_id, season, name, side, formation_name, ball_hash, tags_json, diagram_json, notes, assignments_json, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          newId,
          src.playbookId,
          ctx.team.id,
          src.season,
          newName,
          src.side,
          newFormation,
          newDiagram.ballHash,
          JSON.stringify(src.tags),
          JSON.stringify(newDiagram),
          newNotes,
          JSON.stringify(newAssignments),
          ctx.user.uuid,
          now,
          now,
        ]
      );

      const play: PlayRecord = {
        ...src,
        id: newId,
        name: newName,
        formationName: newFormation,
        ballHash: newDiagram.ballHash,
        diagram: newDiagram,
        notes: newNotes,
        assignments: newAssignments,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      return { status: 201, body: { play } };
    }

    // ------------------------------------------------------------------
    // Match /plays/:id (PUT / DELETE)
    // ------------------------------------------------------------------
    const playMatch = path.match(/^\/plays\/([^/]+)$/);
    if (playMatch) {
      const playId = playMatch[1];
      if (!darfSchreiben(ctx)) {
        return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Plays bearbeiten.' } };
      }

      if (method === 'DELETE') {
        const res = await ctx.db.query(
          `DELETE FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
          [playId, ctx.team.id]
        );
        if (res.rowCount === 0) {
          return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
        }
        return { status: 200, body: { geloescht: true } };
      }

      if (method === 'PUT') {
        const existingRes = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
          [playId, ctx.team.id]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
        }
        const prev = mapPlay(existingRes.rows[0]);
        const name = leseStringFeld(body, 'name', 100) || prev.name;
        const formationName = leseStringFeld(body, 'formationName', 80) || prev.formationName;
        const notes = typeof body.notes === 'string' ? body.notes.slice(0, 2000) : prev.notes;
        const tags = Array.isArray(body.tags)
          ? parseTags(body.tags.filter((t): t is string => typeof t === 'string').join(','))
          : typeof body.tags === 'string'
            ? parseTags(body.tags)
            : prev.tags;
        const diagram = body.diagram
          ? sanitizeDiagram(body.diagram, prev.diagram.format)
          : prev.diagram;
        if (!diagram) {
          return { status: 400, body: { fehler: 'Ungültige Diagrammdaten.' } };
        }
        const ballHash: BallHash = VALID_HASHES.has(body.ballHash as BallHash)
          ? (body.ballHash as BallHash)
          : diagram.ballHash;
        const assignments: PlayAssignment[] = Array.isArray(body.assignments)
          ? body.assignments
              .map((a): PlayAssignment | null => {
                if (!a || typeof a !== 'object') return null;
                const rec = a as Record<string, unknown>;
                const playerId = leseStringFeld(rec, 'playerId', 32);
                const position = leseStringFeld(rec, 'position', 32);
                if (!playerId || !position) return null;
                return { playerId, position, text: leseStringFeld(rec, 'text', 240) };
              })
              .filter((x): x is PlayAssignment => x !== null)
          : prev.assignments;

        const now = new Date().toISOString();
        await ctx.db.query(
          `UPDATE mod_playbook_plays
             SET name = $1, formation_name = $2, ball_hash = $3, tags_json = $4,
                 diagram_json = $5, notes = $6, assignments_json = $7, updated_at = $8
           WHERE id = $9 AND team_id = $10`,
          [
            name,
            formationName,
            ballHash,
            JSON.stringify(tags),
            JSON.stringify(diagram),
            notes,
            JSON.stringify(assignments),
            now,
            playId,
            ctx.team.id,
          ]
        );

        const updated: PlayRecord = {
          ...prev,
          name,
          formationName,
          ballHash,
          tags,
          diagram,
          notes,
          assignments,
          updatedAt: now,
        };
        return { status: 200, body: { play: updated } };
      }
    }

    // ------------------------------------------------------------------
    // GET & POST /formations — Built-in + benutzerdefinierte Team-Formationen
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/formations') {
      const formatFilter = isValidFormat(req.query?.format) ? req.query.format : undefined;
      const customRes = formatFilter
        ? await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 ORDER BY name ASC`,
            [ctx.team.id, formatFilter]
          )
        : await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE team_id = $1 ORDER BY name ASC`,
            [ctx.team.id]
          );

      const formations = [
        ...listeEingebauteFormationen(formatFilter),
        ...customRes.rows.map(mapCustomFormation),
      ];
      return { status: 200, body: { formations } };
    }

    if (method === 'POST' && path === '/formations') {
      if (!darfSchreiben(ctx)) {
        return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Formationen speichern.' } };
      }
      const name = leseStringFeld(body, 'name', 80);
      const format = body.format;
      const side = body.side;
      const players = validierePlayerTuples(body.players);
      if (!name || !isValidFormat(format) || !VALID_SIDES.has(side as PlaySide) || !players) {
        return { status: 400, body: { fehler: 'Ungültige Formationsdaten.' } };
      }
      const id = neueId('fm');
      const now = new Date().toISOString();
      await ctx.db.query(
        `INSERT INTO mod_playbook_formations
          (id, team_id, format, side, name, players_json, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (team_id, format, side, name)
         DO UPDATE SET players_json = EXCLUDED.players_json, updated_at = EXCLUDED.updated_at`,
        [id, ctx.team.id, format, side, name, JSON.stringify(players), ctx.user.uuid, now, now]
      );
      const formation: FormationRecord = {
        id,
        teamId: ctx.team.id,
        format,
        side: side as PlaySide,
        name,
        players,
        isBuiltIn: false,
        createdBy: ctx.user.uuid,
        updatedAt: now,
      };
      return { status: 201, body: { formation } };
    }

    const formDelMatch = path.match(/^\/formations\/([^/]+)$/);
    if (method === 'DELETE' && formDelMatch) {
      if (!darfSchreiben(ctx)) {
        return { status: 403, body: { fehler: 'Nur Coaches und Team-Admins dürfen Formationen löschen.' } };
      }
      const fId = formDelMatch[1];
      const res = await ctx.db.query(
        `DELETE FROM mod_playbook_formations WHERE id = $1 AND team_id = $2`,
        [fId, ctx.team.id]
      );
      if (res.rowCount === 0) {
        return { status: 404, body: { fehler: 'Eigene Formation nicht gefunden.' } };
      }
      return { status: 200, body: { geloescht: true } };
    }

    return { status: 404, body: { fehler: `Unbekannter Endpunkt: ${method} ${path}` } };
  },

  async listExportableItems(ctx, options): Promise<PluginScopeItem[]> {
    const season = options?.season;
    const res =
      season && season !== 'ALL'
        ? await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE team_id = $1 AND season = $2 ORDER BY name ASC`,
            [ctx.team.id, season]
          )
        : await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE team_id = $1 ORDER BY name ASC`,
            [ctx.team.id]
          );
    return res.rows.map((r) => ({
      id: r.id,
      title: `${r.name} (${r.format})`,
      type: 'playbook',
      season: r.season,
      updatedAt: String(r.updated_at),
    }));
  },

  async exportScope(ctx, options): Promise<PluginExportScopeResult> {
    const pbRes = await ctx.db.query<PlaybookRow>(
      `SELECT * FROM mod_playbook_playbooks WHERE team_id = $1`,
      [ctx.team.id]
    );
    const filterIds = options?.itemIds ? new Set(options.itemIds) : null;
    const playbooks = pbRes.rows
      .map((r) => mapPlaybook(r))
      .filter((pb) => (!filterIds || filterIds.has(pb.id)) && (!options?.season || options.season === 'ALL' || pb.season === options.season));

    const playsRes = await ctx.db.query<PlayRow>(
      `SELECT * FROM mod_playbook_plays WHERE team_id = $1`,
      [ctx.team.id]
    );
    const pbIdSet = new Set(playbooks.map((p) => p.id));
    const plays = playsRes.rows.map(mapPlay).filter((p) => pbIdSet.has(p.playbookId));

    const formRes = await ctx.db.query<FormationRow>(
      `SELECT * FROM mod_playbook_formations WHERE team_id = $1`,
      [ctx.team.id]
    );
    const customFormations = formRes.rows.map(mapCustomFormation);

    return {
      pluginId: 'playbook',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: { playbooks, plays, customFormations },
    };
  },

  async importScope(ctx, bundle, options) {
    const data = (bundle.data ?? {}) as {
      playbooks?: PlaybookRecord[];
      plays?: PlayRecord[];
    };
    const playbooks = Array.isArray(data.playbooks) ? data.playbooks : [];
    const plays = Array.isArray(data.plays) ? data.plays : [];
    let imported = 0;
    let skipped = 0;

    if (options?.mode === 'replace') {
      await ctx.db.query(`DELETE FROM mod_playbook_playbooks WHERE team_id = $1`, [ctx.team.id]);
    }

    const idMap = new Map<string, string>();
    const now = new Date().toISOString();

    for (const pb of playbooks) {
      if (!pb?.name || !isValidFormat(pb.format)) {
        skipped += 1;
        continue;
      }
      const newPbId = neueId('pb');
      idMap.set(pb.id, newPbId);
      await ctx.db.query(
        `INSERT INTO mod_playbook_playbooks
          (id, team_id, season, name, format, unit, description, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          newPbId,
          ctx.team.id,
          pb.season || ctx.team.aktiveSaison,
          pb.name.slice(0, 100),
          pb.format,
          VALID_UNITS.has(pb.unit) ? pb.unit : 'OFFENSE',
          (pb.description ?? '').slice(0, 600),
          ctx.user.uuid,
          now,
          now,
        ]
      );
      imported += 1;
    }

    for (const pl of plays) {
      const targetPbId = idMap.get(pl.playbookId);
      const diagram = sanitizeDiagram(pl.diagram, '11-man tackle');
      if (!targetPbId || !pl?.name || !diagram) {
        skipped += 1;
        continue;
      }
      await ctx.db.query(
        `INSERT INTO mod_playbook_plays
          (id, playbook_id, team_id, season, name, side, formation_name, ball_hash, tags_json, diagram_json, notes, assignments_json, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          neueId('pl'),
          targetPbId,
          ctx.team.id,
          pl.season || ctx.team.aktiveSaison,
          pl.name.slice(0, 100),
          VALID_SIDES.has(pl.side) ? pl.side : 'offense',
          (pl.formationName || 'Custom').slice(0, 80),
          VALID_HASHES.has(pl.ballHash) ? pl.ballHash : 'middle',
          JSON.stringify(Array.isArray(pl.tags) ? pl.tags : []),
          JSON.stringify(diagram),
          (pl.notes ?? '').slice(0, 2000),
          JSON.stringify(Array.isArray(pl.assignments) ? pl.assignments : []),
          ctx.user.uuid,
          now,
          now,
        ]
      );
      imported += 1;
    }

    return { imported, skipped };
  },
};

export default backendPlugin;
