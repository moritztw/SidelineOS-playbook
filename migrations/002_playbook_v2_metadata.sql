-- SidelineOS Playbook Plugin v2.0 – Additive Erweiterung für Play-Types & dateibasierte Storage-Synchronisation (.play.md)
-- Hinweis: 001_playbook_init.sql bleibt unverändert, um Prüfsummen-Konflikte bei bestehenden Installationen auszuschließen.

ALTER TABLE mod_playbook_plays
  ADD COLUMN IF NOT EXISTS play_type TEXT NOT NULL DEFAULT '';

ALTER TABLE mod_playbook_plays
  ADD COLUMN IF NOT EXISTS storage_key TEXT;

ALTER TABLE mod_playbook_plays
  ADD COLUMN IF NOT EXISTS content_sha256 TEXT;

ALTER TABLE mod_playbook_plays
  ADD COLUMN IF NOT EXISTS storage_synced_at TIMESTAMPTZ;

ALTER TABLE mod_playbook_playbooks
  ADD COLUMN IF NOT EXISTS storage_key TEXT;

ALTER TABLE mod_playbook_playbooks
  ADD COLUMN IF NOT EXISTS content_sha256 TEXT;

ALTER TABLE mod_playbook_formations
  ADD COLUMN IF NOT EXISTS storage_key TEXT;

ALTER TABLE mod_playbook_formations
  ADD COLUMN IF NOT EXISTS content_sha256 TEXT;
