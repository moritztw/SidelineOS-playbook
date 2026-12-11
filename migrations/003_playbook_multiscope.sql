-- SidelineOS Playbook Plugin – Multi-Scope (user/team/club), Klonen & Profil-Freigabe (Issue #17)
-- Additiv & idempotent für PGlite / PostgreSQL.

ALTER TABLE mod_playbook_playbooks
  ADD COLUMN IF NOT EXISTS scope_type TEXT NOT NULL DEFAULT 'team',
  ADD COLUMN IF NOT EXISTS scope_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private',
  ADD COLUMN IF NOT EXISTS shared_with_json TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS cloned_from_id TEXT,
  ADD COLUMN IF NOT EXISTS owner_username TEXT NOT NULL DEFAULT '';

ALTER TABLE mod_playbook_formations
  ADD COLUMN IF NOT EXISTS scope_type TEXT NOT NULL DEFAULT 'team',
  ADD COLUMN IF NOT EXISTS scope_id TEXT NOT NULL DEFAULT '';

ALTER TABLE mod_playbook_plays
  ADD COLUMN IF NOT EXISTS scope_type TEXT NOT NULL DEFAULT 'team',
  ADD COLUMN IF NOT EXISTS scope_id TEXT NOT NULL DEFAULT '';

-- Bestehende Team-Datensätze sauber auf scope_type = 'team' & scope_id = team_id zurückfüllen
UPDATE mod_playbook_playbooks
   SET scope_type = 'team', scope_id = team_id
 WHERE scope_id = '';

UPDATE mod_playbook_formations
   SET scope_type = 'team', scope_id = team_id
 WHERE scope_id = '';

UPDATE mod_playbook_plays
   SET scope_type = 'team', scope_id = team_id
 WHERE scope_id = '';

CREATE INDEX IF NOT EXISTS idx_mod_playbook_playbooks_scope_season
  ON mod_playbook_playbooks (scope_type, scope_id, season);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_playbooks_profile_visibility
  ON mod_playbook_playbooks (scope_type, visibility, owner_username);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_formations_scope
  ON mod_playbook_formations (scope_type, scope_id, format, side);

CREATE INDEX IF NOT EXISTS idx_mod_playbook_plays_scope_playbook
  ON mod_playbook_plays (scope_type, scope_id, playbook_id);
