import crypto from 'node:crypto';
import {
  buildCatalogEntriesFromTreePaths,
  isSafeRepoRelativePath,
  joinRepoPath,
  parseBaseplaysCatalog,
  stripRepoBasePath,
  validateGitHubRepoRef,
  type GitHubRepoRef,
  type PublicCatalogEntry,
  type RemoteSyncFile,
} from '../domain/githubSync.ts';
import { computeSha256Hex } from '../domain/playFile.ts';

const GITHUB_API_ORIGIN = 'https://api.github.com';
const GITHUB_RAW_ORIGIN = 'https://raw.githubusercontent.com';
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const PUBLIC_CACHE_TTL_MS = 5 * 60 * 1000;

let ephemeralFallbackKey: Buffer | null = null;

function resolveEncryptionKey(): Buffer {
  const envSecret =
    process.env.PLAYBOOK_GITHUB_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    '';
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }
  if (!ephemeralFallbackKey) {
    ephemeralFallbackKey = crypto.randomBytes(32);
  }
  return ephemeralFallbackKey;
}

/** Verschlüsselt ein GitHub-PAT mit AES-256-GCM für die persistente DB-Speicherung. */
export function encryptGitHubToken(plainToken: string): string {
  const clean = plainToken.trim();
  if (!clean) return '';
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/** Entschlüsselt ein gespeichertes GitHub-PAT serverseitig (niemals an Client ausliefern). */
export function decryptGitHubToken(encoded: string): string {
  if (!encoded || !encoded.startsWith('v1:')) return '';
  const parts = encoded.split(':');
  if (parts.length !== 4) return '';
  try {
    const key = resolveEncryptionKey();
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const data = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

/** Erzeugt einen sicheren, gekürzten Token-Hinweis für das UI. */
export function maskGitHubTokenHint(plainToken: string): string {
  const clean = plainToken.trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••';
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

function encodePathSegments(relPath: string): string {
  return relPath
    .split('/')
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
}

function buildGitHubHeaders(token?: string, accept = 'application/vnd.github+json'): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'SidelineOS-Playbook-Plugin/2.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

async function readTextBounded(res: Response, maxBytes = MAX_TEXT_BYTES): Promise<string> {
  const text = await res.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new Error('Antwort von GitHub überschreitet das zulässige Dateilimit.');
  }
  return text;
}

export interface PublicBrowseResult {
  repo: GitHubRepoRef;
  source: 'catalog' | 'tree';
  entries: PublicCatalogEntry[];
  cached: boolean;
}

const publicBrowseCache = new Map<string, { expiresAt: number; result: Omit<PublicBrowseResult, 'cached'> }>();

/**
 * Durchsucht ein öffentliches GitHub-Repository nach `catalog.json` (1 Request via raw.githubusercontent.com)
 * oder fällt alternativ auf die GitHub Tree API zurück (`*.play.md` & `*.formation.json`).
 */
export async function browsePublicGitHubRepo(
  rawRef: { owner: string; repo: string; branch?: string; basePath?: string },
  options?: { token?: string; bypassCache?: boolean; fetchImpl?: typeof fetch }
): Promise<PublicBrowseResult> {
  const ref = validateGitHubRepoRef(rawRef);
  const fetchFn = options?.fetchImpl ?? fetch;
  const cacheKey = `${ref.owner}/${ref.repo}@${ref.branch}:${ref.basePath}`;

  if (!options?.bypassCache) {
    const hit = publicBrowseCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.result, cached: true };
    }
  }

  // 1. Primär: catalog.json über raw.githubusercontent.com (verbraucht kein API-Rate-Limit)
  const catalogRel = joinRepoPath(ref.basePath, 'catalog.json');
  const rawCatalogUrl = `${GITHUB_RAW_ORIGIN}/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/${encodeURIComponent(ref.branch)}/${encodePathSegments(catalogRel)}`;
  try {
    const rawRes = await fetchFn(rawCatalogUrl, {
      headers: { 'User-Agent': 'SidelineOS-Playbook-Plugin/2.0' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (rawRes.ok) {
      const text = await readTextBounded(rawRes);
      const parsed = parseBaseplaysCatalog(text);
      if (parsed) {
        const result: Omit<PublicBrowseResult, 'cached'> = {
          repo: ref,
          source: 'catalog',
          entries: parsed,
        };
        publicBrowseCache.set(cacheKey, {
          expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
          result,
        });
        return { ...result, cached: false };
      }
    }
  } catch {
    // Fallback auf GitHub Tree API
  }

  // 2. Fallback: GitHub Git Tree API für beliebige öffentliche Repos mit .play.md / .formation.json
  const treeUrl = `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/trees/${encodeURIComponent(ref.branch)}?recursive=1`;
  const treeRes = await fetchFn(treeUrl, {
    headers: buildGitHubHeaders(options?.token),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (treeRes.status === 404) {
    throw new Error(
      `Repository ${ref.owner}/${ref.repo} (Branch "${ref.branch}") wurde auf GitHub nicht gefunden oder ist privat.`
    );
  }
  if (treeRes.status === 403) {
    throw new Error('GitHub-API-Rate-Limit erreicht oder Zugriff verweigert. Bitte später erneut versuchen.');
  }
  if (!treeRes.ok) {
    throw new Error(`GitHub-Abruf fehlgeschlagen (HTTP ${treeRes.status}).`);
  }

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path?: string; type?: string }>;
  };
  const paths = (treeData.tree ?? [])
    .filter((n) => n.type === 'blob' && typeof n.path === 'string')
    .map((n) => n.path as string);

  const entries = buildCatalogEntriesFromTreePaths(paths, ref.basePath);
  const result: Omit<PublicBrowseResult, 'cached'> = {
    repo: ref,
    source: 'tree',
    entries,
  };
  publicBrowseCache.set(cacheKey, {
    expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
    result,
  });
  return { ...result, cached: false };
}

/** Lädt den Textinhalt einer einzelnen Datei aus einem öffentlichen oder authentifizierten GitHub-Repo. */
export async function fetchGitHubFileText(
  rawRef: { owner: string; repo: string; branch?: string; basePath?: string },
  relPath: string,
  options?: { token?: string; fetchImpl?: typeof fetch }
): Promise<{ content: string; sha256: string; blobSha?: string }> {
  const ref = validateGitHubRepoRef(rawRef);
  if (!isSafeRepoRelativePath(relPath)) {
    throw new Error('Ungültiger Dateipfad im Repository.');
  }
  const fetchFn = options?.fetchImpl ?? fetch;
  const fullPath = joinRepoPath(ref.basePath, relPath);

  if (options?.token?.trim()) {
    const apiUrl = `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/contents/${encodePathSegments(fullPath)}?ref=${encodeURIComponent(ref.branch)}`;
    const res = await fetchFn(apiUrl, {
      headers: buildGitHubHeaders(options.token),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Datei "${relPath}" konnte nicht von GitHub geladen werden (HTTP ${res.status}).`);
    }
    const payload = (await res.json()) as { content?: string; encoding?: string; sha?: string };
    const content =
      payload.encoding === 'base64' && typeof payload.content === 'string'
        ? Buffer.from(payload.content.replace(/\n/g, ''), 'base64').toString('utf8')
        : '';
    return {
      content,
      sha256: await computeSha256Hex(content),
      blobSha: payload.sha,
    };
  }

  const rawUrl = `${GITHUB_RAW_ORIGIN}/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/${encodeURIComponent(ref.branch)}/${encodePathSegments(fullPath)}`;
  const res = await fetchFn(rawUrl, {
    headers: { 'User-Agent': 'SidelineOS-Playbook-Plugin/2.0' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Datei "${relPath}" konnte nicht geladen werden (HTTP ${res.status}).`);
  }
  const content = await readTextBounded(res, 256 * 1024);
  return {
    content,
    sha256: await computeSha256Hex(content),
  };
}

/** Listet alle relevanten Playbook-Dateien im konfigurierten GitHub-Branch inkl. Blob-SHA. */
export async function listRemoteSyncTree(
  rawRef: { owner: string; repo: string; branch?: string; basePath?: string },
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ headCommitSha: string; baseTreeSha: string; files: RemoteSyncFile[] }> {
  const ref = validateGitHubRepoRef(rawRef);
  const headers = buildGitHubHeaders(token);

  const refUrl = `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/ref/heads/${encodeURIComponent(ref.branch)}`;
  const refRes = await fetchImpl(refUrl, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (refRes.status === 404) {
    throw new Error(
      `Branch "${ref.branch}" in ${ref.owner}/${ref.repo} nicht gefunden. Bitte prüfe Repo-Name, Token-Rechte und stelle sicher, dass ein initialer Commit existiert.`
    );
  }
  if (refRes.status === 401 || refRes.status === 403) {
    throw new Error('GitHub-Authentifizierung fehlgeschlagen. Bitte prüfe dein Personal Access Token (Contents: Read & Write).');
  }
  if (!refRes.ok) {
    throw new Error(`GitHub Branch-Abfrage fehlgeschlagen (HTTP ${refRes.status}).`);
  }
  const refJson = (await refRes.json()) as { object?: { sha?: string } };
  const headCommitSha = refJson.object?.sha;
  if (!headCommitSha) {
    throw new Error('GitHub lieferte keinen gültigen Branch-HEAD.');
  }

  const commitUrl = `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/commits/${encodeURIComponent(headCommitSha)}`;
  const commitRes = await fetchImpl(commitUrl, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!commitRes.ok) {
    throw new Error(`GitHub Commit-Abfrage fehlgeschlagen (HTTP ${commitRes.status}).`);
  }
  const commitJson = (await commitRes.json()) as { tree?: { sha?: string } };
  const baseTreeSha = commitJson.tree?.sha;
  if (!baseTreeSha) {
    throw new Error('GitHub lieferte keinen gültigen Base-Tree.');
  }

  const treeUrl = `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/trees/${encodeURIComponent(baseTreeSha)}?recursive=1`;
  const treeRes = await fetchImpl(treeUrl, {
    headers,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!treeRes.ok) {
    throw new Error(`GitHub Tree-Abfrage fehlgeschlagen (HTTP ${treeRes.status}).`);
  }
  const treeJson = (await treeRes.json()) as {
    tree?: Array<{ path?: string; type?: string; sha?: string }>;
  };

  const files: RemoteSyncFile[] = [];
  for (const node of treeJson.tree ?? []) {
    if (node.type !== 'blob' || !node.path || !node.sha) continue;
    if (ref.basePath && !node.path.startsWith(`${ref.basePath}/`)) continue;
    const rel = stripRepoBasePath(ref.basePath, node.path);
    if (!isSafeRepoRelativePath(rel)) continue;
    if (
      rel.endsWith('.play.md') ||
      rel.endsWith('.formation.json') ||
      rel.endsWith('/playbook.json') ||
      rel === 'playbook.json'
    ) {
      files.push({ path: rel, blobSha: node.sha });
    }
  }

  return { headCommitSha, baseTreeSha, files };
}

/**
 * Push-Sync (Option 2A): Committet alle geänderten Dateien als EINEN atomaren Commit
 * über die GitHub Git Data API (`createTree` → `createCommit` → `updateRef`).
 */
export async function pushFilesAtomicallyToGitHub(params: {
  ref: { owner: string; repo: string; branch?: string; basePath?: string };
  token: string;
  message: string;
  files: Array<{ path: string; content: string }>;
  fetchImpl?: typeof fetch;
}): Promise<{ commitSha: string; fileCount: number; updatedBlobShas: Record<string, string> }> {
  const ref = validateGitHubRepoRef(params.ref);
  const fetchFn = params.fetchImpl ?? fetch;
  const headers = {
    ...buildGitHubHeaders(params.token),
    'Content-Type': 'application/json',
  };

  if (params.files.length === 0) {
    throw new Error('Keine geänderten Dateien zum Pushen vorhanden.');
  }

  const { headCommitSha, baseTreeSha } = await listRemoteSyncTree(ref, params.token, fetchFn);

  const treeEntries = params.files.map((file) => {
    if (!isSafeRepoRelativePath(file.path)) {
      throw new Error(`Ungültiger Dateipfad: ${file.path}`);
    }
    return {
      path: joinRepoPath(ref.basePath, file.path),
      mode: '100644' as const,
      type: 'blob' as const,
      content: file.content,
    };
  });

  // 1. Neuen Git-Tree erzeugen (inline content spart N separate Blob-Requests)
  const createTreeRes = await fetchFn(
    `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/trees`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeEntries,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );
  if (!createTreeRes.ok) {
    throw new Error(`GitHub Tree-Erstellung fehlgeschlagen (HTTP ${createTreeRes.status}).`);
  }
  const createdTree = (await createTreeRes.json()) as {
    sha?: string;
    tree?: Array<{ path?: string; sha?: string }>;
  };
  if (!createdTree.sha) {
    throw new Error('GitHub lieferte keine Tree-SHA zurück.');
  }

  // 2. Atomaren Commit erzeugen
  const commitMessage = params.message.trim().slice(0, 200) || 'chore(playbook): Sync aus SidelineOS';
  const createCommitRes = await fetchFn(
    `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/commits`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: commitMessage,
        tree: createdTree.sha,
        parents: [headCommitSha],
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );
  if (!createCommitRes.ok) {
    throw new Error(`GitHub Commit-Erstellung fehlgeschlagen (HTTP ${createCommitRes.status}).`);
  }
  const createdCommit = (await createCommitRes.json()) as { sha?: string };
  if (!createdCommit.sha) {
    throw new Error('GitHub lieferte keine Commit-SHA zurück.');
  }

  // 3. Branch-Ref atomar aktualisieren
  const updateRefRes = await fetchFn(
    `${GITHUB_API_ORIGIN}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/refs/heads/${encodeURIComponent(ref.branch)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ sha: createdCommit.sha, force: false }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );
  if (updateRefRes.status === 422) {
    throw new Error(
      'Auf GitHub wurden zwischenzeitlich neue Commits gepusht. Bitte zuerst Pull/Status aktualisieren.'
    );
  }
  if (!updateRefRes.ok) {
    throw new Error(`GitHub Branch-Update fehlgeschlagen (HTTP ${updateRefRes.status}).`);
  }

  const updatedBlobShas: Record<string, string> = {};
  for (const node of createdTree.tree ?? []) {
    if (node.path && node.sha) {
      const rel = stripRepoBasePath(ref.basePath, node.path);
      updatedBlobShas[rel] = node.sha;
    }
  }

  return {
    commitSha: createdCommit.sha,
    fileCount: params.files.length,
    updatedBlobShas,
  };
}
