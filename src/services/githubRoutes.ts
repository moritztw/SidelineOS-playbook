import type {
  PluginBackendAnfrage,
  PluginBackendAntwort,
  PluginBackendKontext,
} from '@sidelineos/plugin-sdk';
import {
  computeThreeWaySyncPlan,
  DEFAULT_BASEPLAYS_REPO,
  isSafeRepoRelativePath,
  parseFormationFileJson,
  parseGitHubRepoInput,
  validateGitHubRepoRef,
  type ConflictResolutionStrategy,
  type GitHubSyncConfigPublic,
  type LocalSyncFile,
  type RemoteSyncFile,
  type TrackedSyncFileState,
} from '../domain/githubSync.ts';
import {
  buildFormationStoragePath,
  buildPlayStoragePath,
  buildPlaybookStoragePath,
  computeSha256Hex,
  parsePlayMarkdown,
  serializeFormationJson,
  serializePlayMarkdown,
  serializePlaybookMetaJson,
} from '../domain/playFile.ts';
import type {
  FormationRecord,
  PlayRecord,
  PlayUnit,
  PlaybookRecord,
  PlaybookScopeType,
} from '../domain/types.ts';
import {
  browsePublicGitHubRepo,
  decryptGitHubToken,
  encryptGitHubToken,
  fetchGitHubFileText,
  listRemoteSyncTree,
  maskGitHubTokenHint,
  pushFilesAtomicallyToGitHub,
} from './githubClient.ts';

interface GitHubSyncConfigRow {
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

interface GitHubFileStateRow {
  scope_type: string;
  scope_id: string;
  file_path: string;
  entity_type: string;
  entity_id: string;
  last_synced_sha256: string;
  remote_blob_sha: string | null;
  updated_at: string;
}

export interface GitHubRouteDeps {
  scopeType: PlaybookScopeType;
  scopeId: string;
  legacyTeamKey: string;
  checkWriteAccess: () => PluginBackendAntwort | null;
  loadScopePlaybooks: () => Promise<PlaybookRecord[]>;
  loadScopePlays: () => Promise<PlayRecord[]>;
  loadScopeCustomFormations: () => Promise<FormationRecord[]>;
  newId: (prefix: string) => string;
  fetchImpl?: typeof fetch;
}

function mapConfigPublic(row: GitHubSyncConfigRow | null): GitHubSyncConfigPublic {
  if (!row) {
    return {
      configured: false,
      owner: '',
      repo: '',
      branch: 'main',
      basePath: '',
      hasToken: false,
      tokenHint: '',
      autoSync: false,
      lastSyncAt: null,
      lastCommitSha: null,
    };
  }
  return {
    configured: Boolean(row.owner && row.repo),
    owner: row.owner,
    repo: row.repo,
    branch: row.branch || 'main',
    basePath: row.base_path || '',
    hasToken: Boolean(row.token_encrypted),
    tokenHint: row.token_hint || '',
    autoSync: Boolean(row.auto_sync),
    lastSyncAt: row.last_sync_at ?? null,
    lastCommitSha: row.last_commit_sha ?? null,
  };
}

async function buildLocalSyncSnapshot(deps: GitHubRouteDeps): Promise<LocalSyncFile[]> {
  const [playbooks, plays, formations] = await Promise.all([
    deps.loadScopePlaybooks(),
    deps.loadScopePlays(),
    deps.loadScopeCustomFormations(),
  ]);
  const pbById = new Map(playbooks.map((pb) => [pb.id, pb]));
  const files: LocalSyncFile[] = [];

  for (const pb of playbooks) {
    const path = buildPlaybookStoragePath(pb);
    const content = serializePlaybookMetaJson(pb);
    files.push({
      path,
      entityType: 'playbook',
      entityId: pb.id,
      label: `Playbook: ${pb.name}`,
      content,
      sha256: await computeSha256Hex(content),
    });
  }

  for (const play of plays) {
    const pb = pbById.get(play.playbookId) ?? {
      id: play.playbookId,
      season: play.season || String(new Date().getFullYear()),
      name: 'playbook',
    };
    const path = play.storageKey || buildPlayStoragePath(pb, play);
    const content = serializePlayMarkdown(play);
    files.push({
      path,
      entityType: 'play',
      entityId: play.id,
      label: play.name,
      content,
      sha256: await computeSha256Hex(content),
    });
  }

  for (const form of formations) {
    if (form.isBuiltIn) continue;
    const path = form.storageKey || buildFormationStoragePath(form);
    const content = serializeFormationJson(form);
    files.push({
      path,
      entityType: 'formation',
      entityId: form.id,
      label: `Formation: ${form.name}`,
      content,
      sha256: await computeSha256Hex(content),
    });
  }

  return files;
}

async function loadTrackedStates(
  ctx: PluginBackendKontext,
  scopeType: PlaybookScopeType,
  scopeId: string
): Promise<TrackedSyncFileState[]> {
  const res = await ctx.db.query<GitHubFileStateRow>(
    `SELECT * FROM mod_playbook_github_file_state WHERE scope_type = $1 AND scope_id = $2`,
    [scopeType, scopeId]
  );
  return res.rows.map((r) => ({
    filePath: r.file_path,
    entityType:
      r.entity_type === 'formation' || r.entity_type === 'playbook' ? r.entity_type : 'play',
    entityId: r.entity_id,
    lastSyncedSha256: r.last_synced_sha256,
    remoteBlobSha: r.remote_blob_sha ?? null,
  }));
}

async function upsertTrackedState(
  ctx: PluginBackendKontext,
  params: {
    scopeType: PlaybookScopeType;
    scopeId: string;
    filePath: string;
    entityType: string;
    entityId: string;
    lastSyncedSha256: string;
    remoteBlobSha: string | null;
    now: string;
  }
): Promise<void> {
  await ctx.db.query(
    `INSERT INTO mod_playbook_github_file_state
      (scope_type, scope_id, file_path, entity_type, entity_id, last_synced_sha256, remote_blob_sha, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (scope_type, scope_id, file_path) DO UPDATE
       SET entity_type = EXCLUDED.entity_type,
           entity_id = EXCLUDED.entity_id,
           last_synced_sha256 = EXCLUDED.last_synced_sha256,
           remote_blob_sha = EXCLUDED.remote_blob_sha,
           updated_at = EXCLUDED.updated_at`,
    [
      params.scopeType,
      params.scopeId,
      params.filePath,
      params.entityType,
      params.entityId,
      params.lastSyncedSha256,
      params.remoteBlobSha,
      params.now,
    ]
  );
}

function unitForSide(side: 'offense' | 'defense' | 'special_teams'): PlayUnit {
  if (side === 'defense') return 'DEFENSE';
  if (side === 'special_teams') return 'SPECIAL_TEAMS';
  return 'OFFENSE';
}

export async function handleGitHubRoutes(
  req: PluginBackendAnfrage,
  ctx: PluginBackendKontext,
  path: string,
  deps: GitHubRouteDeps
): Promise<PluginBackendAntwort | null> {
  if (!path.startsWith('/github/')) return null;

  const method = req.method.toUpperCase();
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const { scopeType, scopeId, legacyTeamKey } = deps;

  // ------------------------------------------------------------------
  // 1. GET /github/public/browse — Öffentliches Repo / Base-Plays durchsuchen
  // ------------------------------------------------------------------
  if (method === 'GET' && path === '/github/public/browse') {
    const repoParam =
      typeof req.query.repo === 'string' && req.query.repo.trim()
        ? req.query.repo.trim()
        : `${DEFAULT_BASEPLAYS_REPO.owner}/${DEFAULT_BASEPLAYS_REPO.repo}`;
    const branchParam =
      typeof req.query.branch === 'string' && req.query.branch.trim()
        ? req.query.branch.trim()
        : DEFAULT_BASEPLAYS_REPO.branch;
    const basePathParam = typeof req.query.basePath === 'string' ? req.query.basePath : '';
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';

    try {
      const ref = parseGitHubRepoInput(repoParam, branchParam, basePathParam);
      const result = await browsePublicGitHubRepo(ref, {
        bypassCache,
        fetchImpl: deps.fetchImpl,
      });
      return { status: 200, body: result };
    } catch (err) {
      return {
        status: 400,
        body: { fehler: err instanceof Error ? err.message : 'GitHub-Repo konnte nicht gelesen werden.' },
      };
    }
  }

  // ------------------------------------------------------------------
  // 2. POST /github/public/import — Einzelne Base-Plays / Formationen importieren
  // ------------------------------------------------------------------
  if (method === 'POST' && path === '/github/public/import') {
    const denied = deps.checkWriteAccess();
    if (denied) return denied;

    const repoParam =
      typeof body.repo === 'string' && body.repo.trim()
        ? body.repo.trim()
        : `${DEFAULT_BASEPLAYS_REPO.owner}/${DEFAULT_BASEPLAYS_REPO.repo}`;
    const branchParam =
      typeof body.branch === 'string' && body.branch.trim()
        ? body.branch.trim()
        : DEFAULT_BASEPLAYS_REPO.branch;
    const basePathParam = typeof body.basePath === 'string' ? body.basePath : '';
    const targetPlaybookId =
      typeof body.targetPlaybookId === 'string' && body.targetPlaybookId.trim()
        ? body.targetPlaybookId.trim()
        : null;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0 || rawItems.length > 50) {
      return {
        status: 400,
        body: { fehler: 'Bitte zwischen 1 und 50 Elemente zum Importieren auswählen.' },
      };
    }

    let ref;
    try {
      ref = parseGitHubRepoInput(repoParam, branchParam, basePathParam);
    } catch (err) {
      return { status: 400, body: { fehler: err instanceof Error ? err.message : 'Ungültiges Repo.' } };
    }

    const playbooks = await deps.loadScopePlaybooks();
    let targetPb = targetPlaybookId
      ? playbooks.find((pb) => pb.id === targetPlaybookId) ?? null
      : null;

    const importedFormations: FormationRecord[] = [];
    const importedPlays: PlayRecord[] = [];
    const errors: string[] = [];
    const now = new Date().toISOString();

    for (const rawItem of rawItems) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as { kind?: unknown; path?: unknown };
      const relPath = typeof item.path === 'string' ? item.path.trim() : '';
      if (!isSafeRepoRelativePath(relPath)) {
        errors.push(`Ungültiger Pfad übersprungen: ${relPath}`);
        continue;
      }

      try {
        const fetched = await fetchGitHubFileText(ref, relPath, { fetchImpl: deps.fetchImpl });

        if (item.kind === 'formation' || relPath.endsWith('.formation.json')) {
          const parsedForm = parseFormationFileJson(fetched.content);
          if (!parsedForm) {
            errors.push(`Ungültige Formations-Datei: ${relPath}`);
            continue;
          }

          const existing = await ctx.db.query<{ id: string }>(
            `SELECT id FROM mod_playbook_formations
              WHERE scope_type = $1 AND scope_id = $2 AND format = $3 AND side = $4 AND LOWER(name) = LOWER($5)`,
            [scopeType, scopeId, parsedForm.format, parsedForm.side, parsedForm.name]
          );

          const formId = existing.rows[0]?.id ?? deps.newId('fm');
          const storageKey = buildFormationStoragePath({
            id: formId,
            format: parsedForm.format,
            side: parsedForm.side,
            name: parsedForm.name,
          });
          const record: FormationRecord = {
            id: formId,
            teamId: legacyTeamKey,
            scopeType,
            scopeId,
            name: parsedForm.name,
            format: parsedForm.format,
            side: parsedForm.side,
            players: parsedForm.players,
            isBuiltIn: false,
            storageKey,
            contentSha256: await computeSha256Hex(
              serializeFormationJson({
                id: formId,
                name: parsedForm.name,
                format: parsedForm.format,
                side: parsedForm.side,
                players: parsedForm.players,
                isBuiltIn: false,
                updatedAt: now,
              })
            ),
            createdBy: ctx.user.uuid,
            updatedAt: now,
          };

          if (existing.rows.length > 0) {
            await ctx.db.query(
              `UPDATE mod_playbook_formations
                  SET players_json = $1, storage_key = $2, content_sha256 = $3, updated_at = $4
                WHERE id = $5 AND scope_type = $6 AND scope_id = $7`,
              [
                JSON.stringify(record.players),
                record.storageKey,
                record.contentSha256,
                now,
                formId,
                scopeType,
                scopeId,
              ]
            );
          } else {
            await ctx.db.query(
              `INSERT INTO mod_playbook_formations
                (id, team_id, scope_type, scope_id, format, side, name, players_json, storage_key, content_sha256, created_by, created_at, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
              [
                formId,
                legacyTeamKey,
                scopeType,
                scopeId,
                record.format,
                record.side,
                record.name,
                JSON.stringify(record.players),
                record.storageKey,
                record.contentSha256,
                ctx.user.uuid,
                now,
                now,
              ]
            );
          }
          importedFormations.push(record);
        } else if (item.kind === 'play' || relPath.endsWith('.play.md')) {
          const parsedPlay = parsePlayMarkdown(fetched.content);
          if (!parsedPlay) {
            errors.push(`Ungültige .play.md-Datei: ${relPath}`);
            continue;
          }

          if (!targetPb) {
            const desiredUnit = unitForSide(parsedPlay.side);
            const fallbackPb = playbooks.find(
              (pb) => pb.format === parsedPlay.diagram.format && pb.unit === desiredUnit
            );
            if (fallbackPb) {
              targetPb = fallbackPb;
            } else {
              const newPbId = deps.newId('pb');
              const season = String(new Date().getFullYear());
              const pbName = `Base-Plays (${desiredUnit === 'SPECIAL_TEAMS' ? 'Special Teams' : desiredUnit === 'DEFENSE' ? 'Defense' : 'Offense'})`;
              const pbStorageKey = buildPlaybookStoragePath({ id: newPbId, season, name: pbName });
              await ctx.db.query(
                `INSERT INTO mod_playbook_playbooks
                  (id, team_id, scope_type, scope_id, season, name, format, unit, description, visibility, shared_with_json, owner_username, storage_key, created_by, created_at, updated_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'private', '[]', $10, $11, $12, $13, $14)`,
                [
                  newPbId,
                  legacyTeamKey,
                  scopeType,
                  scopeId,
                  season,
                  pbName,
                  parsedPlay.diagram.format,
                  desiredUnit,
                  `Importiert aus ${ref.owner}/${ref.repo}`,
                  ctx.user.benutzername,
                  pbStorageKey,
                  ctx.user.uuid,
                  now,
                  now,
                ]
              );
              targetPb = {
                id: newPbId,
                teamId: legacyTeamKey,
                scopeType,
                scopeId,
                season,
                name: pbName,
                format: parsedPlay.diagram.format,
                unit: desiredUnit,
                description: `Importiert aus ${ref.owner}/${ref.repo}`,
                visibility: 'private',
                sharedWith: [],
                ownerUsername: ctx.user.benutzername,
                storageKey: pbStorageKey,
                createdBy: ctx.user.uuid,
                createdAt: now,
                updatedAt: now,
              };
              playbooks.push(targetPb);
            }
          }

          const newPlayId = deps.newId('pl');
          const storageKey = buildPlayStoragePath(targetPb, { id: newPlayId, name: parsedPlay.name });
          const surfaceId =
            parsedPlay.surfaceId ||
            (parsedPlay.diagram.format === '9-man tackle'
              ? 'football-9'
              : parsedPlay.diagram.format === '5v5 flag'
                ? 'football-flag'
                : 'football-11');
          const md = serializePlayMarkdown({
            id: newPlayId,
            name: parsedPlay.name,
            season: targetPb.season,
            side: parsedPlay.side,
            formationName: parsedPlay.formationName,
            playType: parsedPlay.playType,
            ballHash: parsedPlay.ballHash,
            tags: parsedPlay.tags,
            diagram: parsedPlay.diagram,
            notes: parsedPlay.notes,
            assignments: parsedPlay.assignments,
            blocks: parsedPlay.blocks,
            surfaceId: parsedPlay.surfaceId,
          });
          const sha = await computeSha256Hex(md);

          await ctx.db.query(
            `INSERT INTO mod_playbook_plays
              (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
            [
              newPlayId,
              targetPb.id,
              legacyTeamKey,
              scopeType,
              scopeId,
              targetPb.season,
              parsedPlay.name,
              parsedPlay.side,
              parsedPlay.formationName,
              parsedPlay.playType ?? '',
              parsedPlay.ballHash,
              JSON.stringify(parsedPlay.tags),
              JSON.stringify(parsedPlay.diagram),
              parsedPlay.notes,
              JSON.stringify(parsedPlay.assignments),
              surfaceId,
              JSON.stringify(parsedPlay.blocks),
              md,
              storageKey,
              sha,
              ctx.user.uuid,
              now,
              now,
            ]
          );

          importedPlays.push({
            id: newPlayId,
            playbookId: targetPb.id,
            teamId: legacyTeamKey,
            scopeType,
            scopeId,
            season: targetPb.season,
            name: parsedPlay.name,
            side: parsedPlay.side,
            formationName: parsedPlay.formationName,
            playType: parsedPlay.playType,
            ballHash: parsedPlay.ballHash,
            tags: parsedPlay.tags,
            diagram: parsedPlay.diagram,
            notes: parsedPlay.notes,
            assignments: parsedPlay.assignments,
            ...(parsedPlay.blocks.length > 0 ? { blocks: parsedPlay.blocks } : {}),
            surfaceId,
            storageKey,
            contentSha256: sha,
            createdBy: ctx.user.uuid,
            createdAt: now,
            updatedAt: now,
          });
        }
      } catch (err) {
        errors.push(`${relPath}: ${err instanceof Error ? err.message : 'Import fehlgeschlagen'}`);
      }
    }

    return {
      status: 200,
      body: {
        importedFormations: importedFormations.length,
        importedPlays: importedPlays.length,
        targetPlaybookId: targetPb?.id ?? null,
        formations: importedFormations,
        plays: importedPlays,
        errors,
      },
    };
  }

  // ------------------------------------------------------------------
  // 3. GET / PUT / DELETE /github/config — Sync-Konfiguration pro Workspace
  // ------------------------------------------------------------------
  if (path === '/github/config') {
    if (method === 'GET') {
      const res = await ctx.db.query<GitHubSyncConfigRow>(
        `SELECT * FROM mod_playbook_github_sync WHERE scope_type = $1 AND scope_id = $2`,
        [scopeType, scopeId]
      );
      return { status: 200, body: { config: mapConfigPublic(res.rows[0] ?? null) } };
    }

    if (method === 'PUT') {
      const denied = deps.checkWriteAccess();
      if (denied) return denied;

      let ref;
      try {
        if (typeof body.repoInput === 'string' && body.repoInput.trim()) {
          ref = parseGitHubRepoInput(
            body.repoInput,
            typeof body.branch === 'string' ? body.branch : 'main',
            typeof body.basePath === 'string' ? body.basePath : ''
          );
        } else {
          ref = validateGitHubRepoRef({
            owner: String(body.owner ?? ''),
            repo: String(body.repo ?? ''),
            branch: typeof body.branch === 'string' ? body.branch : 'main',
            basePath: typeof body.basePath === 'string' ? body.basePath : '',
          });
        }
      } catch (err) {
        return {
          status: 400,
          body: { fehler: err instanceof Error ? err.message : 'Ungültige GitHub-Konfiguration.' },
        };
      }

      const existingRes = await ctx.db.query<GitHubSyncConfigRow>(
        `SELECT * FROM mod_playbook_github_sync WHERE scope_type = $1 AND scope_id = $2`,
        [scopeType, scopeId]
      );
      const existing = existingRes.rows[0] ?? null;

      const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
      const clearToken = body.clearToken === true;
      const tokenEncrypted = clearToken
        ? ''
        : rawToken
          ? encryptGitHubToken(rawToken)
          : existing?.token_encrypted ?? '';
      const tokenHint = clearToken
        ? ''
        : rawToken
          ? maskGitHubTokenHint(rawToken)
          : existing?.token_hint ?? '';
      const autoSync = Boolean(body.autoSync);
      const now = new Date().toISOString();

      await ctx.db.query(
        `INSERT INTO mod_playbook_github_sync
          (scope_type, scope_id, owner, repo, branch, base_path, token_encrypted, token_hint, auto_sync, last_sync_at, last_commit_sha, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (scope_type, scope_id) DO UPDATE
           SET owner = EXCLUDED.owner,
               repo = EXCLUDED.repo,
               branch = EXCLUDED.branch,
               base_path = EXCLUDED.base_path,
               token_encrypted = EXCLUDED.token_encrypted,
               token_hint = EXCLUDED.token_hint,
               auto_sync = EXCLUDED.auto_sync,
               updated_at = EXCLUDED.updated_at`,
        [
          scopeType,
          scopeId,
          ref.owner,
          ref.repo,
          ref.branch,
          ref.basePath,
          tokenEncrypted,
          tokenHint,
          autoSync,
          existing?.last_sync_at ?? null,
          existing?.last_commit_sha ?? null,
          now,
        ]
      );

      const saved = await ctx.db.query<GitHubSyncConfigRow>(
        `SELECT * FROM mod_playbook_github_sync WHERE scope_type = $1 AND scope_id = $2`,
        [scopeType, scopeId]
      );
      return { status: 200, body: { config: mapConfigPublic(saved.rows[0] ?? null) } };
    }

    if (method === 'DELETE') {
      const denied = deps.checkWriteAccess();
      if (denied) return denied;

      await ctx.db.query(
        `DELETE FROM mod_playbook_github_file_state WHERE scope_type = $1 AND scope_id = $2`,
        [scopeType, scopeId]
      );
      await ctx.db.query(
        `DELETE FROM mod_playbook_github_sync WHERE scope_type = $1 AND scope_id = $2`,
        [scopeType, scopeId]
      );
      return { status: 200, body: { geloescht: true } };
    }
  }

  // Ab hier: konfigurierte GitHub-Verbindung + Schreibrecht erforderlich
  if (
    (method === 'GET' && path === '/github/status') ||
    (method === 'POST' && (path === '/github/push' || path === '/github/pull'))
  ) {
    const denied = deps.checkWriteAccess();
    if (denied) return denied;

    const cfgRes = await ctx.db.query<GitHubSyncConfigRow>(
      `SELECT * FROM mod_playbook_github_sync WHERE scope_type = $1 AND scope_id = $2`,
      [scopeType, scopeId]
    );
    const cfgRow = cfgRes.rows[0];
    if (!cfgRow || !cfgRow.owner || !cfgRow.repo) {
      return { status: 400, body: { fehler: 'Kein GitHub-Repository für diesen Workspace konfiguriert.' } };
    }
    const token = decryptGitHubToken(cfgRow.token_encrypted);
    if (!token) {
      return {
        status: 400,
        body: { fehler: 'Kein gültiges GitHub Personal Access Token hinterlegt. Bitte Token neu speichern.' },
      };
    }

    const ref = validateGitHubRepoRef({
      owner: cfgRow.owner,
      repo: cfgRow.repo,
      branch: cfgRow.branch,
      basePath: cfgRow.base_path,
    });

    const [localFiles, trackedState] = await Promise.all([
      buildLocalSyncSnapshot(deps),
      loadTrackedStates(ctx, scopeType, scopeId),
    ]);

    let remoteInfo;
    try {
      remoteInfo = await listRemoteSyncTree(ref, token, deps.fetchImpl);
    } catch (err) {
      return {
        status: 502,
        body: { fehler: err instanceof Error ? err.message : 'GitHub-Verbindung fehlgeschlagen.' },
      };
    }

    // Remote-SHA256 für Dateien ohne bekannte Blob-SHA nachladen (verhindert Schein-Konflikte nach Erstverbindung)
    const trackedByPath = new Map(trackedState.map((t) => [t.filePath, t]));
    const localByPath = new Map(localFiles.map((f) => [f.path, f]));
    const enrichedRemote: RemoteSyncFile[] = [];
    for (const rf of remoteInfo.files) {
      const tracked = trackedByPath.get(rf.path);
      const local = localByPath.get(rf.path);
      if (tracked && tracked.remoteBlobSha === rf.blobSha) {
        enrichedRemote.push({ ...rf, sha256: tracked.lastSyncedSha256 });
      } else if (local && (rf.path.endsWith('.play.md') || rf.path.endsWith('.formation.json') || rf.path.endsWith('playbook.json'))) {
        try {
          const fetched = await fetchGitHubFileText(ref, rf.path, {
            token,
            fetchImpl: deps.fetchImpl,
          });
          enrichedRemote.push({ ...rf, sha256: fetched.sha256 });
        } catch {
          enrichedRemote.push(rf);
        }
      } else {
        enrichedRemote.push(rf);
      }
    }

    const plan = computeThreeWaySyncPlan({
      localFiles,
      remoteFiles: enrichedRemote,
      trackedState,
    });

    // ------------------------------------------------------------------
    // 4. GET /github/status — 3-Wege-Diff & Konfliktstatus
    // ------------------------------------------------------------------
    if (method === 'GET' && path === '/github/status') {
      return {
        status: 200,
        body: {
          config: mapConfigPublic(cfgRow),
          headCommitSha: remoteInfo.headCommitSha,
          plan,
        },
      };
    }

    // ------------------------------------------------------------------
    // 5. POST /github/push — Atomarer 1-Commit-Push geänderter Dateien
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/github/push') {
      const message =
        typeof body.message === 'string' && body.message.trim()
          ? body.message.trim()
          : 'chore(playbook): Playbooks aus SidelineOS synchronisiert';
      const keepLocalSet = new Set(
        Array.isArray(body.resolveKeepLocalPaths)
          ? body.resolveKeepLocalPaths.filter((p): p is string => typeof p === 'string')
          : []
      );
      const selectedPathSet =
        Array.isArray(body.paths) && body.paths.length > 0
          ? new Set(body.paths.filter((p): p is string => typeof p === 'string'))
          : null;

      const candidatePaths = [
        ...plan.toPush.map((i) => i.path),
        ...plan.conflicts.filter((c) => keepLocalSet.has(c.path)).map((c) => c.path),
      ].filter((p) => (!selectedPathSet ? true : selectedPathSet.has(p)));

      const filesToCommit = candidatePaths
        .map((p) => localByPath.get(p))
        .filter((f): f is LocalSyncFile => Boolean(f));

      if (filesToCommit.length === 0) {
        return {
          status: 200,
          body: {
            pushed: 0,
            commitSha: remoteInfo.headCommitSha,
            message: 'Alle ausgewählten Dateien sind bereits synchron.',
          },
        };
      }

      try {
        const pushRes = await pushFilesAtomicallyToGitHub({
          ref,
          token,
          message,
          files: filesToCommit.map((f) => ({ path: f.path, content: f.content })),
          fetchImpl: deps.fetchImpl,
        });

        const now = new Date().toISOString();
        for (const f of filesToCommit) {
          await upsertTrackedState(ctx, {
            scopeType,
            scopeId,
            filePath: f.path,
            entityType: f.entityType,
            entityId: f.entityId,
            lastSyncedSha256: f.sha256,
            remoteBlobSha: pushRes.updatedBlobShas[f.path] ?? null,
            now,
          });
        }
        await ctx.db.query(
          `UPDATE mod_playbook_github_sync
              SET last_sync_at = $1, last_commit_sha = $2, updated_at = $3
            WHERE scope_type = $4 AND scope_id = $5`,
          [now, pushRes.commitSha, now, scopeType, scopeId]
        );

        return {
          status: 200,
          body: {
            pushed: pushRes.fileCount,
            commitSha: pushRes.commitSha,
            syncedAt: now,
          },
        };
      } catch (err) {
        return {
          status: 502,
          body: { fehler: err instanceof Error ? err.message : 'GitHub-Push fehlgeschlagen.' },
        };
      }
    }

    // ------------------------------------------------------------------
    // 6. POST /github/pull — Pull-Sync & Konfliktbehandlung
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/github/pull') {
      const resolutions = (
        body.resolutions && typeof body.resolutions === 'object' ? body.resolutions : {}
      ) as Record<string, ConflictResolutionStrategy>;
      const defaultPlaybookId =
        typeof body.defaultPlaybookId === 'string' && body.defaultPlaybookId.trim()
          ? body.defaultPlaybookId.trim()
          : null;

      const itemsToPull: Array<{
        path: string;
        entityId?: string;
        remoteBlobSha?: string;
        strategy: ConflictResolutionStrategy;
      }> = [];

      for (const item of plan.toPull) {
        itemsToPull.push({
          path: item.path,
          entityId: item.entityId,
          remoteBlobSha: item.remoteBlobSha,
          strategy: 'take_remote',
        });
      }
      for (const conflict of plan.conflicts) {
        const strat = resolutions[conflict.path];
        if (strat === 'take_remote' || strat === 'duplicate') {
          itemsToPull.push({
            path: conflict.path,
            entityId: conflict.entityId,
            remoteBlobSha: conflict.remoteBlobSha,
            strategy: strat,
          });
        }
      }

      const playbooks = await deps.loadScopePlaybooks();
      const now = new Date().toISOString();
      let pulledPlays = 0;
      let pulledFormations = 0;
      const errors: string[] = [];

      for (const item of itemsToPull) {
        try {
          const fetched = await fetchGitHubFileText(ref, item.path, {
            token,
            fetchImpl: deps.fetchImpl,
          });

          if (item.path.endsWith('.formation.json')) {
            const parsedForm = parseFormationFileJson(fetched.content);
            if (!parsedForm) {
              errors.push(`Ungültige Formation übersprungen: ${item.path}`);
              continue;
            }
            const name =
              item.strategy === 'duplicate' ? `${parsedForm.name} (GitHub)` : parsedForm.name;
            const formId =
              item.strategy === 'take_remote' && item.entityId
                ? item.entityId
                : deps.newId('fm');
            const storageKey =
              item.strategy === 'duplicate'
                ? buildFormationStoragePath({
                    id: formId,
                    format: parsedForm.format,
                    side: parsedForm.side,
                    name,
                  })
                : item.path;

            if (item.strategy === 'take_remote' && item.entityId) {
              await ctx.db.query(
                `UPDATE mod_playbook_formations
                    SET name = $1, format = $2, side = $3, players_json = $4, storage_key = $5, content_sha256 = $6, updated_at = $7
                  WHERE id = $8 AND scope_type = $9 AND scope_id = $10`,
                [
                  name,
                  parsedForm.format,
                  parsedForm.side,
                  JSON.stringify(parsedForm.players),
                  storageKey,
                  fetched.sha256,
                  now,
                  formId,
                  scopeType,
                  scopeId,
                ]
              );
            } else {
              await ctx.db.query(
                `INSERT INTO mod_playbook_formations
                  (id, team_id, scope_type, scope_id, format, side, name, players_json, storage_key, content_sha256, created_by, created_at, updated_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
                [
                  formId,
                  legacyTeamKey,
                  scopeType,
                  scopeId,
                  parsedForm.format,
                  parsedForm.side,
                  name,
                  JSON.stringify(parsedForm.players),
                  storageKey,
                  fetched.sha256,
                  ctx.user.uuid,
                  now,
                  now,
                ]
              );
            }
            if (item.strategy === 'take_remote') {
              await upsertTrackedState(ctx, {
                scopeType,
                scopeId,
                filePath: item.path,
                entityType: 'formation',
                entityId: formId,
                lastSyncedSha256: fetched.sha256,
                remoteBlobSha: fetched.blobSha ?? item.remoteBlobSha ?? null,
                now,
              });
            }
            pulledFormations += 1;
          } else if (item.path.endsWith('.play.md')) {
            const parsedPlay = parsePlayMarkdown(fetched.content);
            if (!parsedPlay) {
              errors.push(`Ungültige .play.md übersprungen: ${item.path}`);
              continue;
            }

            const pullSurfaceId =
              parsedPlay.surfaceId ||
              (parsedPlay.diagram.format === '9-man tackle'
                ? 'football-9'
                : parsedPlay.diagram.format === '5v5 flag'
                  ? 'football-flag'
                  : 'football-11');

            if (item.strategy === 'take_remote' && item.entityId) {
              await ctx.db.query(
                `UPDATE mod_playbook_plays
                    SET name = $1, side = $2, formation_name = $3, play_type = $4, ball_hash = $5,
                        tags_json = $6, diagram_json = $7, notes = $8, assignments_json = $9,
                        surface_id = $10, blocks_json = $11, document_md = $12,
                        storage_key = $13, content_sha256 = $14, updated_at = $15
                  WHERE id = $16 AND scope_type = $17 AND scope_id = $18`,
                [
                  parsedPlay.name,
                  parsedPlay.side,
                  parsedPlay.formationName,
                  parsedPlay.playType ?? '',
                  parsedPlay.ballHash,
                  JSON.stringify(parsedPlay.tags),
                  JSON.stringify(parsedPlay.diagram),
                  parsedPlay.notes,
                  JSON.stringify(parsedPlay.assignments),
                  pullSurfaceId,
                  JSON.stringify(parsedPlay.blocks),
                  fetched.content,
                  item.path,
                  fetched.sha256,
                  now,
                  item.entityId,
                  scopeType,
                  scopeId,
                ]
              );
              await upsertTrackedState(ctx, {
                scopeType,
                scopeId,
                filePath: item.path,
                entityType: 'play',
                entityId: item.entityId,
                lastSyncedSha256: fetched.sha256,
                remoteBlobSha: fetched.blobSha ?? item.remoteBlobSha ?? null,
                now,
              });
            } else {
              let targetPb =
                (defaultPlaybookId ? playbooks.find((pb) => pb.id === defaultPlaybookId) : null) ??
                playbooks.find(
                  (pb) =>
                    pb.format === parsedPlay.diagram.format &&
                    pb.unit === unitForSide(parsedPlay.side)
                ) ??
                playbooks[0] ??
                null;

              if (!targetPb) {
                const newPbId = deps.newId('pb');
                const season = parsedPlay.season || String(new Date().getFullYear());
                const pbName = `GitHub Sync (${ref.repo})`;
                const pbUnit = unitForSide(parsedPlay.side);
                const pbKey = buildPlaybookStoragePath({ id: newPbId, season, name: pbName });
                await ctx.db.query(
                  `INSERT INTO mod_playbook_playbooks
                    (id, team_id, scope_type, scope_id, season, name, format, unit, description, visibility, shared_with_json, owner_username, storage_key, created_by, created_at, updated_at)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'private', '[]', $10, $11, $12, $13, $14)`,
                  [
                    newPbId,
                    legacyTeamKey,
                    scopeType,
                    scopeId,
                    season,
                    pbName,
                    parsedPlay.diagram.format,
                    pbUnit,
                    `Synchronisiert aus ${ref.owner}/${ref.repo}`,
                    ctx.user.benutzername,
                    pbKey,
                    ctx.user.uuid,
                    now,
                    now,
                  ]
                );
                targetPb = {
                  id: newPbId,
                  teamId: legacyTeamKey,
                  scopeType,
                  scopeId,
                  season,
                  name: pbName,
                  format: parsedPlay.diagram.format,
                  unit: pbUnit,
                  description: `Synchronisiert aus ${ref.owner}/${ref.repo}`,
                  visibility: 'private',
                  sharedWith: [],
                  ownerUsername: ctx.user.benutzername,
                  storageKey: pbKey,
                  createdBy: ctx.user.uuid,
                  createdAt: now,
                  updatedAt: now,
                };
                playbooks.push(targetPb);
              }

              const newPlayId = deps.newId('pl');
              const playName =
                item.strategy === 'duplicate' ? `${parsedPlay.name} (GitHub)` : parsedPlay.name;
              const storageKey =
                item.strategy === 'duplicate'
                  ? buildPlayStoragePath(targetPb, { id: newPlayId, name: playName })
                  : item.path;

              await ctx.db.query(
                `INSERT INTO mod_playbook_plays
                  (id, playbook_id, team_id, scope_type, scope_id, season, name, side, formation_name, play_type, ball_hash, tags_json, diagram_json, notes, assignments_json, surface_id, blocks_json, document_md, storage_key, content_sha256, created_by, created_at, updated_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
                [
                  newPlayId,
                  targetPb.id,
                  legacyTeamKey,
                  scopeType,
                  scopeId,
                  targetPb.season,
                  playName,
                  parsedPlay.side,
                  parsedPlay.formationName,
                  parsedPlay.playType ?? '',
                  parsedPlay.ballHash,
                  JSON.stringify(parsedPlay.tags),
                  JSON.stringify(parsedPlay.diagram),
                  parsedPlay.notes,
                  JSON.stringify(parsedPlay.assignments),
                  pullSurfaceId,
                  JSON.stringify(parsedPlay.blocks),
                  fetched.content,
                  storageKey,
                  fetched.sha256,
                  ctx.user.uuid,
                  now,
                  now,
                ]
              );

              if (item.strategy === 'take_remote') {
                await upsertTrackedState(ctx, {
                  scopeType,
                  scopeId,
                  filePath: item.path,
                  entityType: 'play',
                  entityId: newPlayId,
                  lastSyncedSha256: fetched.sha256,
                  remoteBlobSha: fetched.blobSha ?? item.remoteBlobSha ?? null,
                  now,
                });
              }
            }
            pulledPlays += 1;
          }
        } catch (err) {
          errors.push(`${item.path}: ${err instanceof Error ? err.message : 'Pull fehlgeschlagen'}`);
        }
      }

      await ctx.db.query(
        `UPDATE mod_playbook_github_sync
            SET last_sync_at = $1, last_commit_sha = $2, updated_at = $3
          WHERE scope_type = $4 AND scope_id = $5`,
        [now, remoteInfo.headCommitSha, now, scopeType, scopeId]
      );

      return {
        status: 200,
        body: {
          pulledPlays,
          pulledFormations,
          headCommitSha: remoteInfo.headCommitSha,
          errors,
        },
      };
    }
  }

  return null;
}
