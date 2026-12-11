import type {
  PluginBackendAntwort,
  PluginBackendKontext,
  PluginManifest,
  SidelineBackendPlugin,
} from '@sidelineos/plugin-sdk';
import manifest from '../plugin.json' with { type: 'json' };
import sql001PlaybookInit from '../migrations/001_playbook_init.sql';
import sql002PlaybookV2Metadata from '../migrations/002_playbook_v2_metadata.sql';
import {
  buildInitialDiagram,
  FORMATS,
  getDefaultFieldSpanForFormation,
  getOpposingFormationSide,
  isValidFormat,
} from './domain/formations.ts';
import {
  mirrorAssignments,
  mirrorDiagram,
  mirroredName,
  swapSides,
} from './domain/mirror.ts';
import {
  buildFormationStoragePath,
  buildPlayStoragePath,
  buildPlaybookStoragePath,
  computeSha256Hex,
  parsePlayMarkdown,
  serializeFormationJson,
  serializePlayMarkdown,
  serializePlaybookMetaJson,
} from './domain/playFile.ts';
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

interface PlaybookRow {
  id: string;
  team_id: string;
  season: string;
  name: string;
  format: string;
  unit: string;
  description: string;
  storage_key?: string | null;
  content_sha256?: string | null;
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
  storage_key?: string | null;
  content_sha256?: string | null;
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
  play_type?: string | null;
  ball_hash: string;
  tags_json: string;
  diagram_json: string;
  notes: string;
  assignments_json: string;
  storage_key?: string | null;
  content_sha256?: string | null;
  storage_synced_at?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

const VALID_UNITS = new Set<PlayUnit>(['OFFENSE', 'DEFENSE', 'SPECIAL_TEAMS']);
const VALID_SIDES = new Set<PlaySide>(['offense', 'defense', 'special_teams']);
const VALID_HASHES = new Set<BallHash>(['left', 'middle', 'right']);

function defaultSeason(): string {
  return String(new Date().getFullYear());
}

function neueId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function hatSchreibRolle(ctx: PluginBackendKontext): boolean {
  return ctx.effektiveTeamRolle === 'TEAM_ADMIN' || ctx.effektiveTeamRolle === 'STAFF';
}

function pruefeSchreibzugriff(ctx: PluginBackendKontext): PluginBackendAntwort | null {
  if (ctx.isReadOnly) {
    return {
      status: 409,
      body: {
        fehler: 'Dieses Team ist archiviert (Schreibschutz aktiv).',
        code: 'TEAM_ARCHIVED_READ_ONLY',
      },
    };
  }
  if (!hatSchreibRolle(ctx)) {
    return {
      status: 403,
      body: { fehler: 'Nur Staff und Team-Admins dürfen Änderungen vornehmen.' },
    };
  }
  return null;
}

/**
 * Filtert Playbooks anhand sportartagnostischer `ctx.userGroups` (SDK v2.0).
 * Erkennen die Team-Gruppen Football-Units (Offense / Defense / Special Teams),
 * sehen Mitglieder nur ihre zugewiesenen Units; sonst bleiben alle Playbooks sichtbar.
 */
function darfUnitSehen(ctx: PluginBackendKontext, unit: PlayUnit): boolean {
  if (hatSchreibRolle(ctx)) return true;
  if (!Array.isArray(ctx.userGroups) || ctx.userGroups.length === 0) return true;

  const normalized = ctx.userGroups.map((g) =>
    g.trim().toUpperCase().replace(/[\s-]+/g, '_')
  );
  const erkannteUnits = new Set<PlayUnit>();
  for (const grp of normalized) {
    if (grp === 'OFFENSE' || grp.includes('OFFENSE')) erkannteUnits.add('OFFENSE');
    if (grp === 'DEFENSE' || grp.includes('DEFENSE')) erkannteUnits.add('DEFENSE');
    if (grp === 'SPECIAL_TEAMS' || grp.includes('SPECIAL')) erkannteUnits.add('SPECIAL_TEAMS');
  }
  if (erkannteUnits.size === 0) return true;
  return erkannteUnits.has(unit);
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
    storageKey: row.storage_key ?? null,
    contentSha256: row.content_sha256 ?? null,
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
    playType: row.play_type ?? '',
    ballHash: (VALID_HASHES.has(row.ball_hash as BallHash) ? row.ball_hash : 'middle') as BallHash,
    tags: parseJsonSafe<string[]>(row.tags_json, []),
    diagram,
    notes: row.notes ?? '',
    assignments: parseJsonSafe<PlayAssignment[]>(row.assignments_json, []),
    storageKey: row.storage_key ?? null,
    contentSha256: row.content_sha256 ?? null,
    storageSyncedAt: row.storage_synced_at ? String(row.storage_synced_at) : null,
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
    storageKey: row.storage_key ?? null,
    contentSha256: row.content_sha256 ?? null,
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
    for (const side of ['offense', 'defense', 'special_teams'] as const) {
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
    if (!label || x === null || depth === null || Math.abs(x) > 35 || depth < 0 || depth > 55) {
      return null;
    }
    ergebnis.push([label, Math.round(x * 10) / 10 + 0, Math.round(depth * 10) / 10 + 0]);
  }
  return ergebnis;
}

async function deleteStorageObjectSafe(
  ctx: PluginBackendKontext,
  storageKey?: string | null
): Promise<void> {
  if (!storageKey || !ctx.storage || !ctx.hasPermission('storage:team-rw')) return;
  try {
    await ctx.storage.deleteObject(storageKey);
  } catch {
    // Nicht-blockierend: DB-Löschung darf nicht an fehlender Storage-Datei scheitern
  }
}

const backendPlugin: SidelineBackendPlugin = {
  manifest: manifest as PluginManifest,
  migrations: [
    { name: '001_playbook_init.sql', sql: sql001PlaybookInit },
    { name: '002_playbook_v2_metadata.sql', sql: sql002PlaybookV2Metadata },
  ],

  async handleRequest(req, ctx) {
    if (!ctx.team) {
      return { status: 400, body: { fehler: 'Team-Kontext fehlt für Playbook-Anfrage.' } };
    }

    const teamId = ctx.team.id;
    const method = req.method.toUpperCase();
    const path = normalisierePfad(req.path || '/');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const querySeason =
      typeof req.query?.season === 'string' && req.query.season.trim()
        ? req.query.season.trim()
        : 'ALL';

    // ------------------------------------------------------------------
    // GET /seasons — Eigenverwaltete Saisons im Plugin-Schema (SDK v2.0)
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/seasons') {
      const res = await ctx.db.query<{ season: string }>(
        `SELECT DISTINCT season FROM mod_playbook_playbooks WHERE team_id = $1 ORDER BY season DESC`,
        [teamId]
      );
      const current = defaultSeason();
      const set = new Set<string>([current, ...res.rows.map((r) => r.season).filter(Boolean)]);
      const seasons = [...set].sort((a, b) => b.localeCompare(a));
      return { status: 200, body: { seasons, defaultSeason: seasons[0] ?? current } };
    }

    // ------------------------------------------------------------------
    // GET /playbooks — Liste aller Playbooks des Teams (gefiltert nach Saison & Gruppen)
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/playbooks') {
      const seasonAlle = querySeason === 'ALL';
      const pbRes = seasonAlle
        ? await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE team_id = $1 ORDER BY updated_at DESC`,
            [teamId]
          )
        : await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE team_id = $1 AND season = $2 ORDER BY updated_at DESC`,
            [teamId, querySeason]
          );

      const playsRes = await ctx.db.query<{ playbook_id: string }>(
        `SELECT playbook_id FROM mod_playbook_plays WHERE team_id = $1`,
        [teamId]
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
    // POST /playbooks — Neues Playbook anlegen (Staff / Team-Admin)
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/playbooks') {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      const name = leseStringFeld(body, 'name', 100);
      const format = body.format;
      const unit = VALID_UNITS.has(body.unit as PlayUnit) ? (body.unit as PlayUnit) : 'OFFENSE';
      const description = leseStringFeld(body, 'description', 600);
      const season = leseStringFeld(body, 'season', 20) || defaultSeason();

      if (!name) {
        return { status: 400, body: { fehler: 'Playbook-Name ist erforderlich.' } };
      }
      if (!isValidFormat(format)) {
        return { status: 400, body: { fehler: 'Ungültiges Football-Format.' } };
      }

      const id = neueId('pb');
      const now = new Date().toISOString();
      const storageKey = buildPlaybookStoragePath({ id, season, name });
      const playbookDraft: PlaybookRecord = {
        id,
        teamId,
        season,
        name,
        format,
        unit,
        description,
        playCount: 0,
        storageKey,
        contentSha256: null,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      const contentSha256 = await computeSha256Hex(serializePlaybookMetaJson(playbookDraft));
      playbookDraft.contentSha256 = contentSha256;

      await ctx.db.query(
        `INSERT INTO mod_playbook_playbooks
          (id, team_id, season, name, format, unit, description, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          id,
          teamId,
          season,
          name,
          format,
          unit,
          description,
          storageKey,
          contentSha256,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      return { status: 201, body: { playbook: playbookDraft } };
    }

    // ------------------------------------------------------------------
    // POST /playbooks/import — Validierten JSON-Export importieren
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/playbooks/import') {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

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
      const season = leseStringFeld(body, 'season', 20) || defaultSeason();
      const pbId = neueId('pb');
      const pbStorageKey = buildPlaybookStoragePath({ id: pbId, season, name: bundle.playbook.name });
      const pbRecord: PlaybookRecord = {
        id: pbId,
        teamId,
        season,
        name: bundle.playbook.name,
        format: bundle.playbook.format,
        unit: bundle.playbook.unit,
        description: bundle.playbook.description,
        storageKey: pbStorageKey,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      const pbSha = await computeSha256Hex(serializePlaybookMetaJson(pbRecord));

      await ctx.db.query(
        `INSERT INTO mod_playbook_playbooks
          (id, team_id, season, name, format, unit, description, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          pbId,
          teamId,
          season,
          bundle.playbook.name,
          bundle.playbook.format,
          bundle.playbook.unit,
          bundle.playbook.description,
          pbStorageKey,
          pbSha,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      for (const form of bundle.customFormations) {
        const fId = neueId('fm');
        const fKey = buildFormationStoragePath({
          id: fId,
          format: bundle.playbook.format,
          side: form.side,
          name: form.name,
        });
        const fSha = await computeSha256Hex(
          serializeFormationJson({
            id: fId,
            teamId,
            format: bundle.playbook.format,
            side: form.side,
            name: form.name,
            players: form.players,
            isBuiltIn: false,
            updatedAt: now,
          })
        );
        await ctx.db.query(
          `INSERT INTO mod_playbook_formations
            (id, team_id, format, side, name, players_json, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (team_id, format, side, name)
           DO UPDATE SET players_json = EXCLUDED.players_json, storage_key = EXCLUDED.storage_key, content_sha256 = EXCLUDED.content_sha256, updated_at = EXCLUDED.updated_at`,
          [
            fId,
            teamId,
            bundle.playbook.format,
            form.side,
            form.name,
            JSON.stringify(form.players),
            fKey,
            fSha,
            ctx.user.uuid,
            now,
            now,
          ]
        );
      }

      const importedPlayIds: string[] = [];
      for (const play of bundle.plays) {
        const playId = neueId('pl');
        const storageKey = buildPlayStoragePath(pbRecord, { id: playId, name: play.name });
        const md = serializePlayMarkdown({
          id: playId,
          name: play.name,
          season,
          side: play.side,
          formationName: play.formationName,
          playType: play.playType ?? '',
          ballHash: play.ballHash,
          tags: play.tags,
          diagram: play.diagram,
          notes: play.notes,
          assignments: play.assignments,
        });
        const sha = await computeSha256Hex(md);

        await ctx.db.query(
          `INSERT INTO mod_playbook_plays
            (id, playbook_id, team_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
          [
            playId,
            pbId,
            teamId,
            season,
            play.name,
            play.side,
            play.formationName,
            play.playType ?? '',
            play.ballHash,
            JSON.stringify(play.tags),
            JSON.stringify(play.diagram),
            play.notes,
            JSON.stringify(play.assignments),
            storageKey,
            sha,
            ctx.user.uuid,
            now,
            now,
          ]
        );
        importedPlayIds.push(playId);
      }

      return {
        status: 201,
        body: {
          playbookId: pbId,
          importedPlays: bundle.plays.length,
          importedPlayIds,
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
        [pbId, teamId]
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
        [pbId, teamId]
      );
      const formRes = await ctx.db.query<FormationRow>(
        `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2`,
        [teamId, playbook.format]
      );
      const bundle = createPlaybookBundle({
        playbook,
        plays: playsRes.rows.map(mapPlay),
        customFormations: formRes.rows.map(mapCustomFormation),
      });
      return { status: 200, body: { bundle } };
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id/storage/presign-upload (playbook.json)
    // ------------------------------------------------------------------
    const pbPresignMatch = path.match(/^\/playbooks\/([^/]+)\/storage\/presign-upload$/);
    if (method === 'POST' && pbPresignMatch) {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      const pbId = pbPresignMatch[1];
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [pbId, teamId]
      );
      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const playbook = mapPlaybook(pbRes.rows[0]);
      const storageKey = playbook.storageKey || buildPlaybookStoragePath(playbook);
      const jsonContent = serializePlaybookMetaJson(playbook);
      const contentSha256 = await computeSha256Hex(jsonContent);
      const byteLength = new TextEncoder().encode(jsonContent).byteLength;

      if (!ctx.storage || !ctx.hasPermission('storage:team-rw')) {
        return {
          status: 200,
          body: { available: false, storageKey, contentSha256, content: jsonContent, byteLength },
        };
      }

      const signed = await ctx.storage.getSignedUploadUrl({
        objectPath: storageKey,
        contentType: 'application/json; charset=utf-8',
        fileSizeBytes: byteLength,
      });
      return {
        status: 200,
        body: {
          available: true,
          uploadUrl: signed.url,
          key: signed.key,
          storageKey,
          contentSha256,
          content: jsonContent,
          byteLength,
        },
      };
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id/plays/import-file — Einzelne .play.md importieren
    // ------------------------------------------------------------------
    const importPlayFileMatch = path.match(/^\/playbooks\/([^/]+)\/plays\/import-file$/);
    if (method === 'POST' && importPlayFileMatch) {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      const pbId = importPlayFileMatch[1];
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [pbId, teamId]
      );
      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const playbook = mapPlaybook(pbRes.rows[0]);

      const rawMarkdown = typeof body.rawMarkdown === 'string' ? body.rawMarkdown : '';
      let parsedPlay: ReturnType<typeof parsePlayMarkdown>;
      try {
        parsedPlay = parsePlayMarkdown(rawMarkdown, playbook.format);
      } catch (err) {
        return {
          status: 400,
          body: { fehler: err instanceof Error ? err.message : 'Ungültige .play.md-Datei.' },
        };
      }

      const playId = neueId('pl');
      const now = new Date().toISOString();
      const storageKey = buildPlayStoragePath(playbook, { id: playId, name: parsedPlay.name });
      const canonicalMd = serializePlayMarkdown({
        id: playId,
        name: parsedPlay.name,
        season: playbook.season,
        side: parsedPlay.side,
        formationName: parsedPlay.formationName,
        playType: parsedPlay.playType,
        ballHash: parsedPlay.ballHash,
        tags: parsedPlay.tags,
        diagram: parsedPlay.diagram,
        notes: parsedPlay.notes,
        assignments: parsedPlay.assignments,
      });
      const contentSha256 = await computeSha256Hex(canonicalMd);

      await ctx.db.query(
        `INSERT INTO mod_playbook_plays
          (id, playbook_id, team_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
        [
          playId,
          pbId,
          teamId,
          playbook.season,
          parsedPlay.name,
          parsedPlay.side,
          parsedPlay.formationName,
          parsedPlay.playType,
          parsedPlay.ballHash,
          JSON.stringify(parsedPlay.tags),
          JSON.stringify(parsedPlay.diagram),
          parsedPlay.notes,
          JSON.stringify(parsedPlay.assignments),
          storageKey,
          contentSha256,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      await ctx.db.query(
        `UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND team_id = $3`,
        [now, pbId, teamId]
      );

      const play: PlayRecord = {
        id: playId,
        playbookId: pbId,
        teamId,
        season: playbook.season,
        name: parsedPlay.name,
        side: parsedPlay.side,
        formationName: parsedPlay.formationName,
        playType: parsedPlay.playType,
        ballHash: parsedPlay.ballHash,
        tags: parsedPlay.tags,
        diagram: parsedPlay.diagram,
        notes: parsedPlay.notes,
        assignments: parsedPlay.assignments,
        storageKey,
        contentSha256,
        storageSyncedAt: null,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      return { status: 201, body: { play } };
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id/plays (GET & POST)
    // ------------------------------------------------------------------
    const pbPlaysMatch = path.match(/^\/playbooks\/([^/]+)\/plays$/);
    if (pbPlaysMatch) {
      const pbId = pbPlaysMatch[1];
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [pbId, teamId]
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
          [pbId, teamId]
        );
        return { status: 200, body: { playbook, plays: playsRes.rows.map(mapPlay) } };
      }

      if (method === 'POST') {
        const denied = pruefeSchreibzugriff(ctx);
        if (denied) return denied;

        const name = leseStringFeld(body, 'name', 100);
        if (!name) {
          return { status: 400, body: { fehler: 'Play-Name ist erforderlich.' } };
        }
        const side: PlaySide = VALID_SIDES.has(body.side as PlaySide)
          ? (body.side as PlaySide)
          : playbook.unit === 'SPECIAL_TEAMS'
            ? 'special_teams'
            : playbook.unit === 'DEFENSE'
              ? 'defense'
              : 'offense';
        const ballHash: BallHash = VALID_HASHES.has(body.ballHash as BallHash)
          ? (body.ballHash as BallHash)
          : 'middle';
        const formatDef = FORMATS[playbook.format];
        const formationName =
          leseStringFeld(body, 'formationName', 80) || Object.keys(formatDef[side])[0];
        const playType = leseStringFeld(body, 'playType', 40);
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
          const customRes = await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 AND side = $3 AND name = $4`,
            [teamId, playbook.format, side, formationName]
          );
          const primaryPlayers: PlayerTuple[] =
            customRes.rows.length > 0
              ? parseJsonSafe<PlayerTuple[]>(customRes.rows[0].players_json, [])
              : formatDef[side][formationName] ?? Object.values(formatDef[side])[0];

          const oppSide = getOpposingFormationSide(side);
          let opposingPlayers: PlayerTuple[] | undefined;
          if (opposingFormation) {
            const customOpp = await ctx.db.query<FormationRow>(
              `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 AND side = $3 AND name = $4`,
              [teamId, playbook.format, oppSide, opposingFormation]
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
            fieldSpanYards: getDefaultFieldSpanForFormation(side, formationName),
          });
          diagram = init.diagram;
          assignments = init.assignments;
        }

        const playId = neueId('pl');
        const now = new Date().toISOString();
        const storageKey = buildPlayStoragePath(playbook, { id: playId, name });
        const canonicalMd = serializePlayMarkdown({
          id: playId,
          name,
          season: playbook.season,
          side,
          formationName,
          playType,
          ballHash,
          tags,
          diagram,
          notes,
          assignments,
        });
        const contentSha256 = await computeSha256Hex(canonicalMd);

        await ctx.db.query(
          `INSERT INTO mod_playbook_plays
            (id, playbook_id, team_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
          [
            playId,
            pbId,
            teamId,
            playbook.season,
            name,
            side,
            formationName,
            playType,
            ballHash,
            JSON.stringify(tags),
            JSON.stringify(diagram),
            notes,
            JSON.stringify(assignments),
            storageKey,
            contentSha256,
            ctx.user.uuid,
            now,
            now,
          ]
        );

        await ctx.db.query(
          `UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND team_id = $3`,
          [now, pbId, teamId]
        );

        const play: PlayRecord = {
          id: playId,
          playbookId: pbId,
          teamId,
          season: playbook.season,
          name,
          side,
          formationName,
          playType,
          ballHash,
          tags,
          diagram,
          notes,
          assignments,
          storageKey,
          contentSha256,
          storageSyncedAt: null,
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
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      if (method === 'DELETE') {
        const pbExisting = await ctx.db.query<PlaybookRow>(
          `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
          [pbId, teamId]
        );
        if (pbExisting.rows.length === 0) {
          return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
        }
        const playsExisting = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND team_id = $2`,
          [pbId, teamId]
        );
        for (const row of playsExisting.rows) {
          await deleteStorageObjectSafe(ctx, row.storage_key);
        }
        await deleteStorageObjectSafe(ctx, pbExisting.rows[0].storage_key);

        await ctx.db.query(
          `DELETE FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
          [pbId, teamId]
        );
        return { status: 200, body: { geloescht: true } };
      }

      if (method === 'PATCH') {
        const existingRes = await ctx.db.query<PlaybookRow>(
          `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
          [pbId, teamId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
        }
        const prev = mapPlaybook(existingRes.rows[0]);
        const name = leseStringFeld(body, 'name', 100);
        const description = leseStringFeld(body, 'description', 600);
        if (!name) {
          return { status: 400, body: { fehler: 'Playbook-Name darf nicht leer sein.' } };
        }
        const now = new Date().toISOString();
        const storageKey = prev.storageKey || buildPlaybookStoragePath({ id: pbId, season: prev.season, name });
        const contentSha256 = await computeSha256Hex(
          serializePlaybookMetaJson({ ...prev, name, description, updatedAt: now })
        );
        await ctx.db.query(
          `UPDATE mod_playbook_playbooks SET name = $1, description = $2, storage_key = $3, content_sha256 = $4, updated_at = $5 WHERE id = $6 AND team_id = $7`,
          [name, description, storageKey, contentSha256, now, pbId, teamId]
        );
        return { status: 200, body: { ok: true } };
      }
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/storage/presign-upload — Presigned Upload-URL für .play.md (Option B)
    // ------------------------------------------------------------------
    const playPresignMatch = path.match(/^\/plays\/([^/]+)\/storage\/presign-upload$/);
    if (method === 'POST' && playPresignMatch) {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      const playId = playPresignMatch[1];
      const existing = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
        [playId, teamId]
      );
      if (existing.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const play = mapPlay(existing.rows[0]);
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [play.playbookId, teamId]
      );
      const playbook = pbRes.rows[0]
        ? mapPlaybook(pbRes.rows[0])
        : { id: play.playbookId, season: play.season, name: 'playbook' };

      const storageKey = play.storageKey || buildPlayStoragePath(playbook, play);
      const markdown = serializePlayMarkdown(play);
      const contentSha256 = await computeSha256Hex(markdown);
      const byteLength = new TextEncoder().encode(markdown).byteLength;

      if (!ctx.storage || !ctx.hasPermission('storage:team-rw')) {
        return {
          status: 200,
          body: {
            available: false,
            storageKey,
            contentSha256,
            markdown,
            byteLength,
          },
        };
      }

      const signed = await ctx.storage.getSignedUploadUrl({
        objectPath: storageKey,
        contentType: 'text/markdown; charset=utf-8',
        fileSizeBytes: byteLength,
      });

      return {
        status: 200,
        body: {
          available: true,
          uploadUrl: signed.url,
          key: signed.key,
          expiresIn: signed.expiresIn,
          storageKey,
          contentSha256,
          markdown,
          byteLength,
        },
      };
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/storage/confirm — Erfolgreichen Storage-Upload bestätigen
    // ------------------------------------------------------------------
    const playConfirmMatch = path.match(/^\/plays\/([^/]+)\/storage\/confirm$/);
    if (method === 'POST' && playConfirmMatch) {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      const playId = playConfirmMatch[1];
      const existing = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
        [playId, teamId]
      );
      if (existing.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const prev = mapPlay(existing.rows[0]);
      const storageKey = leseStringFeld(body, 'storageKey', 240) || prev.storageKey || '';
      const contentSha256 = leseStringFeld(body, 'contentSha256', 128) || prev.contentSha256 || '';
      const syncedAt = new Date().toISOString();

      await ctx.db.query(
        `UPDATE mod_playbook_plays SET storage_key = $1, content_sha256 = $2, storage_synced_at = $3 WHERE id = $4 AND team_id = $5`,
        [storageKey, contentSha256, syncedAt, playId, teamId]
      );

      return {
        status: 200,
        body: {
          play: {
            ...prev,
            storageKey,
            contentSha256,
            storageSyncedAt: syncedAt,
          },
        },
      };
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/file — Kanonische .play.md-Datei (+ optional Signed Download-URL)
    // ------------------------------------------------------------------
    const playFileMatch = path.match(/^\/plays\/([^/]+)\/file$/);
    if (method === 'GET' && playFileMatch) {
      const playId = playFileMatch[1];
      const existing = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
        [playId, teamId]
      );
      if (existing.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const play = mapPlay(existing.rows[0]);
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [play.playbookId, teamId]
      );
      if (pbRes.rows.length > 0 && !darfUnitSehen(ctx, mapPlaybook(pbRes.rows[0]).unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }
      const playbook = pbRes.rows[0]
        ? mapPlaybook(pbRes.rows[0])
        : { id: play.playbookId, season: play.season, name: 'playbook' };

      const storageKey = play.storageKey || buildPlayStoragePath(playbook, play);
      const filename = storageKey.split('/').pop() || `${play.id}.play.md`;
      const markdown = serializePlayMarkdown(play);
      const contentSha256 = await computeSha256Hex(markdown);

      let downloadUrl: string | undefined;
      if (ctx.storage && ctx.hasPermission('storage:team-rw') && play.storageSyncedAt) {
        try {
          const signed = await ctx.storage.getSignedDownloadUrl({ objectPath: storageKey });
          downloadUrl = signed.url;
        } catch {
          // Optionaler Download-Link, kanonisches Markdown wird immer mitgeliefert
        }
      }

      return {
        status: 200,
        body: {
          filename,
          storageKey,
          contentSha256,
          syncedAt: play.storageSyncedAt ?? null,
          markdown,
          ...(downloadUrl ? { downloadUrl } : {}),
        },
      };
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/mirror — Gespiegelte Kopie eines Plays anlegen
    // ------------------------------------------------------------------
    const mirrorMatch = path.match(/^\/plays\/([^/]+)\/mirror$/);
    if (method === 'POST' && mirrorMatch) {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      const playId = mirrorMatch[1];
      const existing = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
        [playId, teamId]
      );
      if (existing.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const src = mapPlay(existing.rows[0]);
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
        [src.playbookId, teamId]
      );
      const playbook = pbRes.rows[0]
        ? mapPlaybook(pbRes.rows[0])
        : { id: src.playbookId, season: src.season, name: 'playbook' };

      const newDiagram = mirrorDiagram(src.diagram);
      const newName = leseStringFeld(body, 'name', 100) || mirroredName(src.name);
      const newFormation = swapSides(src.formationName);
      const newNotes = swapSides(src.notes);
      const newAssignments = mirrorAssignments(src.assignments);
      const newId = neueId('pl');
      const now = new Date().toISOString();
      const storageKey = buildPlayStoragePath(playbook, { id: newId, name: newName });
      const md = serializePlayMarkdown({
        id: newId,
        name: newName,
        season: src.season,
        side: src.side,
        formationName: newFormation,
        playType: src.playType,
        ballHash: newDiagram.ballHash,
        tags: src.tags,
        diagram: newDiagram,
        notes: newNotes,
        assignments: newAssignments,
      });
      const contentSha256 = await computeSha256Hex(md);

      await ctx.db.query(
        `INSERT INTO mod_playbook_plays
          (id, playbook_id, team_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
        [
          newId,
          src.playbookId,
          teamId,
          src.season,
          newName,
          src.side,
          newFormation,
          src.playType ?? '',
          newDiagram.ballHash,
          JSON.stringify(src.tags),
          JSON.stringify(newDiagram),
          newNotes,
          JSON.stringify(newAssignments),
          storageKey,
          contentSha256,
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
        storageKey,
        contentSha256,
        storageSyncedAt: null,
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
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      if (method === 'DELETE') {
        const existingRes = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
          [playId, teamId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
        }
        await deleteStorageObjectSafe(ctx, existingRes.rows[0].storage_key);
        await ctx.db.query(
          `DELETE FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
          [playId, teamId]
        );
        return { status: 200, body: { geloescht: true } };
      }

      if (method === 'PUT') {
        const existingRes = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE id = $1 AND team_id = $2`,
          [playId, teamId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
        }
        const prev = mapPlay(existingRes.rows[0]);
        const pbRes = await ctx.db.query<PlaybookRow>(
          `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND team_id = $2`,
          [prev.playbookId, teamId]
        );
        const playbook = pbRes.rows[0]
          ? mapPlaybook(pbRes.rows[0])
          : { id: prev.playbookId, season: prev.season, name: 'playbook' };

        const name = leseStringFeld(body, 'name', 100) || prev.name;
        const formationName = leseStringFeld(body, 'formationName', 80) || prev.formationName;
        const playType =
          typeof body.playType === 'string'
            ? body.playType.trim().slice(0, 40)
            : prev.playType ?? '';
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
        const storageKey = prev.storageKey || buildPlayStoragePath(playbook, { id: playId, name });
        const md = serializePlayMarkdown({
          id: playId,
          name,
          season: prev.season,
          side: prev.side,
          formationName,
          playType,
          ballHash,
          tags,
          diagram,
          notes,
          assignments,
        });
        const contentSha256 = await computeSha256Hex(md);

        await ctx.db.query(
          `UPDATE mod_playbook_plays
             SET name = $1, formation_name = $2, play_type = $3, ball_hash = $4, tags_json = $5,
                 diagram_json = $6, notes = $7, assignments_json = $8,
                 storage_key = $9, content_sha256 = $10, storage_synced_at = NULL, updated_at = $11
           WHERE id = $12 AND team_id = $13`,
          [
            name,
            formationName,
            playType,
            ballHash,
            JSON.stringify(tags),
            JSON.stringify(diagram),
            notes,
            JSON.stringify(assignments),
            storageKey,
            contentSha256,
            now,
            playId,
            teamId,
          ]
        );

        const updated: PlayRecord = {
          ...prev,
          name,
          formationName,
          playType,
          ballHash,
          tags,
          diagram,
          notes,
          assignments,
          storageKey,
          contentSha256,
          storageSyncedAt: null,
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
            [teamId, formatFilter]
          )
        : await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE team_id = $1 ORDER BY name ASC`,
            [teamId]
          );

      const formations = [
        ...listeEingebauteFormationen(formatFilter),
        ...customRes.rows.map(mapCustomFormation),
      ];
      return { status: 200, body: { formations } };
    }

    if (method === 'POST' && path === '/formations') {
      const denied = pruefeSchreibzugriff(ctx);
      if (denied) return denied;

      const name = leseStringFeld(body, 'name', 80);
      const format = body.format;
      const side = body.side;
      const players = validierePlayerTuples(body.players);
      if (!name || !isValidFormat(format) || !VALID_SIDES.has(side as PlaySide) || !players) {
        return { status: 400, body: { fehler: 'Ungültige Formationsdaten.' } };
      }

      const existingSame = await ctx.db.query<FormationRow>(
        `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 AND side = $3 AND name = $4`,
        [teamId, format, side, name]
      );
      const id = existingSame.rows[0]?.id ?? neueId('fm');
      const now = new Date().toISOString();
      const storageKey = buildFormationStoragePath({ id, format, side: side as PlaySide, name });
      const formation: FormationRecord = {
        id,
        teamId,
        format,
        side: side as PlaySide,
        name,
        players,
        isBuiltIn: false,
        storageKey,
        contentSha256: null,
        createdBy: existingSame.rows[0]?.created_by ?? ctx.user.uuid,
        updatedAt: now,
      };
      const contentSha256 = await computeSha256Hex(serializeFormationJson(formation));
      formation.contentSha256 = contentSha256;

      await ctx.db.query(
        `INSERT INTO mod_playbook_formations
          (id, team_id, format, side, name, players_json, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (team_id, format, side, name)
         DO UPDATE SET players_json = EXCLUDED.players_json, storage_key = EXCLUDED.storage_key, content_sha256 = EXCLUDED.content_sha256, updated_at = EXCLUDED.updated_at`,
        [
          id,
          teamId,
          format,
          side,
          name,
          JSON.stringify(players),
          storageKey,
          contentSha256,
          ctx.user.uuid,
          now,
          now,
        ]
      );
      return { status: 201, body: { formation } };
    }

    const formItemMatch = path.match(/^\/formations\/([^/]+)$/);
    if (formItemMatch) {
      const fId = formItemMatch[1];

      if (method === 'PUT') {
        const denied = pruefeSchreibzugriff(ctx);
        if (denied) return denied;

        const existing = await ctx.db.query<FormationRow>(
          `SELECT * FROM mod_playbook_formations WHERE id = $1 AND team_id = $2`,
          [fId, teamId]
        );
        if (existing.rows.length === 0) {
          return { status: 404, body: { fehler: 'Eigene Formation nicht gefunden.' } };
        }
        const prev = mapCustomFormation(existing.rows[0]);
        const name = leseStringFeld(body, 'name', 80) || prev.name;
        const format = body.format !== undefined ? body.format : prev.format;
        const side = body.side !== undefined ? body.side : prev.side;
        const players =
          body.players !== undefined ? validierePlayerTuples(body.players) : prev.players;

        if (!name || !isValidFormat(format) || !VALID_SIDES.has(side as PlaySide) || !players) {
          return { status: 400, body: { fehler: 'Ungültige Formationsdaten.' } };
        }

        const conflict = await ctx.db.query<FormationRow>(
          `SELECT * FROM mod_playbook_formations WHERE team_id = $1 AND format = $2 AND side = $3 AND name = $4`,
          [teamId, format, side, name]
        );
        if (conflict.rows.some((r) => r.id !== fId)) {
          return {
            status: 409,
            body: { fehler: `Eine Team-Formation mit dem Namen „${name}“ existiert bereits.` },
          };
        }

        const now = new Date().toISOString();
        const storageKey = buildFormationStoragePath({ id: fId, format, side: side as PlaySide, name });
        const formation: FormationRecord = {
          id: fId,
          teamId,
          format,
          side: side as PlaySide,
          name,
          players,
          isBuiltIn: false,
          storageKey,
          contentSha256: null,
          createdBy: prev.createdBy,
          updatedAt: now,
        };
        const contentSha256 = await computeSha256Hex(serializeFormationJson(formation));
        formation.contentSha256 = contentSha256;

        await ctx.db.query(
          `UPDATE mod_playbook_formations
             SET name = $1, format = $2, side = $3, players_json = $4, storage_key = $5, content_sha256 = $6, updated_at = $7
           WHERE id = $8 AND team_id = $9`,
          [
            name,
            format,
            side,
            JSON.stringify(players),
            storageKey,
            contentSha256,
            now,
            fId,
            teamId,
          ]
        );
        return { status: 200, body: { formation } };
      }

      if (method === 'DELETE') {
        const denied = pruefeSchreibzugriff(ctx);
        if (denied) return denied;

        const existing = await ctx.db.query<FormationRow>(
          `SELECT * FROM mod_playbook_formations WHERE id = $1 AND team_id = $2`,
          [fId, teamId]
        );
        if (existing.rows.length === 0) {
          return { status: 404, body: { fehler: 'Eigene Formation nicht gefunden.' } };
        }
        await deleteStorageObjectSafe(ctx, existing.rows[0].storage_key);
        await ctx.db.query(
          `DELETE FROM mod_playbook_formations WHERE id = $1 AND team_id = $2`,
          [fId, teamId]
        );
        return { status: 200, body: { geloescht: true } };
      }
    }

    return { status: 404, body: { fehler: `Unbekannter Endpunkt: ${method} ${path}` } };
  },
};

export default backendPlugin;
