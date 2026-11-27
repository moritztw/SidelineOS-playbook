-- SidelineOS Playbook Plugin – Initialschema (PostgreSQL / PGlite)
-- Wird von SidelineOS-Core isoliert im Schema "plugin_playbook" ausgeführt.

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
