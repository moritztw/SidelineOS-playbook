-- Migration 006: Persönliche Play-Ansichtshistorie für das Preset `last-viewed-play`
-- Strikte Trennung nach user_uuid & Scope (Datenschutz: ausschließlich viewer-Bezugskontext).

CREATE TABLE IF NOT EXISTS mod_playbook_play_views (
  user_uuid  TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_id   TEXT NOT NULL,
  play_id    TEXT NOT NULL REFERENCES mod_playbook_plays(id) ON DELETE CASCADE,
  viewed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_uuid, scope_type, scope_id, play_id)
);

CREATE INDEX IF NOT EXISTS idx_playbook_play_views_user_scope
  ON mod_playbook_play_views (user_uuid, scope_type, scope_id, viewed_at DESC);
