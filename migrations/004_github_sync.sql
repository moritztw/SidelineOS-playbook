-- SidelineOS Playbook Plugin – GitHub-Synchronisation & 3-Wege-Konflikterkennung (Issue #16)
-- Additiv & idempotent für PGlite / PostgreSQL.

CREATE TABLE IF NOT EXISTS mod_playbook_github_sync (
  scope_type TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  owner TEXT NOT NULL,
  repo TEXT NOT NULL,
  branch TEXT NOT NULL DEFAULT 'main',
  base_path TEXT NOT NULL DEFAULT '',
  token_encrypted TEXT NOT NULL DEFAULT '',
  token_hint TEXT NOT NULL DEFAULT '',
  auto_sync BOOLEAN NOT NULL DEFAULT FALSE,
  last_sync_at TIMESTAMPTZ,
  last_commit_sha TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_type, scope_id)
);

CREATE TABLE IF NOT EXISTS mod_playbook_github_file_state (
  scope_type TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  last_synced_sha256 TEXT NOT NULL,
  remote_blob_sha TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_type, scope_id, file_path)
);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_github_file_state_entity
  ON mod_playbook_github_file_state (scope_type, scope_id, entity_type, entity_id);
