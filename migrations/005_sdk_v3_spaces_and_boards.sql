-- SidelineOS Playbook Plugin – SDK v3.0 Unified Space Model, Multi-Sport-Boards & generische Entity-Anhänge
-- Additiv & idempotent für PGlite / PostgreSQL.
-- WICHTIG: Migrationen 001–004 bleiben byte-identisch (Core-SHA-256-Checksummenprüfung).

-- 1. Verlustfreie Umschreibung bestehender Club-/Team-Scopes auf 'space'
--    (Core-Migration 004 übernimmt club.id & team.id 1:1 als space.id)
UPDATE mod_playbook_playbooks
   SET scope_type = 'space'
 WHERE scope_type IN ('club', 'team');

UPDATE mod_playbook_formations
   SET scope_type = 'space'
 WHERE scope_type IN ('club', 'team');

UPDATE mod_playbook_plays
   SET scope_type = 'space'
 WHERE scope_type IN ('club', 'team');

UPDATE mod_playbook_github_sync
   SET scope_type = 'space'
 WHERE scope_type IN ('club', 'team');

UPDATE mod_playbook_github_file_state
   SET scope_type = 'space'
 WHERE scope_type IN ('club', 'team');

-- 2. Erweiterung für Playbooks / Drillbooks / Taktikbücher & Sportarten-Packs
ALTER TABLE mod_playbook_playbooks
  ADD COLUMN IF NOT EXISTS book_type TEXT NOT NULL DEFAULT 'playbook',
  ADD COLUMN IF NOT EXISTS sport TEXT NOT NULL DEFAULT 'football',
  ADD COLUMN IF NOT EXISTS default_surface TEXT NOT NULL DEFAULT 'football-11';

-- 3. Erweiterung für DB-First-Dokumentenspeicherung (.play.md v2), Surfaces & Text-Module
ALTER TABLE mod_playbook_plays
  ADD COLUMN IF NOT EXISTS surface_id TEXT NOT NULL DEFAULT 'football-11',
  ADD COLUMN IF NOT EXISTS blocks_json TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS document_md TEXT;

-- 4. Universelle n:m-Anhänge an beliebige SidelineOS-Entitäten (sideline://...)
--    Inkl. Snapshot-Titel & Löschzeitstempel, damit gelöschte Boards/Playbooks
--    als „Gelöscht“ markiert sichtbar bleiben und nie ins Leere laufen.
CREATE TABLE IF NOT EXISTS mod_playbook_attachments (
  id TEXT PRIMARY KEY,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('user', 'space')),
  scope_id TEXT NOT NULL,
  target_uri TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_label TEXT NOT NULL DEFAULT '',
  item_type TEXT NOT NULL CHECK (item_type IN ('playbook', 'play')),
  item_id TEXT NOT NULL,
  item_title_snapshot TEXT NOT NULL DEFAULT '',
  item_deleted_at TIMESTAMPTZ,
  sort_order INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scope_type, scope_id, target_uri, item_type, item_id)
);

CREATE INDEX IF NOT EXISTS idx_playbook_attachments_target
  ON mod_playbook_attachments (scope_type, scope_id, target_uri, sort_order);

CREATE INDEX IF NOT EXISTS idx_playbook_attachments_item
  ON mod_playbook_attachments (item_type, item_id);
