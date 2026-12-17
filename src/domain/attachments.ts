import type { BookType, PlaybookScopeType, SportId } from './types.ts';

export type AttachmentItemType = 'playbook' | 'play';

export interface PlaybookAttachmentRecord {
  id: string;
  scopeType: PlaybookScopeType;
  scopeId: string;
  targetUri: string;
  targetType: string;
  targetLabel: string;
  itemType: AttachmentItemType;
  itemId: string;
  /** Aktueller Titel (oder eingefrorener Snapshot-Titel bei gelöschtem Element) */
  title: string;
  /** Eingefrorener Titel zum Zeitpunkt des Verknüpfens / der letzten Umbenennung */
  titleSnapshot: string;
  /** true, sobald das verknüpfte Playbook oder Board gelöscht wurde (kein toter Link!) */
  isDeleted: boolean;
  deletedAt: string | null;
  sortOrder: number;
  note: string;
  /** Klickbare Sideline-URI für aktive Elemente; null bei gelöschten Elementen */
  uri: string | null;
  bookType?: BookType;
  sport?: SportId;
  surfaceId?: string;
  formationName?: string;
  playbookId?: string;
  playbookName?: string;
  playCount?: number;
  createdBy: string;
  createdAt: string;
}

export interface AttachmentRowInput {
  id: string;
  scope_type: string;
  scope_id: string;
  target_uri: string;
  target_type: string;
  target_label: string;
  item_type: string;
  item_id: string;
  item_title_snapshot: string;
  item_deleted_at: string | null;
  sort_order: number;
  note: string;
  created_by: string;
  created_at: string;
}

export interface AttachmentLiveItemMeta {
  name: string;
  bookType?: BookType;
  sport?: SportId;
  surfaceId?: string;
  formationName?: string;
  playbookId?: string;
  playbookName?: string;
  playCount?: number;
}

const TARGET_URI_REGEX = /^sideline:\/\/[a-z0-9][a-z0-9._-]{0,48}\/[a-zA-Z0-9._:/-]{1,180}$/;

/**
 * Validiert generische Sideline-Ziel-URIs streng (z. B. `sideline://calendar/event/evt_1`).
 * Verhindert unsichere Protokolle (`javascript:`, `data:`), Pfad-Traversal (`..`) und Steuerzeichen.
 */
export function normalizeTargetUri(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 14 || trimmed.length > 240) return null;
  if (trimmed.includes('..') || trimmed.includes('\\') || /[\s\u0000-\u001f]/.test(trimmed)) {
    return null;
  }
  if (!TARGET_URI_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function isValidTargetUri(raw: unknown): boolean {
  return normalizeTargetUri(raw) !== null;
}

/**
 * Leitet den kanonischen `target_type` aus einer `sideline://plugin/kind/id`-URI ab,
 * falls kein expliziter Typ übergeben wurde.
 */
export function deriveTargetTypeFromUri(targetUri: string, explicitType?: unknown): string {
  if (typeof explicitType === 'string') {
    const clean = explicitType.trim().slice(0, 64);
    if (/^[a-z0-9][a-z0-9:._-]{1,63}$/i.test(clean)) {
      return clean;
    }
  }
  const withoutScheme = targetUri.replace(/^sideline:\/\//, '');
  const parts = withoutScheme.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}:${parts[1]}`.slice(0, 64);
  }
  return (parts[0] || 'entity').slice(0, 64);
}

export function buildPlaybookEntityUri(itemType: AttachmentItemType, itemId: string): string {
  const safeId = encodeURIComponent(itemId.trim());
  return itemType === 'playbook'
    ? `sideline://playbook/book/${safeId}`
    : `sideline://playbook/play/${safeId}`;
}

/**
 * Parst Deep-Links aus Sideline-URIs (`sideline://playbook/book/:id`, `sideline://playbook/play/:id`),
 * View-Parametern (`editor?playId=...`, `playbooks?bookId=...`) oder Query-Strings.
 */
export function parsePlaybookDeepLink(raw: string | null | undefined): {
  playbookId?: string;
  playId?: string;
} {
  if (!raw || typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  const uriMatch = trimmed.match(/^sideline:\/\/playbook\/(book|play)\/([^/?#]+)$/);
  if (uriMatch) {
    const id = decodeURIComponent(uriMatch[2]).trim();
    if (!id) return {};
    return uriMatch[1] === 'book' ? { playbookId: id } : { playId: id };
  }

  const qIdx = trimmed.indexOf('?');
  const queryStr = qIdx >= 0 ? trimmed.slice(qIdx + 1) : trimmed.includes('=') ? trimmed : '';
  if (!queryStr) return {};

  try {
    const params = new URLSearchParams(queryStr);
    const bookId = (params.get('bookId') || params.get('playbookId') || '').trim();
    const playId = (params.get('playId') || '').trim();
    return {
      ...(bookId ? { playbookId: bookId } : {}),
      ...(playId ? { playId } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * Löst eine DB-Attachment-Zeile inkl. Tombstone-Logik für gelöschte Playbooks/Boards auf.
 * Gelöschte Elemente bleiben stets sichtbar (`isDeleted: true`, Snapshot-Titel erhalten, `uri: null`).
 */
export function resolveAttachmentRecord(
  row: AttachmentRowInput,
  liveItem: AttachmentLiveItemMeta | null | undefined
): PlaybookAttachmentRecord {
  const itemType: AttachmentItemType = row.item_type === 'playbook' ? 'playbook' : 'play';
  const scopeType: PlaybookScopeType = row.scope_type === 'user' ? 'user' : 'space';
  const isDeleted = Boolean(row.item_deleted_at) || !liveItem;
  const fallbackTitle = itemType === 'playbook' ? 'Gelöschtes Buch' : 'Gelöschtes Board';
  const titleSnapshot = (row.item_title_snapshot || '').trim() || liveItem?.name || fallbackTitle;
  const title = isDeleted ? titleSnapshot : liveItem!.name || titleSnapshot;

  return {
    id: row.id,
    scopeType,
    scopeId: row.scope_id,
    targetUri: row.target_uri,
    targetType: row.target_type,
    targetLabel: row.target_label ?? '',
    itemType,
    itemId: row.item_id,
    title,
    titleSnapshot,
    isDeleted,
    deletedAt: row.item_deleted_at ?? null,
    sortOrder: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : 0,
    note: row.note ?? '',
    uri: isDeleted ? null : buildPlaybookEntityUri(itemType, row.item_id),
    ...(liveItem && !isDeleted
      ? {
          bookType: liveItem.bookType,
          sport: liveItem.sport,
          surfaceId: liveItem.surfaceId,
          formationName: liveItem.formationName,
          playbookId: liveItem.playbookId,
          playbookName: liveItem.playbookName,
          playCount: liveItem.playCount,
        }
      : {}),
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export function sanitizeAttachmentItemType(raw: unknown): AttachmentItemType | null {
  return raw === 'playbook' || raw === 'play' ? raw : null;
}
