import { FORMATS, isValidFormat } from './formations.ts';
import type { PlayFormatKey, PlaySide, PlayerTuple } from './types.ts';

export const DEFAULT_BASEPLAYS_REPO = {
  owner: 'moritztw',
  repo: 'sidelineos-playbook-baseplays',
  branch: 'main',
} as const;

export interface GitHubRepoRef {
  owner: string;
  repo: string;
  branch: string;
  basePath: string;
}

export interface GitHubSyncConfigPublic {
  configured: boolean;
  owner: string;
  repo: string;
  branch: string;
  basePath: string;
  hasToken: boolean;
  tokenHint: string;
  autoSync: boolean;
  lastSyncAt: string | null;
  lastCommitSha: string | null;
}

export interface PublicCatalogEntry {
  kind: 'formation' | 'play';
  id: string;
  name: string;
  format: PlayFormatKey | null;
  side: PlaySide | null;
  formation?: string;
  playType?: string;
  descriptionDe?: string;
  descriptionEn?: string;
  tags: string[];
  path: string;
  sha256?: string;
  version?: string;
}

export interface ParsedFormationFile {
  name: string;
  format: PlayFormatKey;
  side: PlaySide;
  players: PlayerTuple[];
}

export type SyncEntityType = 'play' | 'playbook' | 'formation';

export interface LocalSyncFile {
  path: string;
  entityType: SyncEntityType;
  entityId: string;
  label: string;
  content: string;
  sha256: string;
}

export interface RemoteSyncFile {
  path: string;
  blobSha: string;
  sha256?: string;
}

export interface TrackedSyncFileState {
  filePath: string;
  entityType: SyncEntityType;
  entityId: string;
  lastSyncedSha256: string;
  remoteBlobSha: string | null;
}

export type ConflictResolutionStrategy = 'keep_local' | 'take_remote' | 'duplicate';

export interface SyncDiffItem {
  path: string;
  entityType: SyncEntityType;
  entityId?: string;
  label: string;
  localSha256?: string;
  remoteSha256?: string;
  remoteBlobSha?: string;
  lastSyncedSha256?: string;
}

export interface ThreeWaySyncPlan {
  toPush: SyncDiffItem[];
  toPull: SyncDiffItem[];
  conflicts: SyncDiffItem[];
  unchangedCount: number;
}

const VALID_OWNER_REPO = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;
const VALID_BRANCH = /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,119}$/;
const VALID_SIDES = new Set<PlaySide>(['offense', 'defense', 'special_teams']);

/** Bereinigt optionale Unterpfade im Repository und blockiert Path Traversal. */
export function normalizeGitHubBasePath(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '';
  const segments = trimmed.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || !/^[a-zA-Z0-9._-]+$/.test(seg)) {
      throw new Error(`Ungültiger Basis-Pfad im Repository: "${raw}"`);
    }
  }
  return segments.join('/');
}

/** Prüft, ob ein relativer Dateipfad innerhalb des Repos sicher ist. */
export function isSafeRepoRelativePath(relPath: string): boolean {
  if (!relPath || typeof relPath !== 'string') return false;
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) return false;
  const parts = relPath.split('/');
  return parts.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

/** Parst Eingaben wie `owner/repo` oder `https://github.com/owner/repo` streng validiert. */
export function parseGitHubRepoInput(
  input: string,
  branch = 'main',
  basePath = ''
): GitHubRepoRef {
  const cleaned = input.trim().replace(/\.git$/i, '');
  let owner = '';
  let repo = '';

  if (/^https?:\/\//i.test(cleaned)) {
    let url: URL;
    try {
      url = new URL(cleaned);
    } catch {
      throw new Error('Ungültige GitHub-Repository-URL.');
    }
    if (url.hostname.toLowerCase() !== 'github.com') {
      throw new Error('Es sind ausschließlich GitHub-Repositories (github.com) zulässig.');
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      throw new Error('GitHub-URL muss das Format https://github.com/owner/repo haben.');
    }
    owner = parts[0];
    repo = parts[1];
  } else {
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length !== 2) {
      throw new Error('Repository bitte im Format "owner/repo" angeben.');
    }
    owner = parts[0];
    repo = parts[1];
  }

  return validateGitHubRepoRef({ owner, repo, branch, basePath });
}

export function validateGitHubRepoRef(ref: {
  owner: string;
  repo: string;
  branch?: string;
  basePath?: string;
}): GitHubRepoRef {
  const owner = (ref.owner ?? '').trim();
  const repo = (ref.repo ?? '').trim();
  const branch = (ref.branch ?? 'main').trim() || 'main';
  if (!VALID_OWNER_REPO.test(owner) || owner === '.' || owner === '..') {
    throw new Error('Ungültiger GitHub-Owner.');
  }
  if (!VALID_OWNER_REPO.test(repo) || repo === '.' || repo === '..') {
    throw new Error('Ungültiger GitHub-Repository-Name.');
  }
  if (!VALID_BRANCH.test(branch) || branch.includes('..')) {
    throw new Error('Ungültiger GitHub-Branch-Name.');
  }
  const basePath = normalizeGitHubBasePath(ref.basePath ?? '');
  return { owner, repo, branch, basePath };
}

/** Verbindet einen optionalen Basis-Pfad mit einem relativen Dateipfad. */
export function joinRepoPath(basePath: string, relPath: string): string {
  const cleanRel = relPath.replace(/^\/+/, '');
  return basePath ? `${basePath}/${cleanRel}` : cleanRel;
}

/** Entfernt den Basis-Pfad, falls vorhanden. */
export function stripRepoBasePath(basePath: string, fullPath: string): string {
  if (!basePath) return fullPath.replace(/^\/+/, '');
  const prefix = `${basePath}/`;
  return fullPath.startsWith(prefix) ? fullPath.slice(prefix.length) : fullPath;
}

/**
 * Parst und validiert eine `.formation.json`-Datei (`sidelineos-formation/v1`).
 */
export function parseFormationFileJson(raw: string): ParsedFormationFile | null {
  if (!raw || raw.length > 64 * 1024) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.name !== 'string' || !obj.name.trim()) return null;
  if (typeof obj.format !== 'string' || !isValidFormat(obj.format)) return null;
  if (typeof obj.side !== 'string' || !VALID_SIDES.has(obj.side as PlaySide)) return null;
  if (!Array.isArray(obj.players) || obj.players.length === 0) return null;

  const formatDef = FORMATS[obj.format];
  const maxHalfWidth = formatDef.width / 2 + 2;
  const players: PlayerTuple[] = [];
  for (const item of obj.players) {
    if (!Array.isArray(item) || item.length < 3) return null;
    const label = String(item[0] ?? '').trim().slice(0, 8);
    const x = Number(item[1]);
    const y = Number(item[2]);
    if (!label || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (Math.abs(x) > maxHalfWidth || y < -10 || y > 45) return null;
    players.push([label, Math.round(x * 2) / 2, Math.round(y * 2) / 2]);
  }
  if (players.length !== formatDef.players) return null;

  return {
    name: obj.name.trim().slice(0, 80),
    format: obj.format,
    side: obj.side as PlaySide,
    players,
  };
}

/**
 * Parst `catalog.json` (`schemaVersion: 1`) aus `sidelineos-playbook-baseplays`
 * oder kompatiblen Community-Katalogen.
 */
export function parseBaseplaysCatalog(raw: string): PublicCatalogEntry[] | null {
  if (!raw || raw.length > 2 * 1024 * 1024) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const doc = parsed as Record<string, unknown>;
  if (doc.schemaVersion !== 1) return null;

  const entries: PublicCatalogEntry[] = [];

  const pushItems = (list: unknown, kind: 'formation' | 'play') => {
    if (!Array.isArray(list)) return;
    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Record<string, unknown>;
      const relPath = typeof item.path === 'string' ? item.path.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : relPath;
      if (!name || !isSafeRepoRelativePath(relPath)) continue;
      const format =
        typeof item.format === 'string' && isValidFormat(item.format) ? item.format : null;
      const side =
        typeof item.side === 'string' && VALID_SIDES.has(item.side as PlaySide)
          ? (item.side as PlaySide)
          : null;
      entries.push({
        kind,
        id,
        name,
        format,
        side,
        formation: typeof item.formation === 'string' ? item.formation : undefined,
        playType: typeof item.playType === 'string' ? item.playType : undefined,
        descriptionDe: typeof item.descriptionDe === 'string' ? item.descriptionDe : undefined,
        descriptionEn: typeof item.descriptionEn === 'string' ? item.descriptionEn : undefined,
        tags: Array.isArray(item.tags)
          ? item.tags.filter((t): t is string => typeof t === 'string')
          : [],
        path: relPath,
        sha256: typeof item.sha256 === 'string' ? item.sha256 : undefined,
        version: typeof item.version === 'string' ? item.version : undefined,
      });
    }
  };

  pushItems(doc.formations, 'formation');
  pushItems(doc.plays, 'play');
  return entries;
}

/**
 * Erstellt Katalog-Einträge aus einem beliebigen GitHub-Tree (Fallback für Repos ohne catalog.json).
 */
export function buildCatalogEntriesFromTreePaths(
  treePaths: string[],
  basePath = ''
): PublicCatalogEntry[] {
  const entries: PublicCatalogEntry[] = [];
  for (const fullPath of treePaths) {
    if (basePath && !fullPath.startsWith(`${basePath}/`)) continue;
    const rel = stripRepoBasePath(basePath, fullPath);
    if (!isSafeRepoRelativePath(rel)) continue;

    if (rel.endsWith('.play.md')) {
      const fileName = rel.split('/').pop() ?? rel;
      const pretty = fileName
        .replace(/__[a-z0-9]{6,10}\.play\.md$/i, '')
        .replace(/\.play\.md$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      entries.push({
        kind: 'play',
        id: rel,
        name: pretty || fileName,
        format: inferFormatFromPath(rel),
        side: inferSideFromPath(rel),
        tags: [],
        path: rel,
      });
    } else if (rel.endsWith('.formation.json')) {
      const fileName = rel.split('/').pop() ?? rel;
      const pretty = fileName
        .replace(/__[a-z0-9]{6,10}\.formation\.json$/i, '')
        .replace(/\.formation\.json$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      entries.push({
        kind: 'formation',
        id: rel,
        name: pretty || fileName,
        format: inferFormatFromPath(rel),
        side: inferSideFromPath(rel),
        tags: [],
        path: rel,
      });
    }
  }
  return entries;
}

function inferFormatFromPath(relPath: string): PlayFormatKey | null {
  const lower = relPath.toLowerCase();
  if (lower.includes('11-man')) return '11-man tackle';
  if (lower.includes('9-man')) return '9-man tackle';
  if (lower.includes('5v5')) return '5v5 flag';
  return null;
}

function inferSideFromPath(relPath: string): PlaySide | null {
  const lower = relPath.toLowerCase();
  if (lower.includes('/special_teams/') || lower.includes('/special-teams/')) return 'special_teams';
  if (lower.includes('/defense/')) return 'defense';
  if (lower.includes('/offense/')) return 'offense';
  return null;
}

/**
 * Berechnet einen 3-Wege-Sync-Plan zwischen lokalem Stand, GitHub-Stand und
 * zuletzt synchronisiertem SHA-256 (`lastSyncedSha256`).
 */
export function computeThreeWaySyncPlan(params: {
  localFiles: LocalSyncFile[];
  remoteFiles: RemoteSyncFile[];
  trackedState: TrackedSyncFileState[];
}): ThreeWaySyncPlan {
  const localMap = new Map(params.localFiles.map((f) => [f.path, f]));
  const remoteMap = new Map(params.remoteFiles.map((f) => [f.path, f]));
  const trackedMap = new Map(params.trackedState.map((s) => [s.filePath, s]));

  const allPaths = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  const toPush: SyncDiffItem[] = [];
  const toPull: SyncDiffItem[] = [];
  const conflicts: SyncDiffItem[] = [];
  let unchangedCount = 0;

  for (const filePath of Array.from(allPaths).sort()) {
    const local = localMap.get(filePath);
    const remote = remoteMap.get(filePath);
    const tracked = trackedMap.get(filePath);

    const entityType: SyncEntityType =
      local?.entityType ??
      tracked?.entityType ??
      (filePath.endsWith('.formation.json')
        ? 'formation'
        : filePath.endsWith('playbook.json')
          ? 'playbook'
          : 'play');
    const label = local?.label ?? filePath.split('/').pop() ?? filePath;

    // Fall 1: Nur lokal vorhanden -> Push (neu)
    if (local && !remote) {
      toPush.push({
        path: filePath,
        entityType,
        entityId: local.entityId,
        label,
        localSha256: local.sha256,
        lastSyncedSha256: tracked?.lastSyncedSha256,
      });
      continue;
    }

    // Fall 2: Nur auf GitHub vorhanden -> Pull (neu), sofern .play.md oder .formation.json
    if (!local && remote) {
      if (filePath.endsWith('.play.md') || filePath.endsWith('.formation.json')) {
        toPull.push({
          path: filePath,
          entityType,
          label,
          remoteSha256: remote.sha256,
          remoteBlobSha: remote.blobSha,
          lastSyncedSha256: tracked?.lastSyncedSha256,
        });
      }
      continue;
    }

    // Fall 3: Auf beiden Seiten vorhanden
    if (local && remote) {
      const localChanged = !tracked || local.sha256 !== tracked.lastSyncedSha256;
      const remoteChanged =
        remote.sha256 !== undefined
          ? !tracked || remote.sha256 !== tracked.lastSyncedSha256
          : !tracked || (tracked.remoteBlobSha !== null && remote.blobSha !== tracked.remoteBlobSha);

      // Identischer Inhalt -> synchron
      if (remote.sha256 !== undefined && local.sha256 === remote.sha256) {
        unchangedCount += 1;
        continue;
      }

      if (!localChanged && !remoteChanged) {
        unchangedCount += 1;
      } else if (localChanged && !remoteChanged) {
        toPush.push({
          path: filePath,
          entityType,
          entityId: local.entityId,
          label,
          localSha256: local.sha256,
          remoteSha256: remote.sha256,
          remoteBlobSha: remote.blobSha,
          lastSyncedSha256: tracked?.lastSyncedSha256,
        });
      } else if (!localChanged && remoteChanged) {
        if (filePath.endsWith('.play.md') || filePath.endsWith('.formation.json')) {
          toPull.push({
            path: filePath,
            entityType,
            entityId: local.entityId,
            label,
            localSha256: local.sha256,
            remoteSha256: remote.sha256,
            remoteBlobSha: remote.blobSha,
            lastSyncedSha256: tracked?.lastSyncedSha256,
          });
        } else {
          unchangedCount += 1;
        }
      } else {
        // Beide Seiten haben sich seit dem letzten Sync (oder ohne Sync-Basis) unterschiedlich verändert
        conflicts.push({
          path: filePath,
          entityType,
          entityId: local.entityId,
          label,
          localSha256: local.sha256,
          remoteSha256: remote.sha256,
          remoteBlobSha: remote.blobSha,
          lastSyncedSha256: tracked?.lastSyncedSha256,
        });
      }
    }
  }

  return { toPush, toPull, conflicts, unchangedCount };
}
