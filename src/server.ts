import type {
  PluginBackendAnfrage,
  PluginBackendAntwort,
  PluginBackendKontext,
  PluginManifest,
  PluginPublicKontext,
  PluginSearchResultItem,
  PrincipalRef,
  SidelineBackendPlugin,
} from '@sidelineos/plugin-sdk';
import manifest from '../plugin.json' with { type: 'json' };
import sql001PlaybookInit from '../migrations/001_playbook_init.sql';
import sql002PlaybookV2Metadata from '../migrations/002_playbook_v2_metadata.sql';
import sql003PlaybookMultiscope from '../migrations/003_playbook_multiscope.sql';
import sql004GithubSync from '../migrations/004_github_sync.sql';
import sql005SdkV3SpacesAndBoards from '../migrations/005_sdk_v3_spaces_and_boards.sql';
import { handleGitHubRoutes } from './services/githubRoutes.ts';
import {
  buildPlaybookEntityUri,
  deriveTargetTypeFromUri,
  normalizeTargetUri,
  resolveAttachmentRecord,
  sanitizeAttachmentItemType,
  type AttachmentItemType,
  type AttachmentLiveItemMeta,
  type AttachmentRowInput,
  type PlaybookAttachmentRecord,
} from './domain/attachments.ts';
import { sanitizeBlocks } from './domain/blocks.ts';
import {
  buildInitialDiagram,
  FORMATS,
  getDefaultFieldSpanForFormation,
  getDefaultLosYardLineForFormation,
  getOpposingFormationSide,
  isValidFormat,
} from './domain/formations.ts';
import {
  mirrorAssignments,
  mirrorBlocks,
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
import {
  buildDefaultBlocksForBook,
  buildNonFootballDiagram,
  defaultSurfaceForBook,
  isNonFootballSurface,
  isValidSurfaceId,
  normalizeBookType,
  normalizeSportId,
  resolveSurface,
} from './domain/sportPacks.ts';
import { parseTags } from './domain/tags.ts';
import type {
  BallHash,
  BoardBlock,
  BookType,
  FormationRecord,
  PlayAssignment,
  PlayDiagram,
  PlayFormatKey,
  PlayRecord,
  PlaySide,
  PlayUnit,
  PlaybookRecord,
  PlaybookScopeType,
  PlaybookVisibility,
  PlayerTuple,
  SportId,
  WorkspaceTarget,
} from './domain/types.ts';

interface PlaybookRow {
  id: string;
  team_id: string;
  scope_type?: string | null;
  scope_id?: string | null;
  season: string;
  name: string;
  book_type?: string | null;
  sport?: string | null;
  default_surface?: string | null;
  format: string;
  unit: string;
  description: string;
  visibility?: string | null;
  shared_with_json?: string | null;
  cloned_from_id?: string | null;
  owner_username?: string | null;
  storage_key?: string | null;
  content_sha256?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface FormationRow {
  id: string;
  team_id: string;
  scope_type?: string | null;
  scope_id?: string | null;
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
  scope_type?: string | null;
  scope_id?: string | null;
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
  surface_id?: string | null;
  blocks_json?: string | null;
  document_md?: string | null;
  storage_key?: string | null;
  content_sha256?: string | null;
  storage_synced_at?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface ResolvedScope {
  scopeType: PlaybookScopeType;
  scopeId: string;
  legacyTeamKey: string;
}

const VALID_UNITS = new Set<PlayUnit>(['OFFENSE', 'DEFENSE', 'SPECIAL_TEAMS']);
const VALID_SIDES = new Set<PlaySide>(['offense', 'defense', 'special_teams']);
const VALID_HASHES = new Set<BallHash>(['left', 'middle', 'right']);
const VALID_SCOPES = new Set<PlaybookScopeType>(['user', 'space']);
const VALID_VISIBILITIES = new Set<PlaybookVisibility>([
  'private',
  'public_profile',
  'shared_users',
]);

function defaultSeason(): string {
  return String(new Date().getFullYear());
}

function neueId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toLegacyTeamKey(scopeType: PlaybookScopeType, scopeId: string): string {
  if (scopeType === 'space') return scopeId;
  return `${scopeType}:${scopeId}`;
}

function normalizeScopeType(raw: string | null | undefined): PlaybookScopeType {
  if (raw === 'user') return 'user';
  return 'space';
}

/**
 * Löst den aktiven Workspace-Scope deterministisch aus dem vertrauenswürdigen
 * SDK-v3.0-Backend-Kontext auf (`user` oder `space`).
 */
function resolveScope(req: PluginBackendAnfrage, ctx: PluginBackendKontext): ResolvedScope | null {
  if (ctx.activeScope?.type === 'user') {
    if (!ctx.user?.uuid) return null;
    return {
      scopeType: 'user',
      scopeId: ctx.user.uuid,
      legacyTeamKey: toLegacyTeamKey('user', ctx.user.uuid),
    };
  }
  if (ctx.activeScope?.type === 'space' && ctx.space?.id) {
    return {
      scopeType: 'space',
      scopeId: ctx.space.id,
      legacyTeamKey: toLegacyTeamKey('space', ctx.space.id),
    };
  }

  if (req.scope === 'user' && ctx.user?.uuid) {
    return {
      scopeType: 'user',
      scopeId: ctx.user.uuid,
      legacyTeamKey: toLegacyTeamKey('user', ctx.user.uuid),
    };
  }
  if (ctx.space?.id) {
    return {
      scopeType: 'space',
      scopeId: ctx.space.id,
      legacyTeamKey: toLegacyTeamKey('space', ctx.space.id),
    };
  }
  if (ctx.user?.uuid) {
    return {
      scopeType: 'user',
      scopeId: ctx.user.uuid,
      legacyTeamKey: toLegacyTeamKey('user', ctx.user.uuid),
    };
  }
  return null;
}

function hatSchreibRolle(ctx: PluginBackendKontext, scope: ResolvedScope): boolean {
  if (scope.scopeType === 'user') {
    return Boolean(ctx.user?.uuid && scope.scopeId === ctx.user.uuid);
  }
  return ctx.effectiveRole === 'SPACE_ADMIN' || ctx.effectiveRole === 'STAFF';
}

function pruefeSchreibzugriff(
  ctx: PluginBackendKontext,
  scope: ResolvedScope
): PluginBackendAntwort | null {
  if (scope.scopeType === 'space' && (ctx.space?.status === 'LOCKED' || Boolean(ctx.lockInfo))) {
    return {
      status: 423,
      body: {
        fehler: 'Dieser Space ist vorübergehend gesperrt (Checkout aktiv).',
        code: 'SPACE_LOCKED',
        lockOwnerNode: ctx.lockInfo?.ownerNode ?? ctx.space?.lockOwnerNode ?? null,
        lockExpiresAt: ctx.lockInfo?.expiresAt ?? ctx.space?.lockExpiresAt ?? null,
      },
    };
  }
  if (scope.scopeType === 'space' && ctx.space?.status === 'ARCHIVED') {
    return {
      status: 409,
      body: {
        fehler: 'Dieser Space ist archiviert (Schreibschutz aktiv).',
        code: 'SPACE_ARCHIVED',
      },
    };
  }
  if (scope.scopeType === 'space' && ctx.effectiveRole === 'GUEST') {
    return {
      status: 403,
      body: { fehler: 'Gäste haben in diesem Space nur Lesezugriff.' },
    };
  }
  if (ctx.isReadOnly) {
    return {
      status: 409,
      body: {
        fehler:
          scope.scopeType === 'user'
            ? 'Dieser Bereich ist aktuell schreibgeschützt.'
            : 'Dieser Space ist archiviert (Schreibschutz aktiv).',
        code: 'SPACE_ARCHIVED',
      },
    };
  }
  if (!hatSchreibRolle(ctx, scope)) {
    return {
      status: 403,
      body: { fehler: 'Nur Staff und Space-Admins dürfen Änderungen vornehmen.' },
    };
  }
  return null;
}

function defaultSurfaceForFormat(format: PlayFormatKey): string {
  if (format === '9-man tackle') return 'football-9';
  if (format === '5v5 flag') return 'football-flag';
  return 'football-11';
}

function getWorkspaceTargets(
  ctx: PluginBackendKontext,
  currentScope: ResolvedScope
): WorkspaceTarget[] {
  const targets: WorkspaceTarget[] = [];
  const seen = new Set<string>();

  if (ctx.user?.uuid) {
    const key = `user:${ctx.user.uuid}`;
    seen.add(key);
    targets.push({
      scopeType: 'user',
      scopeId: ctx.user.uuid,
      label: ctx.locale === 'en' ? 'Personal Workspace' : 'Mein Bereich (Persönlich)',
      isCurrent: currentScope.scopeType === 'user' && currentScope.scopeId === ctx.user.uuid,
      canWrite: currentScope.scopeType === 'user' ? !ctx.isReadOnly : true,
    });
  }

  if (ctx.space?.id) {
    const key = `space:${ctx.space.id}`;
    seen.add(key);
    const canWriteSpace =
      !ctx.isReadOnly &&
      ctx.space.status === 'ACTIVE' &&
      (ctx.effectiveRole === 'SPACE_ADMIN' || ctx.effectiveRole === 'STAFF');
    targets.push({
      scopeType: 'space',
      scopeId: ctx.space.id,
      label: ctx.space.name,
      spaceKind: ctx.space.kind,
      depth: ctx.space.depth,
      isCurrent: currentScope.scopeType === 'space' && currentScope.scopeId === ctx.space.id,
      canWrite: canWriteSpace,
    });
  }

  if (Array.isArray(ctx.memberSpaces)) {
    for (const s of ctx.memberSpaces) {
      if (!s?.spaceId) continue;
      const key = `space:${s.spaceId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const canWriteSpace =
        s.status === 'ACTIVE' && (s.effectiveRole === 'SPACE_ADMIN' || s.effectiveRole === 'STAFF');
      targets.push({
        scopeType: 'space',
        scopeId: s.spaceId,
        label: s.name || s.spaceId,
        spaceKind: s.kind,
        depth: s.depth,
        isCurrent: currentScope.scopeType === 'space' && currentScope.scopeId === s.spaceId,
        canWrite: canWriteSpace,
      });
    }
  }

  return targets;
}

function pruefeZielWorkspaceSchreibzugriff(
  ctx: PluginBackendKontext,
  currentScope: ResolvedScope,
  targetScopeType: PlaybookScopeType,
  targetScopeId: string
): PluginBackendAntwort | null {
  if (!VALID_SCOPES.has(targetScopeType) || !targetScopeId) {
    return { status: 400, body: { fehler: 'Ungültiger Ziel-Workspace.' } };
  }

  if (targetScopeType === 'user') {
    if (targetScopeId !== ctx.user?.uuid) {
      return {
        status: 403,
        body: { fehler: 'Du darfst nur in deinen eigenen persönlichen Bereich klonen.' },
      };
    }
    return null;
  }

  if (targetScopeType === 'space') {
    if (ctx.space && ctx.space.id === targetScopeId) {
      if (ctx.space.status === 'LOCKED' || Boolean(ctx.lockInfo)) {
        return {
          status: 423,
          body: {
            fehler: 'Der Ziel-Space ist vorübergehend gesperrt (Checkout aktiv).',
            code: 'SPACE_LOCKED',
            lockOwnerNode: ctx.lockInfo?.ownerNode ?? ctx.space.lockOwnerNode ?? null,
            lockExpiresAt: ctx.lockInfo?.expiresAt ?? ctx.space.lockExpiresAt ?? null,
          },
        };
      }
      if (ctx.isReadOnly || ctx.space.status === 'ARCHIVED') {
        return {
          status: 409,
          body: {
            fehler: 'Der Ziel-Space ist archiviert (Schreibschutz aktiv).',
            code: 'SPACE_ARCHIVED',
          },
        };
      }
      if (ctx.effectiveRole === 'SPACE_ADMIN' || ctx.effectiveRole === 'STAFF') {
        return null;
      }
      return {
        status: 403,
        body: { fehler: 'Keine Schreibberechtigung im Ziel-Space.' },
      };
    }

    const memberSpace = Array.isArray(ctx.memberSpaces)
      ? ctx.memberSpaces.find((s) => s.spaceId === targetScopeId)
      : undefined;
    if (!memberSpace) {
      return {
        status: 403,
        body: { fehler: 'Kein Zugriff auf den angegebenen Ziel-Space.' },
      };
    }
    if (memberSpace.status === 'LOCKED') {
      return {
        status: 423,
        body: {
          fehler: 'Der Ziel-Space ist vorübergehend gesperrt (Checkout aktiv).',
          code: 'SPACE_LOCKED',
        },
      };
    }
    if (memberSpace.status === 'ARCHIVED') {
      return {
        status: 409,
        body: {
          fehler: 'Der Ziel-Space ist archiviert (Schreibschutz aktiv).',
          code: 'SPACE_ARCHIVED',
        },
      };
    }
    if (memberSpace.effectiveRole !== 'SPACE_ADMIN' && memberSpace.effectiveRole !== 'STAFF') {
      return {
        status: 403,
        body: { fehler: 'Keine Schreibberechtigung im Ziel-Space.' },
      };
    }
    return null;
  }

  return pruefeSchreibzugriff(ctx, currentScope);
}

/**
 * Filtert Playbooks anhand sportartagnostischer `ctx.userTags` (SDK v3.0).
 * Im persönlichen User-Workspace sieht der Eigentümer immer alle eigenen Playbooks.
 */
function darfUnitSehen(
  ctx: PluginBackendKontext,
  scope: ResolvedScope,
  unit: PlayUnit
): boolean {
  if (scope.scopeType === 'user') return true;
  if (hatSchreibRolle(ctx, scope)) return true;
  if (!Array.isArray(ctx.userTags) || ctx.userTags.length === 0) return true;

  const normalized = ctx.userTags.map((g) =>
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

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeSharedWith(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,\n;]+/)
      : [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const val = item.trim().replace(/^@+/, '').toLowerCase().slice(0, 64);
    if (!val || seen.has(val)) continue;
    seen.add(val);
    cleaned.push(val);
    if (cleaned.length >= 50) break;
  }
  return cleaned;
}

function mapPlaybook(
  row: PlaybookRow,
  playCount?: number,
  options?: { hideSharedWith?: boolean }
): PlaybookRecord {
  const scopeType: PlaybookScopeType = normalizeScopeType(row.scope_type);
  const scopeId = row.scope_id || row.team_id;
  const visibility: PlaybookVisibility = VALID_VISIBILITIES.has(
    row.visibility as PlaybookVisibility
  )
    ? (row.visibility as PlaybookVisibility)
    : 'private';
  const sharedWith = options?.hideSharedWith
    ? undefined
    : parseJsonSafe<string[]>(row.shared_with_json, []);

  const format = (isValidFormat(row.format) ? row.format : '11-man tackle') as PlayFormatKey;
  const bookType: BookType = normalizeBookType(row.book_type);
  const sport: SportId = normalizeSportId(row.sport);
  const defaultSurface = isValidSurfaceId(row.default_surface)
    ? row.default_surface
    : defaultSurfaceForBook(sport, bookType, format);

  return {
    id: row.id,
    teamId: row.team_id,
    scopeType,
    scopeId,
    season: row.season,
    name: row.name,
    bookType,
    sport,
    defaultSurface,
    format,
    unit: (VALID_UNITS.has(row.unit as PlayUnit) ? row.unit : 'OFFENSE') as PlayUnit,
    description: row.description ?? '',
    visibility,
    ...(sharedWith !== undefined ? { sharedWith } : {}),
    clonedFromId: row.cloned_from_id ?? null,
    ownerUsername: row.owner_username ?? '',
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
  const rawDiagram = parseJsonSafe<PlayDiagram>(row.diagram_json, {
    format: formatFallback,
    primarySide: 'offense',
    ballHash: 'middle',
    players: [],
  });
  const scopeType: PlaybookScopeType = normalizeScopeType(row.scope_type);
  const scopeId = row.scope_id || row.team_id;
  const blocks = sanitizeBlocks(parseJsonSafe<BoardBlock[]>(row.blocks_json, []));
  const surfaceId =
    typeof row.surface_id === 'string' && row.surface_id.trim().length > 0
      ? row.surface_id.trim()
      : rawDiagram.surfaceId || defaultSurfaceForFormat(rawDiagram.format);
  const diagram: PlayDiagram =
    isNonFootballSurface(surfaceId) && !rawDiagram.surfaceId
      ? { ...rawDiagram, surfaceId }
      : rawDiagram;

  return {
    id: row.id,
    playbookId: row.playbook_id,
    teamId: row.team_id,
    scopeType,
    scopeId,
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
    ...(blocks.length > 0 ? { blocks } : {}),
    surfaceId,
    storageKey: row.storage_key ?? null,
    contentSha256: row.content_sha256 ?? null,
    storageSyncedAt: row.storage_synced_at ? String(row.storage_synced_at) : null,
    createdBy: row.created_by,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapCustomFormation(row: FormationRow): FormationRecord {
  const scopeType: PlaybookScopeType = normalizeScopeType(row.scope_type);
  const scopeId = row.scope_id || row.team_id;
  return {
    id: row.id,
    teamId: row.team_id,
    scopeType,
    scopeId,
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



function viewerCanAccessProfilePlaybook(
  pb: PlaybookRecord,
  viewer: PluginPublicKontext['viewer']
): { allowed: boolean; isOwner: boolean } {
  const ownerId = pb.scopeId || pb.createdBy;
  const ownerUsername = (pb.ownerUsername || '').toLowerCase();
  const viewerUuid = viewer?.uuid ?? '';
  const viewerUsername = (viewer?.benutzername ?? '').toLowerCase();
  const isOwner = Boolean(
    viewerUuid && (viewerUuid === ownerId || (ownerUsername && viewerUsername === ownerUsername))
  );

  if (pb.visibility === 'public_profile') {
    return { allowed: true, isOwner };
  }
  if (pb.visibility === 'shared_users') {
    if (isOwner) return { allowed: true, isOwner: true };
    if (!viewerUuid) return { allowed: false, isOwner: false };
    const shared = pb.sharedWith ?? [];
    const allowed =
      shared.includes(viewerUuid.toLowerCase()) ||
      (Boolean(viewerUsername) && shared.includes(viewerUsername));
    return { allowed, isOwner: false };
  }
  return { allowed: false, isOwner };
}

/**
 * Sendet SDK-v3.0-Metriken strikt non-blocking (Fire-and-Forget), sodass kein Request jemals verzögert oder abgebrochen wird.
 */
function emitMetric(ctx: PluginBackendKontext, metricKey: string, amount = 1): void {
  try {
    const res = ctx.metrics?.increment(metricKey, amount);
    if (res && typeof (res as Promise<unknown>).catch === 'function') {
      void (res as Promise<unknown>).catch(() => {});
    }
  } catch {
    // Metriken sind rein beobachtend und dürfen die Hauptlogik nicht beeinträchtigen
  }
}

/**
 * Synchronisiert `shared_users`-Freigaben eines persönlichen Playbooks mit `ctx.grants` (SDK v3.0).
 * Läuft fehlertolerant, falls der Host-Core keine Grants-API bereitstellt.
 */
async function syncPlaybookGrants(
  ctx: PluginBackendKontext,
  playbookId: string,
  visibility: PlaybookVisibility,
  sharedWith: readonly string[]
): Promise<void> {
  const grants = ctx.grants;
  if (!grants) return;
  try {
    const desiredGrantees = new Set<PrincipalRef>(
      visibility === 'shared_users'
        ? sharedWith
            .map((entry) => entry.trim().toLowerCase())
            .filter(Boolean)
            .map((entry): PrincipalRef =>
              entry.startsWith('user:') ? (entry as PrincipalRef) : (`user:${entry}` as PrincipalRef)
            )
        : []
    );

    const existing = await grants.listForResource('playbook', playbookId);
    const existingSet = new Set<PrincipalRef>(existing.map((g) => g.granteePrincipal));

    for (const grantRow of existing) {
      if (!desiredGrantees.has(grantRow.granteePrincipal)) {
        await grants.revoke({
          resourceType: 'playbook',
          resourceId: playbookId,
          grantee: grantRow.granteePrincipal,
        });
      }
    }

    for (const grantee of desiredGrantees) {
      if (!existingSet.has(grantee)) {
        await grants.grant({
          resourceType: 'playbook',
          resourceId: playbookId,
          grantee,
          permission: 'read',
        });
      }
    }
  } catch {
    // Grants-Sync ist Best-Effort, damit Playbook-Speicherung immer konsistent bleibt
  }
}

const backendPlugin: SidelineBackendPlugin = {
  manifest: manifest as PluginManifest,
  migrations: [
    { name: '001_playbook_init.sql', sql: sql001PlaybookInit },
    { name: '002_playbook_v2_metadata.sql', sql: sql002PlaybookV2Metadata },
    { name: '003_playbook_multiscope.sql', sql: sql003PlaybookMultiscope },
    { name: '004_github_sync.sql', sql: sql004GithubSync },
    { name: '005_sdk_v3_spaces_and_boards.sql', sql: sql005SdkV3SpacesAndBoards },
  ],

  async handleRequest(req, ctx) {
    const scope = resolveScope(req, ctx);
    if (!scope) {
      return { status: 400, body: { fehler: 'Workspace-Kontext fehlt für Playbook-Anfrage.' } };
    }

    const { scopeType, scopeId, legacyTeamKey } = scope;
    const method = req.method.toUpperCase();
    const path = normalisierePfad(req.path || '/');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const querySeason =
      typeof req.query?.season === 'string' && req.query.season.trim()
        ? req.query.season.trim()
        : 'ALL';

    // ------------------------------------------------------------------
    // GET /workspaces — Verfügbare Ziel-Workspaces für Klonen & Kontextinfo
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/workspaces') {
      const workspaces = getWorkspaceTargets(ctx, scope);
      return {
        status: 200,
        body: {
          currentScope: { scopeType, scopeId },
          workspaces,
        },
      };
    }

    // ------------------------------------------------------------------
    // GET /seasons — Eigenverwaltete Saisons im aktiven Scope
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/seasons') {
      const res = await ctx.db.query<{ season: string }>(
        `SELECT DISTINCT season FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 ORDER BY season DESC`,
        [scopeType, scopeId]
      );
      const current = defaultSeason();
      const set = new Set<string>([current, ...res.rows.map((r) => r.season).filter(Boolean)]);
      const seasons = [...set].sort((a, b) => b.localeCompare(a));
      return { status: 200, body: { seasons, defaultSeason: seasons[0] ?? current } };
    }

    // ------------------------------------------------------------------
    // GET /playbooks — Liste aller Playbooks im aktiven Scope
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/playbooks') {
      const seasonAlle = querySeason === 'ALL';
      const pbRes = seasonAlle
        ? await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
            [scopeType, scopeId]
          )
        : await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 AND season = $3 ORDER BY updated_at DESC`,
            [scopeType, scopeId, querySeason]
          );

      const playsRes = await ctx.db.query<{ playbook_id: string }>(
        `SELECT playbook_id FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2`,
        [scopeType, scopeId]
      );
      const countMap = new Map<string, number>();
      for (const row of playsRes.rows) {
        countMap.set(row.playbook_id, (countMap.get(row.playbook_id) ?? 0) + 1);
      }

      const playbooks = pbRes.rows
        .map((r) => mapPlaybook(r, countMap.get(r.id) ?? 0))
        .filter((pb) => darfUnitSehen(ctx, scope, pb.unit));

      return { status: 200, body: { playbooks } };
    }

    // ------------------------------------------------------------------
    // POST /playbooks — Neues Playbook im aktiven Scope anlegen
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/playbooks') {
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      const name = leseStringFeld(body, 'name', 100);
      const bookType: BookType = normalizeBookType(body.bookType);
      const sport: SportId = normalizeSportId(body.sport);
      const format: PlayFormatKey = isValidFormat(body.format)
        ? body.format
        : sport !== 'football'
          ? '11-man tackle'
          : (body.format as PlayFormatKey);
      const unit = VALID_UNITS.has(body.unit as PlayUnit) ? (body.unit as PlayUnit) : 'OFFENSE';
      const description = leseStringFeld(body, 'description', 600);
      const season = leseStringFeld(body, 'season', 20) || defaultSeason();
      const visibility: PlaybookVisibility =
        scopeType === 'user' && VALID_VISIBILITIES.has(body.visibility as PlaybookVisibility)
          ? (body.visibility as PlaybookVisibility)
          : 'private';
      const sharedWith =
        scopeType === 'user' && visibility === 'shared_users'
          ? sanitizeSharedWith(body.sharedWith)
          : [];
      const ownerUsername =
        scopeType === 'user' ? (ctx.user.benutzername || '').trim().toLowerCase() : '';

      if (!name) {
        return { status: 400, body: { fehler: 'Playbook-Name ist erforderlich.' } };
      }
      if (!isValidFormat(format)) {
        return { status: 400, body: { fehler: 'Ungültiges Football-Format.' } };
      }

      const defaultSurface = isValidSurfaceId(body.defaultSurface)
        ? body.defaultSurface
        : defaultSurfaceForBook(sport, bookType, format);

      const id = neueId('pb');
      const now = new Date().toISOString();
      const storageKey = buildPlaybookStoragePath({ id, season, name });
      const playbookDraft: PlaybookRecord = {
        id,
        teamId: legacyTeamKey,
        scopeType,
        scopeId,
        season,
        name,
        bookType,
        sport,
        defaultSurface,
        format,
        unit,
        description,
        visibility,
        sharedWith,
        clonedFromId: null,
        ownerUsername,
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
          (id, team_id, scope_type, scope_id, season, name, book_type, sport, default_surface, format, unit, description, visibility, shared_with_json, cloned_from_id, owner_username, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
        [
          id,
          legacyTeamKey,
          scopeType,
          scopeId,
          season,
          name,
          bookType,
          sport,
          defaultSurface,
          format,
          unit,
          description,
          visibility,
          JSON.stringify(sharedWith),
          null,
          ownerUsername,
          storageKey,
          contentSha256,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      await syncPlaybookGrants(ctx, id, visibility, sharedWith);
      emitMetric(ctx, 'playbook.created');

      return { status: 201, body: { playbook: playbookDraft } };
    }

    // ------------------------------------------------------------------
    // POST /playbooks/import — Validierten JSON-Export importieren
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/playbooks/import') {
      const denied = pruefeSchreibzugriff(ctx, scope);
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
      const ownerUsername =
        scopeType === 'user' ? (ctx.user.benutzername || '').trim().toLowerCase() : '';
      const impBookType = normalizeBookType(bundle.playbook.bookType);
      const impSport = normalizeSportId(bundle.playbook.sport);
      const impDefaultSurface = isValidSurfaceId(bundle.playbook.defaultSurface)
        ? bundle.playbook.defaultSurface
        : defaultSurfaceForBook(impSport, impBookType, bundle.playbook.format);
      const pbRecord: PlaybookRecord = {
        id: pbId,
        teamId: legacyTeamKey,
        scopeType,
        scopeId,
        season,
        name: bundle.playbook.name,
        bookType: impBookType,
        sport: impSport,
        defaultSurface: impDefaultSurface,
        format: bundle.playbook.format,
        unit: bundle.playbook.unit,
        description: bundle.playbook.description,
        visibility: 'private',
        sharedWith: [],
        clonedFromId: null,
        ownerUsername,
        storageKey: pbStorageKey,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      const pbSha = await computeSha256Hex(serializePlaybookMetaJson(pbRecord));

      await ctx.db.query(
        `INSERT INTO mod_playbook_playbooks
          (id, team_id, scope_type, scope_id, season, name, book_type, sport, default_surface, format, unit, description, visibility, shared_with_json, cloned_from_id, owner_username, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
        [
          pbId,
          legacyTeamKey,
          scopeType,
          scopeId,
          season,
          bundle.playbook.name,
          impBookType,
          impSport,
          impDefaultSurface,
          bundle.playbook.format,
          bundle.playbook.unit,
          bundle.playbook.description,
          'private',
          '[]',
          null,
          ownerUsername,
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
            teamId: legacyTeamKey,
            scopeType,
            scopeId,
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
            (id, team_id, scope_type, scope_id, format, side, name, players_json, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (team_id, format, side, name)
           DO UPDATE SET players_json = EXCLUDED.players_json, storage_key = EXCLUDED.storage_key, content_sha256 = EXCLUDED.content_sha256, updated_at = EXCLUDED.updated_at`,
          [
            fId,
            legacyTeamKey,
            scopeType,
            scopeId,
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
        const playBlocks = sanitizeBlocks(play.blocks);
        const surfaceId = play.surfaceId || defaultSurfaceForFormat(play.diagram.format);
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
          blocks: playBlocks,
          surfaceId: play.surfaceId,
        });
        const sha = await computeSha256Hex(md);

        await ctx.db.query(
          `INSERT INTO mod_playbook_plays
            (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
          [
            playId,
            pbId,
            legacyTeamKey,
            scopeType,
            scopeId,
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
            surfaceId,
            JSON.stringify(playBlocks),
            md,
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
    // Match /playbooks/:id/clone — Playbook inkl. Plays & Custom-Formationen in Ziel-Workspace klonen
    // ------------------------------------------------------------------
    const clonePbMatch = path.match(/^\/playbooks\/([^/]+)\/clone$/);
    if (method === 'POST' && clonePbMatch) {
      const pbId = clonePbMatch[1];
      const targetScopeType = body.targetScopeType as PlaybookScopeType;
      const targetScopeId = leseStringFeld(body, 'targetScopeId', 120);

      const targetDenied = pruefeZielWorkspaceSchreibzugriff(
        ctx,
        scope,
        targetScopeType,
        targetScopeId
      );
      if (targetDenied) return targetDenied;

      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [pbId, scopeType, scopeId]
      );
      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const srcPb = mapPlaybook(pbRes.rows[0]);
      if (!darfUnitSehen(ctx, scope, srcPb.unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }

      const playsRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = $2 AND scope_id = $3 ORDER BY updated_at DESC`,
        [pbId, scopeType, scopeId]
      );
      const srcPlays = playsRes.rows.map(mapPlay);

      const customFormsRes = await ctx.db.query<FormationRow>(
        `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 ORDER BY name ASC`,
        [scopeType, scopeId, srcPb.format]
      );
      const referencedFormNames = new Set<string>();
      for (const p of srcPlays) {
        if (p.formationName) referencedFormNames.add(p.formationName);
        if (p.diagram.opposingFormation) referencedFormNames.add(p.diagram.opposingFormation);
      }
      const formsToClone = customFormsRes.rows
        .map(mapCustomFormation)
        .filter((f) => referencedFormNames.has(f.name));

      const targetLegacyKey = toLegacyTeamKey(targetScopeType, targetScopeId);
      const newName =
        leseStringFeld(body, 'name', 100) ||
        (targetScopeType === scopeType && targetScopeId === scopeId
          ? `${srcPb.name} (Kopie)`
          : srcPb.name);
      const newSeason = leseStringFeld(body, 'season', 20) || srcPb.season || defaultSeason();
      const newPbId = neueId('pb');
      const now = new Date().toISOString();
      const targetOwnerUsername =
        targetScopeType === 'user' ? (ctx.user.benutzername || '').trim().toLowerCase() : '';
      const newPbStorageKey = buildPlaybookStoragePath({
        id: newPbId,
        season: newSeason,
        name: newName,
      });

      const clonedPlaybook: PlaybookRecord = {
        id: newPbId,
        teamId: targetLegacyKey,
        scopeType: targetScopeType,
        scopeId: targetScopeId,
        season: newSeason,
        name: newName,
        bookType: srcPb.bookType ?? 'playbook',
        sport: srcPb.sport ?? 'football',
        defaultSurface:
          srcPb.defaultSurface ??
          defaultSurfaceForBook(srcPb.sport ?? 'football', srcPb.bookType ?? 'playbook', srcPb.format),
        format: srcPb.format,
        unit: srcPb.unit,
        description: srcPb.description,
        visibility: 'private',
        sharedWith: [],
        clonedFromId: srcPb.id,
        ownerUsername: targetOwnerUsername,
        playCount: srcPlays.length,
        storageKey: newPbStorageKey,
        contentSha256: null,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      const pbSha = await computeSha256Hex(serializePlaybookMetaJson(clonedPlaybook));
      clonedPlaybook.contentSha256 = pbSha;

      await ctx.db.query(
        `INSERT INTO mod_playbook_playbooks
          (id, team_id, scope_type, scope_id, season, name, book_type, sport, default_surface, format, unit, description, visibility, shared_with_json, cloned_from_id, owner_username, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
        [
          newPbId,
          targetLegacyKey,
          targetScopeType,
          targetScopeId,
          newSeason,
          newName,
          clonedPlaybook.bookType ?? 'playbook',
          clonedPlaybook.sport ?? 'football',
          clonedPlaybook.defaultSurface ?? defaultSurfaceForFormat(srcPb.format),
          srcPb.format,
          srcPb.unit,
          srcPb.description,
          'private',
          '[]',
          srcPb.id,
          targetOwnerUsername,
          newPbStorageKey,
          pbSha,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      let clonedFormations = 0;
      for (const form of formsToClone) {
        const fId = neueId('fm');
        const fKey = buildFormationStoragePath({
          id: fId,
          format: form.format,
          side: form.side,
          name: form.name,
        });
        const fSha = await computeSha256Hex(
          serializeFormationJson({
            ...form,
            id: fId,
            teamId: targetLegacyKey,
            scopeType: targetScopeType,
            scopeId: targetScopeId,
            updatedAt: now,
          })
        );
        await ctx.db.query(
          `INSERT INTO mod_playbook_formations
            (id, team_id, scope_type, scope_id, format, side, name, players_json, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (team_id, format, side, name)
           DO UPDATE SET players_json = EXCLUDED.players_json, storage_key = EXCLUDED.storage_key, content_sha256 = EXCLUDED.content_sha256, updated_at = EXCLUDED.updated_at`,
          [
            fId,
            targetLegacyKey,
            targetScopeType,
            targetScopeId,
            form.format,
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
        clonedFormations += 1;
      }

      for (const p of srcPlays) {
        const newPlayId = neueId('pl');
        const storageKey = buildPlayStoragePath(clonedPlaybook, { id: newPlayId, name: p.name });
        const playBlocks = sanitizeBlocks(p.blocks);
        const surfaceId = p.surfaceId || defaultSurfaceForFormat(p.diagram.format);
        const md = serializePlayMarkdown({
          id: newPlayId,
          name: p.name,
          season: newSeason,
          side: p.side,
          formationName: p.formationName,
          playType: p.playType ?? '',
          ballHash: p.ballHash,
          tags: p.tags,
          diagram: p.diagram,
          notes: p.notes,
          assignments: p.assignments,
          blocks: playBlocks,
          surfaceId: p.surfaceId && p.surfaceId !== defaultSurfaceForFormat(p.diagram.format) ? p.surfaceId : undefined,
        });
        const sha = await computeSha256Hex(md);

        await ctx.db.query(
          `INSERT INTO mod_playbook_plays
            (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
          [
            newPlayId,
            newPbId,
            targetLegacyKey,
            targetScopeType,
            targetScopeId,
            newSeason,
            p.name,
            p.side,
            p.formationName,
            p.playType ?? '',
            p.ballHash,
            JSON.stringify(p.tags),
            JSON.stringify(p.diagram),
            p.notes,
            JSON.stringify(p.assignments),
            surfaceId,
            JSON.stringify(playBlocks),
            md,
            storageKey,
            sha,
            ctx.user.uuid,
            now,
            now,
          ]
        );
      }

      return {
        status: 201,
        body: {
          playbook: clonedPlaybook,
          clonedPlays: srcPlays.length,
          clonedFormations,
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
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [pbId, scopeType, scopeId]
      );
      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const playbook = mapPlaybook(pbRes.rows[0]);
      if (!darfUnitSehen(ctx, scope, playbook.unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }
      const playsRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = $2 AND scope_id = $3 ORDER BY name ASC`,
        [pbId, scopeType, scopeId]
      );
      const formRes = await ctx.db.query<FormationRow>(
        `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3`,
        [scopeType, scopeId, playbook.format]
      );
      const bundle = createPlaybookBundle({
        playbook,
        plays: playsRes.rows.map(mapPlay),
        customFormations: formRes.rows.map(mapCustomFormation),
      });
      return { status: 200, body: { bundle } };
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id/plays/import-file — Einzelne .play.md (v1/v2) direkt in DB importieren
    // ------------------------------------------------------------------
    const importPlayFileMatch = path.match(/^\/playbooks\/([^/]+)\/plays\/import-file$/);
    if (method === 'POST' && importPlayFileMatch) {
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      const pbId = importPlayFileMatch[1];
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [pbId, scopeType, scopeId]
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
      const surfaceId = parsedPlay.surfaceId || defaultSurfaceForFormat(parsedPlay.diagram.format);
      const blocks = sanitizeBlocks(parsedPlay.blocks);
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
        blocks,
        surfaceId: parsedPlay.surfaceId,
      });
      const contentSha256 = await computeSha256Hex(canonicalMd);

      await ctx.db.query(
        `INSERT INTO mod_playbook_plays
          (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
        [
          playId,
          pbId,
          legacyTeamKey,
          scopeType,
          scopeId,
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
          surfaceId,
          JSON.stringify(blocks),
          canonicalMd,
          storageKey,
          contentSha256,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      await ctx.db.query(
        `UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND scope_type = $3 AND scope_id = $4`,
        [now, pbId, scopeType, scopeId]
      );

      const play: PlayRecord = {
        id: playId,
        playbookId: pbId,
        teamId: legacyTeamKey,
        scopeType,
        scopeId,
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
        ...(blocks.length > 0 ? { blocks } : {}),
        surfaceId,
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
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [pbId, scopeType, scopeId]
      );
      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const playbook = mapPlaybook(pbRes.rows[0]);
      if (!darfUnitSehen(ctx, scope, playbook.unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }

      if (method === 'GET') {
        const playsRes = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = $2 AND scope_id = $3 ORDER BY updated_at DESC`,
          [pbId, scopeType, scopeId]
        );
        return { status: 200, body: { playbook, plays: playsRes.rows.map(mapPlay) } };
      }

      if (method === 'POST') {
        const denied = pruefeSchreibzugriff(ctx, scope);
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
        const requestedSurface = leseStringFeld(body, 'surfaceId', 48);
        const targetSurface = resolveSurface(
          requestedSurface || playbook.defaultSurface,
          playbook.format
        );
        const nonFootball = targetSurface.renderer !== 'football';

        let formationName =
          leseStringFeld(body, 'formationName', 80) ||
          (nonFootball ? '' : Object.keys(formatDef[side])[0]);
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

        if (!diagram && nonFootball) {
          const nonFbInit = buildNonFootballDiagram({
            surfaceId: targetSurface.id,
            formationName: formationName || undefined,
            formatFallback: playbook.format,
          });
          diagram = nonFbInit.diagram;
          assignments = nonFbInit.assignments;
          formationName = nonFbInit.formationName;
        } else if (!diagram) {
          const customRes = await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 AND side = $4 AND name = $5`,
            [scopeType, scopeId, playbook.format, side, formationName]
          );
          const primaryPlayers: PlayerTuple[] =
            customRes.rows.length > 0
              ? parseJsonSafe<PlayerTuple[]>(customRes.rows[0].players_json, [])
              : formatDef[side][formationName] ?? Object.values(formatDef[side])[0];

          const oppSide = getOpposingFormationSide(side);
          let opposingPlayers: PlayerTuple[] | undefined;
          if (opposingFormation) {
            const customOpp = await ctx.db.query<FormationRow>(
              `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 AND side = $4 AND name = $5`,
              [scopeType, scopeId, playbook.format, oppSide, opposingFormation]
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
            fieldSpanYards: getDefaultFieldSpanForFormation(side, formationName, playbook.format),
            losYardLine: getDefaultLosYardLineForFormation(playbook.format, side, formationName),
          });
          diagram = init.diagram;
          assignments = init.assignments;
        }

        const playId = neueId('pl');
        const now = new Date().toISOString();
        const storageKey = buildPlayStoragePath(playbook, { id: playId, name });
        const explicitBlocks = sanitizeBlocks(body.blocks);
        const blocks =
          explicitBlocks.length > 0
            ? explicitBlocks
            : nonFootball || playbook.bookType === 'drillbook' || playbook.bookType === 'tactics'
              ? buildDefaultBlocksForBook(playbook.bookType, playbook.sport, 'de')
              : [];
        const surfaceId = requestedSurface || diagram.surfaceId || targetSurface.id;
        if (isNonFootballSurface(surfaceId) && diagram.surfaceId !== surfaceId) {
          diagram = { ...diagram, surfaceId };
        }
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
          blocks,
          surfaceId:
            surfaceId !== defaultSurfaceForFormat(diagram.format) ? surfaceId : undefined,
        });
        const contentSha256 = await computeSha256Hex(canonicalMd);

        await ctx.db.query(
          `INSERT INTO mod_playbook_plays
            (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
          [
            playId,
            pbId,
            legacyTeamKey,
            scopeType,
            scopeId,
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
            surfaceId,
            JSON.stringify(blocks),
            canonicalMd,
            storageKey,
            contentSha256,
            ctx.user.uuid,
            now,
            now,
          ]
        );

        await ctx.db.query(
          `UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND scope_type = $3 AND scope_id = $4`,
          [now, pbId, scopeType, scopeId]
        );

        const play: PlayRecord = {
          id: playId,
          playbookId: pbId,
          teamId: legacyTeamKey,
          scopeType,
          scopeId,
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
          ...(blocks.length > 0 ? { blocks } : {}),
          surfaceId,
          storageKey,
          contentSha256,
          storageSyncedAt: null,
          createdBy: ctx.user.uuid,
          createdAt: now,
          updatedAt: now,
        };
        emitMetric(ctx, 'play.created');
        return { status: 201, body: { play } };
      }
    }

    // ------------------------------------------------------------------
    // Match /playbooks/:id (PATCH / DELETE)
    // ------------------------------------------------------------------
    const pbMatch = path.match(/^\/playbooks\/([^/]+)$/);
    if (pbMatch) {
      const pbId = pbMatch[1];
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      if (method === 'DELETE') {
        const pbExisting = await ctx.db.query<PlaybookRow>(
          `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [pbId, scopeType, scopeId]
        );
        if (pbExisting.rows.length === 0) {
          return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
        }
        // Kind-Plays vor dem Löschen erfassen, damit deren Entity-Attachments als „Gelöscht“ (Tombstone) markiert werden
        const childPlaysRes = await ctx.db.query<{ id: string }>(
          `SELECT id FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = $2 AND scope_id = $3`,
          [pbId, scopeType, scopeId]
        );
        const now = new Date().toISOString();

        await ctx.db.query(
          `DELETE FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [pbId, scopeType, scopeId]
        );

        // Verknüpfungen bleiben mit Snapshot-Titel sichtbar und werden mit item_deleted_at markiert (kein toter Link)
        await ctx.db.query(
          `UPDATE mod_playbook_attachments SET item_deleted_at = $1 WHERE scope_type = $2 AND scope_id = $3 AND item_type = $4 AND item_id = $5 AND item_deleted_at IS NULL`,
          [now, scopeType, scopeId, 'playbook', pbId]
        );
        for (const childRow of childPlaysRes.rows) {
          await ctx.db.query(
            `UPDATE mod_playbook_attachments SET item_deleted_at = $1 WHERE scope_type = $2 AND scope_id = $3 AND item_type = $4 AND item_id = $5 AND item_deleted_at IS NULL`,
            [now, scopeType, scopeId, 'play', childRow.id]
          );
        }

        await syncPlaybookGrants(ctx, pbId, 'private', []);
        return { status: 200, body: { geloescht: true } };
      }

      if (method === 'PATCH') {
        const existingRes = await ctx.db.query<PlaybookRow>(
          `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [pbId, scopeType, scopeId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
        }
        const prev = mapPlaybook(existingRes.rows[0]);
        const name =
          body.name !== undefined ? leseStringFeld(body, 'name', 100) : prev.name;
        const description =
          body.description !== undefined
            ? leseStringFeld(body, 'description', 600)
            : prev.description;
        if (!name) {
          return { status: 400, body: { fehler: 'Playbook-Name darf nicht leer sein.' } };
        }

        let visibility: PlaybookVisibility = prev.visibility ?? 'private';
        if (body.visibility !== undefined) {
          if (!VALID_VISIBILITIES.has(body.visibility as PlaybookVisibility)) {
            return { status: 400, body: { fehler: 'Ungültige Sichtbarkeit.' } };
          }
          if (scopeType !== 'user' && body.visibility !== 'private') {
            return {
              status: 400,
              body: {
                fehler:
                  'Profil-Freigaben sind nur für Playbooks im persönlichen Benutzer-Workspace verfügbar.',
              },
            };
          }
          visibility = body.visibility as PlaybookVisibility;
        }

        const sharedWith =
          visibility === 'shared_users'
            ? body.sharedWith !== undefined
              ? sanitizeSharedWith(body.sharedWith)
              : prev.sharedWith ?? []
            : [];

        const ownerUsername =
          scopeType === 'user'
            ? (ctx.user.benutzername || prev.ownerUsername || '').trim().toLowerCase()
            : prev.ownerUsername ?? '';

        const now = new Date().toISOString();
        const storageKey =
          prev.storageKey || buildPlaybookStoragePath({ id: pbId, season: prev.season, name });
        const updatedPlaybook: PlaybookRecord = {
          ...prev,
          name,
          description,
          visibility,
          sharedWith,
          ownerUsername,
          storageKey,
          updatedAt: now,
        };
        const contentSha256 = await computeSha256Hex(serializePlaybookMetaJson(updatedPlaybook));
        updatedPlaybook.contentSha256 = contentSha256;

        await ctx.db.query(
          `UPDATE mod_playbook_playbooks
              SET name = $1, description = $2, visibility = $3, shared_with_json = $4, owner_username = $5,
                  storage_key = $6, content_sha256 = $7, updated_at = $8
            WHERE id = $9 AND scope_type = $10 AND scope_id = $11`,
          [
            name,
            description,
            visibility,
            JSON.stringify(sharedWith),
            ownerUsername,
            storageKey,
            contentSha256,
            now,
            pbId,
            scopeType,
            scopeId,
          ]
        );
        if (name !== prev.name) {
          await ctx.db.query(
            `UPDATE mod_playbook_attachments SET item_title_snapshot = $1 WHERE scope_type = $2 AND scope_id = $3 AND item_type = $4 AND item_id = $5 AND item_deleted_at IS NULL`,
            [name, scopeType, scopeId, 'playbook', pbId]
          );
        }
        await syncPlaybookGrants(ctx, pbId, visibility, sharedWith);
        return { status: 200, body: { ok: true, playbook: updatedPlaybook } };
      }
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/clone — Einzelnes Play in Ziel-Playbook (gleicher/anderer Workspace) klonen
    // ------------------------------------------------------------------
    const clonePlayMatch = path.match(/^\/plays\/([^/]+)\/clone$/);
    if (method === 'POST' && clonePlayMatch) {
      const playId = clonePlayMatch[1];
      const targetPlaybookId = leseStringFeld(body, 'targetPlaybookId', 120);
      if (!targetPlaybookId) {
        return { status: 400, body: { fehler: 'Ziel-Playbook ist erforderlich.' } };
      }
      const targetScopeType: PlaybookScopeType = VALID_SCOPES.has(
        body.targetScopeType as PlaybookScopeType
      )
        ? (body.targetScopeType as PlaybookScopeType)
        : scopeType;
      const targetScopeId = leseStringFeld(body, 'targetScopeId', 120) || scopeId;

      const targetDenied = pruefeZielWorkspaceSchreibzugriff(
        ctx,
        scope,
        targetScopeType,
        targetScopeId
      );
      if (targetDenied) return targetDenied;

      const srcRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [playId, scopeType, scopeId]
      );
      if (srcRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const srcPlay = mapPlay(srcRes.rows[0]);
      const srcPbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [srcPlay.playbookId, scopeType, scopeId]
      );
      if (srcPbRes.rows.length > 0 && !darfUnitSehen(ctx, scope, mapPlaybook(srcPbRes.rows[0]).unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }

      const targetPbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [targetPlaybookId, targetScopeType, targetScopeId]
      );
      if (targetPbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Ziel-Playbook nicht gefunden.' } };
      }
      const targetPb = mapPlaybook(targetPbRes.rows[0]);
      if (targetPb.format !== srcPlay.diagram.format) {
        return {
          status: 400,
          body: {
            fehler: `Format-Konflikt: Play (${srcPlay.diagram.format}) passt nicht zum Ziel-Playbook (${targetPb.format}).`,
          },
        };
      }

      const targetLegacyKey = toLegacyTeamKey(targetScopeType, targetScopeId);
      const newPlayId = neueId('pl');
      const newName = leseStringFeld(body, 'name', 100) || srcPlay.name;
      const now = new Date().toISOString();
      const storageKey = buildPlayStoragePath(targetPb, { id: newPlayId, name: newName });
      const blocks = sanitizeBlocks(srcPlay.blocks);
      const surfaceId = srcPlay.surfaceId || defaultSurfaceForFormat(srcPlay.diagram.format);
      const md = serializePlayMarkdown({
        id: newPlayId,
        name: newName,
        season: targetPb.season,
        side: srcPlay.side,
        formationName: srcPlay.formationName,
        playType: srcPlay.playType ?? '',
        ballHash: srcPlay.ballHash,
        tags: srcPlay.tags,
        diagram: srcPlay.diagram,
        notes: srcPlay.notes,
        assignments: srcPlay.assignments,
        blocks,
        surfaceId:
          srcPlay.surfaceId && srcPlay.surfaceId !== defaultSurfaceForFormat(srcPlay.diagram.format)
            ? srcPlay.surfaceId
            : undefined,
      });
      const contentSha256 = await computeSha256Hex(md);

      await ctx.db.query(
        `INSERT INTO mod_playbook_plays
          (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
        [
          newPlayId,
          targetPb.id,
          targetLegacyKey,
          targetScopeType,
          targetScopeId,
          targetPb.season,
          newName,
          srcPlay.side,
          srcPlay.formationName,
          srcPlay.playType ?? '',
          srcPlay.ballHash,
          JSON.stringify(srcPlay.tags),
          JSON.stringify(srcPlay.diagram),
          srcPlay.notes,
          JSON.stringify(srcPlay.assignments),
          surfaceId,
          JSON.stringify(blocks),
          md,
          storageKey,
          contentSha256,
          ctx.user.uuid,
          now,
          now,
        ]
      );

      await ctx.db.query(
        `UPDATE mod_playbook_playbooks SET updated_at = $1 WHERE id = $2 AND scope_type = $3 AND scope_id = $4`,
        [now, targetPb.id, targetScopeType, targetScopeId]
      );

      const clonedPlay: PlayRecord = {
        ...srcPlay,
        id: newPlayId,
        playbookId: targetPb.id,
        teamId: targetLegacyKey,
        scopeType: targetScopeType,
        scopeId: targetScopeId,
        season: targetPb.season,
        name: newName,
        ...(blocks.length > 0 ? { blocks } : {}),
        surfaceId,
        storageKey,
        contentSha256,
        storageSyncedAt: null,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      return { status: 201, body: { play: clonedPlay } };
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/file — Kanonische .play.md-Datei direkt aus der DB (DB-First)
    // ------------------------------------------------------------------
    const playFileMatch = path.match(/^\/plays\/([^/]+)\/file$/);
    if (method === 'GET' && playFileMatch) {
      const playId = playFileMatch[1];
      const existing = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [playId, scopeType, scopeId]
      );
      if (existing.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const row = existing.rows[0];
      const play = mapPlay(row);
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [play.playbookId, scopeType, scopeId]
      );
      if (pbRes.rows.length > 0 && !darfUnitSehen(ctx, scope, mapPlaybook(pbRes.rows[0]).unit)) {
        return { status: 403, body: { fehler: 'Kein Zugriff auf diese Unit.' } };
      }
      const playbook = pbRes.rows[0]
        ? mapPlaybook(pbRes.rows[0])
        : { id: play.playbookId, season: play.season, name: 'playbook' };

      const storageKey = play.storageKey || buildPlayStoragePath(playbook, play);
      const filename = storageKey.split('/').pop() || `${play.id}.play.md`;
      const markdown =
        typeof row.document_md === 'string' && row.document_md.trim().length > 0
          ? row.document_md
          : serializePlayMarkdown({
              ...play,
              surfaceId:
                play.surfaceId && play.surfaceId !== defaultSurfaceForFormat(play.diagram.format)
                  ? play.surfaceId
                  : undefined,
            });
      const contentSha256 = row.content_sha256 || (await computeSha256Hex(markdown));

      return {
        status: 200,
        body: {
          filename,
          storageKey,
          contentSha256,
          markdown,
        },
      };
    }

    // ------------------------------------------------------------------
    // Match /plays/:id/mirror — Gespiegelte Kopie eines Plays anlegen
    // ------------------------------------------------------------------
    const mirrorMatch = path.match(/^\/plays\/([^/]+)\/mirror$/);
    if (method === 'POST' && mirrorMatch) {
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      const playId = mirrorMatch[1];
      const existing = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [playId, scopeType, scopeId]
      );
      if (existing.rows.length === 0) {
        return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
      }
      const src = mapPlay(existing.rows[0]);
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
        [src.playbookId, scopeType, scopeId]
      );
      const playbook = pbRes.rows[0]
        ? mapPlaybook(pbRes.rows[0])
        : { id: src.playbookId, season: src.season, name: 'playbook' };

      const newDiagram = mirrorDiagram(src.diagram);
      const newName = leseStringFeld(body, 'name', 100) || mirroredName(src.name);
      const newFormation = swapSides(src.formationName);
      const newNotes = swapSides(src.notes);
      const newAssignments = mirrorAssignments(src.assignments);
      const newBlocks = mirrorBlocks(src.blocks ?? []);
      const surfaceId = src.surfaceId || defaultSurfaceForFormat(newDiagram.format);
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
        blocks: newBlocks,
        surfaceId:
          src.surfaceId && src.surfaceId !== defaultSurfaceForFormat(newDiagram.format)
            ? src.surfaceId
            : undefined,
      });
      const contentSha256 = await computeSha256Hex(md);

      await ctx.db.query(
        `INSERT INTO mod_playbook_plays
          (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
        [
          newId,
          src.playbookId,
          legacyTeamKey,
          scopeType,
          scopeId,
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
          surfaceId,
          JSON.stringify(newBlocks),
          md,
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
        ...(newBlocks.length > 0 ? { blocks: newBlocks } : {}),
        surfaceId,
        storageKey,
        contentSha256,
        storageSyncedAt: null,
        createdBy: ctx.user.uuid,
        createdAt: now,
        updatedAt: now,
      };
      emitMetric(ctx, 'play.mirrored');
      return { status: 201, body: { play } };
    }

    // ------------------------------------------------------------------
    // Match /plays/:id (PUT / DELETE) — DB-First 1-Request-Speicherung
    // ------------------------------------------------------------------
    const playMatch = path.match(/^\/plays\/([^/]+)$/);
    if (playMatch) {
      const playId = playMatch[1];
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      if (method === 'DELETE') {
        const existingRes = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [playId, scopeType, scopeId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
        }
        const now = new Date().toISOString();
        await ctx.db.query(
          `DELETE FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [playId, scopeType, scopeId]
        );
        // Verknüpfungen dieses Boards als „Gelöscht“ markieren (Snapshot-Titel bleibt erhalten)
        await ctx.db.query(
          `UPDATE mod_playbook_attachments SET item_deleted_at = $1 WHERE scope_type = $2 AND scope_id = $3 AND item_type = $4 AND item_id = $5 AND item_deleted_at IS NULL`,
          [now, scopeType, scopeId, 'play', playId]
        );
        return { status: 200, body: { geloescht: true } };
      }

      if (method === 'PUT') {
        const existingRes = await ctx.db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [playId, scopeType, scopeId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Play nicht gefunden.' } };
        }
        const prev = mapPlay(existingRes.rows[0]);
        const pbRes = await ctx.db.query<PlaybookRow>(
          `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [prev.playbookId, scopeType, scopeId]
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

        const blocks: BoardBlock[] =
          body.blocks !== undefined ? sanitizeBlocks(body.blocks) : prev.blocks ?? [];
        const requestedSurface =
          typeof body.surfaceId === 'string' && body.surfaceId.trim().length > 0
            ? body.surfaceId.trim().slice(0, 48)
            : undefined;
        const surfaceId =
          requestedSurface ?? diagram.surfaceId ?? prev.surfaceId ?? defaultSurfaceForFormat(diagram.format);
        const syncedDiagram: PlayDiagram = isNonFootballSurface(surfaceId)
          ? { ...diagram, surfaceId }
          : (() => {
              const { surfaceId: _removed, ...rest } = diagram;
              return surfaceId !== defaultSurfaceForFormat(diagram.format)
                ? { ...rest, surfaceId }
                : rest;
            })();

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
          diagram: syncedDiagram,
          notes,
          assignments,
          blocks,
          surfaceId:
            surfaceId !== defaultSurfaceForFormat(syncedDiagram.format) ? surfaceId : undefined,
        });
        const contentSha256 = await computeSha256Hex(md);

        await ctx.db.query(
          `UPDATE mod_playbook_plays
             SET name = $1, formation_name = $2, play_type = $3, ball_hash = $4, tags_json = $5,
                 diagram_json = $6, notes = $7, assignments_json = $8,
                 surface_id = $9, blocks_json = $10, document_md = $11,
                 storage_key = $12, content_sha256 = $13, updated_at = $14
           WHERE id = $15 AND scope_type = $16 AND scope_id = $17`,
          [
            name,
            formationName,
            playType,
            ballHash,
            JSON.stringify(tags),
            JSON.stringify(syncedDiagram),
            notes,
            JSON.stringify(assignments),
            surfaceId,
            JSON.stringify(blocks),
            md,
            storageKey,
            contentSha256,
            now,
            playId,
            scopeType,
            scopeId,
          ]
        );

        if (name !== prev.name) {
          await ctx.db.query(
            `UPDATE mod_playbook_attachments SET item_title_snapshot = $1 WHERE scope_type = $2 AND scope_id = $3 AND item_type = $4 AND item_id = $5 AND item_deleted_at IS NULL`,
            [name, scopeType, scopeId, 'play', playId]
          );
        }
        emitMetric(ctx, 'play.saved');

        const updated: PlayRecord = {
          ...prev,
          name,
          formationName,
          playType,
          ballHash,
          tags,
          diagram: syncedDiagram,
          notes,
          assignments,
          ...(blocks.length > 0 ? { blocks } : { blocks: undefined }),
          surfaceId,
          storageKey,
          contentSha256,
          updatedAt: now,
        };
        return { status: 200, body: { play: updated } };
      }
    }

    // ------------------------------------------------------------------
    // GET & POST /formations — Built-in + benutzerdefinierte Formationen im Scope
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/formations') {
      const formatFilter = isValidFormat(req.query?.format) ? req.query.format : undefined;
      const customRes = formatFilter
        ? await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 ORDER BY name ASC`,
            [scopeType, scopeId, formatFilter]
          )
        : await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 ORDER BY name ASC`,
            [scopeType, scopeId]
          );

      const formations = [
        ...listeEingebauteFormationen(formatFilter),
        ...customRes.rows.map(mapCustomFormation),
      ];
      return { status: 200, body: { formations } };
    }

    if (method === 'POST' && path === '/formations') {
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      const name = leseStringFeld(body, 'name', 80);
      const format = body.format;
      const side = body.side;
      const players = validierePlayerTuples(body.players);
      if (!name || !isValidFormat(format) || !VALID_SIDES.has(side as PlaySide) || !players) {
        return { status: 400, body: { fehler: 'Ungültige Formationsdaten.' } };
      }

      const existingSame = await ctx.db.query<FormationRow>(
        `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 AND side = $4 AND name = $5`,
        [scopeType, scopeId, format, side, name]
      );
      const id = existingSame.rows[0]?.id ?? neueId('fm');
      const now = new Date().toISOString();
      const storageKey = buildFormationStoragePath({ id, format, side: side as PlaySide, name });
      const formation: FormationRecord = {
        id,
        teamId: legacyTeamKey,
        scopeType,
        scopeId,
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
          (id, team_id, scope_type, scope_id, format, side, name, players_json, storage_key, content_sha256, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (team_id, format, side, name)
         DO UPDATE SET players_json = EXCLUDED.players_json, storage_key = EXCLUDED.storage_key, content_sha256 = EXCLUDED.content_sha256, updated_at = EXCLUDED.updated_at`,
        [
          id,
          legacyTeamKey,
          scopeType,
          scopeId,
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
        const denied = pruefeSchreibzugriff(ctx, scope);
        if (denied) return denied;

        const existing = await ctx.db.query<FormationRow>(
          `SELECT * FROM mod_playbook_formations WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [fId, scopeType, scopeId]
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
          `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 AND format = $3 AND side = $4 AND name = $5`,
          [scopeType, scopeId, format, side, name]
        );
        if (conflict.rows.some((r) => r.id !== fId)) {
          return {
            status: 409,
            body: { fehler: `Eine Formation mit dem Namen „${name}“ existiert bereits.` },
          };
        }

        const now = new Date().toISOString();
        const storageKey = buildFormationStoragePath({ id: fId, format, side: side as PlaySide, name });
        const formation: FormationRecord = {
          id: fId,
          teamId: legacyTeamKey,
          scopeType,
          scopeId,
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
           WHERE id = $8 AND scope_type = $9 AND scope_id = $10`,
          [
            name,
            format,
            side,
            JSON.stringify(players),
            storageKey,
            contentSha256,
            now,
            fId,
            scopeType,
            scopeId,
          ]
        );
        return { status: 200, body: { formation } };
      }

      if (method === 'DELETE') {
        const denied = pruefeSchreibzugriff(ctx, scope);
        if (denied) return denied;

        const existing = await ctx.db.query<FormationRow>(
          `SELECT * FROM mod_playbook_formations WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [fId, scopeType, scopeId]
        );
        if (existing.rows.length === 0) {
          return { status: 404, body: { fehler: 'Eigene Formation nicht gefunden.' } };
        }
        await ctx.db.query(
          `DELETE FROM mod_playbook_formations WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [fId, scopeType, scopeId]
        );
        return { status: 200, body: { geloescht: true } };
      }
    }

    // ------------------------------------------------------------------
    // GitHub-Sync & Public Base-Plays Import (Issue #16)
    // ------------------------------------------------------------------
    if (path.startsWith('/github/')) {
      const ghRes = await handleGitHubRoutes(req, ctx, path, {
        scopeType,
        scopeId,
        legacyTeamKey,
        checkWriteAccess: () => pruefeSchreibzugriff(ctx, scope),
        loadScopePlaybooks: async () => {
          const r = await ctx.db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
            [scopeType, scopeId]
          );
          return r.rows.map((row) => mapPlaybook(row));
        },
        loadScopePlays: async () => {
          const r = await ctx.db.query<PlayRow>(
            `SELECT * FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
            [scopeType, scopeId]
          );
          return r.rows.map(mapPlay);
        },
        loadScopeCustomFormations: async () => {
          const r = await ctx.db.query<FormationRow>(
            `SELECT * FROM mod_playbook_formations WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
            [scopeType, scopeId]
          );
          return r.rows.map(mapCustomFormation);
        },
        newId: neueId,
      });
      if (ghRes) return ghRes;
    }

    // ------------------------------------------------------------------
    // Generische Entity-Attachments (Option 4B: 1..n Bücher oder Boards an beliebige SidelineOS-Entitäten)
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/attachments/picker') {
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [scopeType, scopeId]
      );
      const playsRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [scopeType, scopeId]
      );
      const countMap = new Map<string, number>();
      for (const p of playsRes.rows) {
        countMap.set(p.playbook_id, (countMap.get(p.playbook_id) ?? 0) + 1);
      }
      const visiblePlaybooks = pbRes.rows
        .map((r) => mapPlaybook(r, countMap.get(r.id) ?? 0))
        .filter((pb) => darfUnitSehen(ctx, scope, pb.unit));
      const visiblePbMap = new Map(visiblePlaybooks.map((pb) => [pb.id, pb]));
      const visiblePlays = playsRes.rows
        .filter((r) => visiblePbMap.has(r.playbook_id))
        .map((r) => {
          const p = mapPlay(r);
          const parent = visiblePbMap.get(p.playbookId);
          return {
            id: p.id,
            playbookId: p.playbookId,
            playbookName: parent?.name ?? '',
            name: p.name,
            formationName: p.formationName,
            surfaceId: p.surfaceId,
            bookType: parent?.bookType,
            sport: parent?.sport,
          };
        });
      return {
        status: 200,
        body: {
          playbooks: visiblePlaybooks.map((pb) => ({
            id: pb.id,
            name: pb.name,
            bookType: pb.bookType,
            sport: pb.sport,
            unit: pb.unit,
            season: pb.season,
            playCount: pb.playCount ?? 0,
          })),
          plays: visiblePlays,
        },
      };
    }

    if (method === 'GET' && path === '/attachments') {
      const targetUri = normalizeTargetUri(req.query?.targetUri);
      if (!targetUri) {
        return { status: 400, body: { fehler: 'Gültige targetUri (sideline://...) ist erforderlich.' } };
      }

      const attRes = await ctx.db.query<AttachmentRowInput>(
        `SELECT * FROM mod_playbook_attachments WHERE scope_type = $1 AND scope_id = $2 AND target_uri = $3 ORDER BY sort_order ASC, created_at ASC`,
        [scopeType, scopeId, targetUri]
      );
      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [scopeType, scopeId]
      );
      const playsRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [scopeType, scopeId]
      );

      const countMap = new Map<string, number>();
      for (const p of playsRes.rows) {
        countMap.set(p.playbook_id, (countMap.get(p.playbook_id) ?? 0) + 1);
      }
      const pbMap = new Map(pbRes.rows.map((r) => [r.id, mapPlaybook(r, countMap.get(r.id) ?? 0)]));
      const playMap = new Map(playsRes.rows.map((r) => [r.id, mapPlay(r)]));

      const attachments: PlaybookAttachmentRecord[] = [];
      for (const row of attRes.rows) {
        if (row.item_type === 'playbook') {
          const livePb = pbMap.get(row.item_id);
          if (livePb && !row.item_deleted_at && !darfUnitSehen(ctx, scope, livePb.unit)) {
            continue;
          }
          const liveMeta: AttachmentLiveItemMeta | null = livePb
            ? {
                name: livePb.name,
                bookType: livePb.bookType,
                sport: livePb.sport,
                surfaceId: livePb.defaultSurface,
                playCount: livePb.playCount ?? 0,
              }
            : null;
          attachments.push(resolveAttachmentRecord(row, liveMeta));
        } else {
          const livePlay = playMap.get(row.item_id);
          const parentPb = livePlay ? pbMap.get(livePlay.playbookId) : undefined;
          if (livePlay && parentPb && !row.item_deleted_at && !darfUnitSehen(ctx, scope, parentPb.unit)) {
            continue;
          }
          const liveMeta: AttachmentLiveItemMeta | null = livePlay
            ? {
                name: livePlay.name,
                bookType: parentPb?.bookType,
                sport: parentPb?.sport,
                surfaceId: livePlay.surfaceId,
                formationName: livePlay.formationName,
                playbookId: livePlay.playbookId,
                playbookName: parentPb?.name,
              }
            : null;
          attachments.push(resolveAttachmentRecord(row, liveMeta));
        }
      }

      return { status: 200, body: { targetUri, attachments } };
    }

    if (method === 'POST' && path === '/attachments') {
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      const targetUri = normalizeTargetUri(body.targetUri);
      if (!targetUri) {
        return { status: 400, body: { fehler: 'Gültige targetUri (sideline://...) ist erforderlich.' } };
      }
      const targetType = deriveTargetTypeFromUri(targetUri, body.targetType);
      const targetLabel = leseStringFeld(body, 'targetLabel', 160);

      const rawItems = Array.isArray(body.items)
        ? body.items
        : body.itemType && body.itemId
          ? [{ itemType: body.itemType, itemId: body.itemId, note: body.note }]
          : [];

      if (rawItems.length === 0 || rawItems.length > 50) {
        return { status: 400, body: { fehler: 'Mindestens 1 und maximal 50 Elemente können verknüpft werden.' } };
      }

      const normalizedItems: Array<{ itemType: AttachmentItemType; itemId: string; note: string }> = [];
      const seenKeys = new Set<string>();
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const itemType = sanitizeAttachmentItemType(rec.itemType);
        const itemId = leseStringFeld(rec, 'itemId', 120);
        const note = leseStringFeld(rec, 'note', 300);
        if (!itemType || !itemId) continue;
        const key = `${itemType}:${itemId}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        normalizedItems.push({ itemType, itemId, note });
      }
      if (normalizedItems.length === 0) {
        return { status: 400, body: { fehler: 'Keine gültigen Bücher oder Boards zum Verknüpfen übergeben.' } };
      }

      const existingAttRes = await ctx.db.query<AttachmentRowInput>(
        `SELECT * FROM mod_playbook_attachments WHERE scope_type = $1 AND scope_id = $2 AND target_uri = $3 ORDER BY sort_order ASC, created_at ASC`,
        [scopeType, scopeId, targetUri]
      );
      let nextSortOrder = existingAttRes.rows.reduce(
        (max, r) => Math.max(max, Number(r.sort_order) || 0),
        -1
      ) + 1;

      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [scopeType, scopeId]
      );
      const playsRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [scopeType, scopeId]
      );
      const countMap = new Map<string, number>();
      for (const p of playsRes.rows) {
        countMap.set(p.playbook_id, (countMap.get(p.playbook_id) ?? 0) + 1);
      }
      const pbMap = new Map(pbRes.rows.map((r) => [r.id, mapPlaybook(r, countMap.get(r.id) ?? 0)]));
      const playMap = new Map(playsRes.rows.map((r) => [r.id, mapPlay(r)]));

      const created: PlaybookAttachmentRecord[] = [];
      const now = new Date().toISOString();

      for (const item of normalizedItems) {
        let titleSnapshot = '';
        let liveMeta: AttachmentLiveItemMeta | null = null;
        if (item.itemType === 'playbook') {
          const livePb = pbMap.get(item.itemId);
          if (!livePb) {
            return { status: 404, body: { fehler: `Playbook „${item.itemId}“ im Workspace nicht gefunden.` } };
          }
          titleSnapshot = livePb.name;
          liveMeta = {
            name: livePb.name,
            bookType: livePb.bookType,
            sport: livePb.sport,
            surfaceId: livePb.defaultSurface,
            playCount: livePb.playCount ?? 0,
          };
        } else {
          const livePlay = playMap.get(item.itemId);
          if (!livePlay) {
            return { status: 404, body: { fehler: `Board „${item.itemId}“ im Workspace nicht gefunden.` } };
          }
          const parentPb = pbMap.get(livePlay.playbookId);
          titleSnapshot = livePlay.name;
          liveMeta = {
            name: livePlay.name,
            bookType: parentPb?.bookType,
            sport: parentPb?.sport,
            surfaceId: livePlay.surfaceId,
            formationName: livePlay.formationName,
            playbookId: livePlay.playbookId,
            playbookName: parentPb?.name,
          };
        }

        const existingSame = existingAttRes.rows.find(
          (r) => r.item_type === item.itemType && r.item_id === item.itemId
        );
        const attId = existingSame?.id ?? neueId('att');
        const sortOrder = existingSame ? existingSame.sort_order : nextSortOrder++;

        await ctx.db.query(
          `INSERT INTO mod_playbook_attachments
            (id, scope_type, scope_id, target_uri, target_type, target_label, item_type, item_id, item_title_snapshot, item_deleted_at, sort_order, note, created_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (scope_type, scope_id, target_uri, item_type, item_id)
           DO UPDATE SET item_title_snapshot = EXCLUDED.item_title_snapshot, item_deleted_at = NULL, note = EXCLUDED.note, target_label = EXCLUDED.target_label`,
          [
            attId,
            scopeType,
            scopeId,
            targetUri,
            targetType,
            targetLabel,
            item.itemType,
            item.itemId,
            titleSnapshot,
            null,
            sortOrder,
            item.note,
            ctx.user.uuid,
            existingSame?.created_at ?? now,
          ]
        );

        created.push(
          resolveAttachmentRecord(
            {
              id: attId,
              scope_type: scopeType,
              scope_id: scopeId,
              target_uri: targetUri,
              target_type: targetType,
              target_label: targetLabel,
              item_type: item.itemType,
              item_id: item.itemId,
              item_title_snapshot: titleSnapshot,
              item_deleted_at: null,
              sort_order: sortOrder,
              note: item.note,
              created_by: ctx.user.uuid,
              created_at: existingSame?.created_at ?? now,
            },
            liveMeta
          )
        );
      }

      emitMetric(ctx, 'attachment.created', created.length);
      return { status: 201, body: { targetUri, attachments: created, addedCount: created.length } };
    }

    const attItemMatch = path.match(/^\/attachments\/([^/]+)$/);
    if (attItemMatch) {
      const attId = attItemMatch[1];
      const denied = pruefeSchreibzugriff(ctx, scope);
      if (denied) return denied;

      if (method === 'PATCH') {
        const existingRes = await ctx.db.query<AttachmentRowInput>(
          `SELECT * FROM mod_playbook_attachments WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [attId, scopeType, scopeId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Verknüpfung nicht gefunden.' } };
        }
        const prev = existingRes.rows[0];
        const note =
          body.note !== undefined ? leseStringFeld(body, 'note', 300) : prev.note ?? '';
        const sortOrder =
          typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
            ? Math.max(0, Math.min(9999, Math.round(body.sortOrder)))
            : prev.sort_order;

        await ctx.db.query(
          `UPDATE mod_playbook_attachments SET note = $1, sort_order = $2 WHERE id = $3 AND scope_type = $4 AND scope_id = $5`,
          [note, sortOrder, attId, scopeType, scopeId]
        );
        return {
          status: 200,
          body: {
            attachment: resolveAttachmentRecord(
              { ...prev, note, sort_order: sortOrder },
              prev.item_deleted_at ? null : { name: prev.item_title_snapshot }
            ),
          },
        };
      }

      if (method === 'DELETE') {
        const existingRes = await ctx.db.query<AttachmentRowInput>(
          `SELECT * FROM mod_playbook_attachments WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [attId, scopeType, scopeId]
        );
        if (existingRes.rows.length === 0) {
          return { status: 404, body: { fehler: 'Verknüpfung nicht gefunden.' } };
        }
        await ctx.db.query(
          `DELETE FROM mod_playbook_attachments WHERE id = $1 AND scope_type = $2 AND scope_id = $3`,
          [attId, scopeType, scopeId]
        );
        return { status: 200, body: { geloescht: true } };
      }
    }

    return { status: 404, body: { fehler: `Unbekannter Endpunkt: ${method} ${path}` } };
  },

  async searchEntities(query, ctx) {
    const clean = typeof query === 'string' ? query.trim().slice(0, 80).toLowerCase() : '';
    if (!clean) return [];

    // Zugängliche Scopes für den angemeldeten Benutzer zusammenstellen (persönlicher Bereich + Mitglieds-Spaces)
    const scopeCandidates: Array<{
      scopeType: PlaybookScopeType;
      scopeId: string;
      spaceId?: string;
      spaceName?: string;
      role: string | null;
      tags: string[];
    }> = [];
    const seen = new Set<string>();

    if (ctx.user?.uuid) {
      seen.add(`user:${ctx.user.uuid}`);
      scopeCandidates.push({
        scopeType: 'user',
        scopeId: ctx.user.uuid,
        role: 'SPACE_ADMIN',
        tags: [],
      });
    }
    const fullCtx = ctx as Partial<PluginBackendKontext>;
    if (ctx.space?.id && !seen.has(`space:${ctx.space.id}`)) {
      const matchedSummary = (ctx.memberSpaces ?? []).find((m) => m.spaceId === ctx.space?.id);
      seen.add(`space:${ctx.space.id}`);
      scopeCandidates.push({
        scopeType: 'space',
        scopeId: ctx.space.id,
        spaceId: ctx.space.id,
        spaceName: ctx.space.name,
        role: matchedSummary?.effectiveRole ?? fullCtx.effectiveRole ?? null,
        tags: matchedSummary?.tags ?? fullCtx.userTags ?? [],
      });
    }
    for (const ms of ctx.memberSpaces ?? []) {
      const k = `space:${ms.spaceId}`;
      if (seen.has(k)) continue;
      seen.add(k);
      scopeCandidates.push({
        scopeType: 'space',
        scopeId: ms.spaceId,
        spaceId: ms.spaceId,
        spaceName: ms.name,
        role: ms.effectiveRole ?? null,
        tags: ms.tags ?? [],
      });
    }

    const results: PluginSearchResultItem[] = [];
    const MAX_RESULTS = 20;

    for (const sc of scopeCandidates) {
      if (results.length >= MAX_RESULTS) break;

      const pbRes = await ctx.db.query<PlaybookRow>(
        `SELECT * FROM mod_playbook_playbooks WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [sc.scopeType, sc.scopeId]
      );
      const playsRes = await ctx.db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE scope_type = $1 AND scope_id = $2 ORDER BY updated_at DESC`,
        [sc.scopeType, sc.scopeId]
      );

      const canSeeUnit = (unit: PlayUnit): boolean => {
        if (sc.scopeType === 'user') return true;
        if (sc.role === 'SPACE_ADMIN' || sc.role === 'STAFF') return true;
        if (sc.tags.length === 0) return true;
        const upper = sc.tags.map((t) => t.toUpperCase());
        return upper.includes(unit);
      };

      const pbMap = new Map<string, PlaybookRecord>();
      for (const row of pbRes.rows) {
        const pb = mapPlaybook(row);
        if (!canSeeUnit(pb.unit)) continue;
        pbMap.set(pb.id, pb);

        const hay = `${pb.name} ${pb.description} ${pb.season} ${pb.unit} ${pb.bookType} ${pb.sport}`.toLowerCase();
        if (hay.includes(clean) && results.length < MAX_RESULTS) {
          results.push({
            id: pb.id,
            entityType: 'playbook:book',
            title: pb.name,
            subtitle: [sc.spaceName ?? 'Persönlich', pb.season, pb.unit].filter(Boolean).join(' · '),
            uri: buildPlaybookEntityUri('playbook', pb.id),
            ...(sc.spaceId ? { spaceId: sc.spaceId } : {}),
            badge:
              pb.bookType === 'drillbook'
                ? 'Drillbook'
                : pb.bookType === 'tactics'
                  ? 'Taktik'
                  : 'Playbook',
          });
        }
      }

      for (const row of playsRes.rows) {
        if (results.length >= MAX_RESULTS) break;
        const play = mapPlay(row);
        const parentPb = pbMap.get(play.playbookId);
        if (!parentPb) continue;

        const hay = `${play.name} ${play.formationName} ${play.playType ?? ''} ${play.tags.join(' ')} ${play.notes}`.toLowerCase();
        if (hay.includes(clean)) {
          results.push({
            id: play.id,
            entityType: 'playbook:play',
            title: play.name,
            subtitle: [parentPb.name, play.formationName].filter(Boolean).join(' · '),
            uri: buildPlaybookEntityUri('play', play.id),
            ...(sc.spaceId ? { spaceId: sc.spaceId } : {}),
            badge: play.playType || 'Board',
          });
        }
      }
    }

    return results;
  },

  async handlePublicRequest(req, db, publicCtx) {
    const method = req.method.toUpperCase();
    const path = normalisierePfad(req.path || '/');

    if (method !== 'GET') {
      return { status: 405, body: { fehler: 'Nur Lesezugriffe auf öffentliche Profil-Routen erlaubt.' } };
    }

    // GET /profile/:username/playbooks/:id/plays
    const profilePlaysMatch = path.match(/^\/profile\/([^/]+)\/playbooks\/([^/]+)\/plays$/);
    if (profilePlaysMatch) {
      const username = decodeURIComponent(profilePlaysMatch[1]).trim().toLowerCase();
      const pbId = decodeURIComponent(profilePlaysMatch[2]).trim();
      if (!username || !pbId) {
        return { status: 400, body: { fehler: 'Ungültige Profil-Anfrage.' } };
      }

      const owner = publicCtx.findUserByUsername
        ? await publicCtx.findUserByUsername(username)
        : null;

      const pbRes = owner?.uuid
        ? await db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = 'user' AND scope_id = $2`,
            [pbId, owner.uuid]
          )
        : await db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE id = $1 AND scope_type = 'user' AND LOWER(owner_username) = $2`,
            [pbId, username]
          );

      if (pbRes.rows.length === 0) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }
      const rawPb = mapPlaybook(pbRes.rows[0]);
      const access = viewerCanAccessProfilePlaybook(rawPb, publicCtx.viewer);
      if (!access.allowed) {
        return { status: 404, body: { fehler: 'Playbook nicht gefunden.' } };
      }

      const playsRes = await db.query<PlayRow>(
        `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = 'user' AND scope_id = $2 ORDER BY updated_at DESC`,
        [rawPb.id, rawPb.scopeId || rawPb.teamId]
      );
      const safePb = mapPlaybook(pbRes.rows[0], playsRes.rows.length, {
        hideSharedWith: !access.isOwner,
      });
      return {
        status: 200,
        body: {
          playbook: safePb,
          plays: playsRes.rows.map(mapPlay),
        },
      };
    }

    // GET /profile/:username/playbooks
    const profileListMatch = path.match(/^\/profile\/([^/]+)\/playbooks$/);
    if (profileListMatch) {
      const username = decodeURIComponent(profileListMatch[1]).trim().toLowerCase();
      if (!username) {
        return { status: 400, body: { fehler: 'Benutzername fehlt.' } };
      }

      const owner = publicCtx.findUserByUsername
        ? await publicCtx.findUserByUsername(username)
        : null;

      const pbRes = owner?.uuid
        ? await db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE scope_type = 'user' AND scope_id = $1 ORDER BY updated_at DESC`,
            [owner.uuid]
          )
        : await db.query<PlaybookRow>(
            `SELECT * FROM mod_playbook_playbooks WHERE scope_type = 'user' AND LOWER(owner_username) = $1 ORDER BY updated_at DESC`,
            [username]
          );

      const accessibleRows: Array<{ row: PlaybookRow; isOwner: boolean }> = [];
      for (const row of pbRes.rows) {
        const mapped = mapPlaybook(row);
        const access = viewerCanAccessProfilePlaybook(mapped, publicCtx.viewer);
        if (access.allowed) {
          accessibleRows.push({ row, isOwner: access.isOwner });
        }
      }

      const playbooks: PlaybookRecord[] = [];
      for (const item of accessibleRows) {
        const scopeIdVal = item.row.scope_id || item.row.team_id;
        const playsRes = await db.query<PlayRow>(
          `SELECT * FROM mod_playbook_plays WHERE playbook_id = $1 AND scope_type = 'user' AND scope_id = $2 ORDER BY updated_at DESC`,
          [item.row.id, scopeIdVal]
        );
        playbooks.push(
          mapPlaybook(item.row, playsRes.rows.length, { hideSharedWith: !item.isOwner })
        );
      }

      return { status: 200, body: { username, playbooks } };
    }

    return { status: 404, body: { fehler: `Unbekannter öffentlicher Endpunkt: ${method} ${path}` } };
  },
};

export default backendPlugin;
