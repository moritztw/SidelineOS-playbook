import type {
  EntityPresetSubjectMode,
  EntitySummaryField,
  ResolvedEntitySummary,
} from '@sidelineos/plugin-sdk';
import { resolveSurface } from './sportPacks.ts';
import type { PlayRecord, PlaybookRecord } from './types.ts';

export const PLAYBOOK_PLUGIN_ID = 'playbook';
export const PLAY_DIAGRAM_SCHEMA = 'sideline.play-diagram.v1';
export const PLAYBOOK_SUMMARY_SCHEMA = 'sideline.playbook-summary.v1';
export const PRESET_LATEST_PLAY = 'latest-play';
export const PRESET_LAST_VIEWED_PLAY = 'last-viewed-play';

export type PlaybookEntityType = 'play' | 'playbook' | 'preset';

export interface ParsedPlaybookEntityUri {
  originInstance?: string;
  pluginId: 'playbook';
  entityType: PlaybookEntityType;
  id: string;
}

const VALID_ENTITY_TYPES = new Set<PlaybookEntityType>(['play', 'playbook', 'preset']);
const LATEST_PLAY_SUBJECT_MODES = new Set<EntityPresetSubjectMode>([
  'space',
  'viewer',
  'pin_creator',
  'member',
]);

/**
 * Baut eine kanonische Sideline-URI für Playbook-Entities & -Presets:
 * - `sideline://playbook/play/<id>`
 * - `sideline://playbook/playbook/<id>`
 * - `sideline://playbook/preset/<presetId>`
 */
export function buildPlaybookEntityUri(entityType: PlaybookEntityType, id: string): string {
  const safeId = encodeURIComponent(id.trim());
  return `sideline://${PLAYBOOK_PLUGIN_ID}/${entityType}/${safeId}`;
}

/**
 * Parst lokale und föderierte Sideline-URIs des Playbook-Plugins:
 * - `sideline://playbook/<type>/<id>`
 * - `sideline://@<originInstance>/playbook/<type>/<id>`
 */
export function parsePlaybookEntityUri(raw: unknown): ParsedPlaybookEntityUri | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 16 || trimmed.length > 260) return null;
  if (trimmed.includes('..') || trimmed.includes('\\') || /[\s\u0000-\u001f]/.test(trimmed)) {
    return null;
  }

  const match = trimmed.match(
    /^sideline:\/\/(?:@([a-z0-9.-]{1,120})\/)?playbook\/(play|playbook|preset)\/([^/?#]+)$/i
  );
  if (!match) return null;

  const entityType = match[2].toLowerCase() as PlaybookEntityType;
  if (!VALID_ENTITY_TYPES.has(entityType)) return null;

  let id: string;
  try {
    id = decodeURIComponent(match[3]).trim();
  } catch {
    return null;
  }
  if (!id || id.length > 120 || id.includes('/')) return null;

  return {
    ...(match[1] ? { originInstance: match[1].toLowerCase() } : {}),
    pluginId: 'playbook',
    entityType,
    id,
  };
}

/**
 * Parst Deep-Links aus Sideline-URIs (`sideline://playbook/playbook/:id`, `sideline://playbook/play/:id`),
 * View-Parametern (`editor?playId=...`, `playbooks?bookId=...`) oder Query-Strings.
 */
export function parsePlaybookDeepLink(raw: string | null | undefined): {
  playbookId?: string;
  playId?: string;
} {
  if (!raw || typeof raw !== 'string') return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  const parsedUri = parsePlaybookEntityUri(trimmed);
  if (parsedUri) {
    if (parsedUri.entityType === 'playbook') return { playbookId: parsedUri.id };
    if (parsedUri.entityType === 'play') return { playId: parsedUri.id };
    return {};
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
 * Erzwingt serverseitig die Datenschutzregel für Preset-Bezugskontexte:
 * - `last-viewed-play` ist IMMER strikt auf `'viewer'` begrenzt.
 * - `latest-play` erlaubt `'space' | 'viewer' | 'pin_creator' | 'member'` (Default: `'space'`).
 */
export function resolveEffectivePresetSubjectMode(
  presetId: string,
  requested?: unknown
): EntityPresetSubjectMode {
  if (presetId === PRESET_LAST_VIEWED_PLAY) {
    return 'viewer';
  }
  if (
    typeof requested === 'string' &&
    LATEST_PLAY_SUBJECT_MODES.has(requested as EntityPresetSubjectMode)
  ) {
    return requested as EntityPresetSubjectMode;
  }
  return 'space';
}

export function bookTypeLabel(bookType: PlaybookRecord['bookType']): string {
  if (bookType === 'drillbook') return 'Drillbook';
  if (bookType === 'tactics') return 'Taktik';
  return 'Playbook';
}

/**
 * Erzeugt eine mobile-fähige `ResolvedEntitySummary` (inkl. max. 6 `summaryFields`) für ein Play.
 */
export function buildPlaySummary(
  play: PlayRecord,
  playbook?: PlaybookRecord | null,
  options?: {
    uri?: string;
    entityType?: string;
    id?: string;
    subjectMode?: EntityPresetSubjectMode;
    resolvedTargetUri?: string;
    spaceName?: string;
  }
): ResolvedEntitySummary {
  const surface = resolveSurface(play.surfaceId ?? play.diagram.surfaceId, play.diagram.format);
  const routesCount = play.diagram.players.filter((p) => Boolean(p.route)).length;
  const fields: EntitySummaryField[] = [];

  if (playbook?.name) {
    fields.push({ label: 'Playbook', value: playbook.name });
  }
  if (play.formationName) {
    fields.push({ label: 'Formation', value: play.formationName });
  }
  if (play.playType) {
    fields.push({ label: 'Typ', value: play.playType });
  }
  fields.push({ label: 'Spielfeld', value: surface.labelDe });
  fields.push({
    label: 'Diagramm',
    value: `${play.diagram.players.length} Spieler · ${routesCount} Routen`,
  });
  if (play.tags.length > 0) {
    fields.push({ label: 'Tags', value: play.tags.slice(0, 3).join(', ') });
  }

  const subtitleParts = [
    playbook?.name,
    play.formationName || surface.labelDe,
    options?.spaceName,
  ].filter(Boolean);

  return {
    uri: options?.uri ?? buildPlaybookEntityUri('play', play.id),
    pluginId: PLAYBOOK_PLUGIN_ID,
    entityType: options?.entityType ?? 'play',
    id: options?.id ?? play.id,
    accessible: true,
    title: play.name,
    subtitle: subtitleParts.join(' · ') || undefined,
    badge: play.playType || (playbook ? bookTypeLabel(playbook.bookType) : 'Play'),
    icon: 'book-open',
    summaryFields: fields.slice(0, 6),
    ...(options?.resolvedTargetUri ? { resolvedTargetUri: options.resolvedTargetUri } : {}),
    ...(options?.subjectMode ? { subjectMode: options.subjectMode } : {}),
    updatedAt: play.updatedAt,
  };
}

/**
 * Erzeugt eine mobile-fähige `ResolvedEntitySummary` (inkl. max. 6 `summaryFields`) für ein Playbook.
 */
export function buildPlaybookSummary(
  playbook: PlaybookRecord,
  options?: {
    uri?: string;
    playCount?: number;
    spaceName?: string;
  }
): ResolvedEntitySummary {
  const count = options?.playCount ?? playbook.playCount ?? 0;
  const typeLbl = bookTypeLabel(playbook.bookType);
  const fields: EntitySummaryField[] = [
    { label: 'Typ', value: typeLbl },
    { label: 'Saison', value: playbook.season },
    { label: 'Unit', value: playbook.unit },
    { label: 'Inhalte', value: `${count} ${count === 1 ? 'Board' : 'Boards'}` },
    { label: 'Format', value: playbook.format },
  ];
  if (options?.spaceName) {
    fields.push({ label: 'Bereich', value: options.spaceName });
  }

  const subtitle = [options?.spaceName, playbook.season, playbook.unit, `${count} Boards`]
    .filter(Boolean)
    .join(' · ');

  return {
    uri: options?.uri ?? buildPlaybookEntityUri('playbook', playbook.id),
    pluginId: PLAYBOOK_PLUGIN_ID,
    entityType: 'playbook',
    id: playbook.id,
    accessible: true,
    title: playbook.name,
    subtitle: subtitle || undefined,
    badge: typeLbl,
    icon: 'layers',
    summaryFields: fields.slice(0, 6),
    updatedAt: playbook.updatedAt,
  };
}

/**
 * Zero-Leak-Summary für gesperrte (`FORBIDDEN`) oder fehlende (`NOT_FOUND`) Entities.
 * Gibt niemals vertrauliche Titel, Beschreibungen oder Metadaten preis.
 */
export function buildUnavailableSummary(
  req: { uri: string; entityType: string; id: string },
  reason: 'FORBIDDEN' | 'NOT_FOUND' | 'UNAVAILABLE'
): ResolvedEntitySummary {
  return {
    uri: req.uri,
    pluginId: PLAYBOOK_PLUGIN_ID,
    entityType: req.entityType,
    id: req.id,
    accessible: false,
    title: reason === 'FORBIDDEN' ? 'Geschützter Inhalt' : 'Inhalt nicht gefunden',
    icon: 'book-open',
    unavailableReason: reason,
  };
}

/**
 * Freundlicher Leerzustand für Presets, wenn im Bezugskontext noch kein passendes Play existiert.
 */
export function buildEmptyPresetSummary(
  presetId: string,
  uri: string,
  subjectMode: EntityPresetSubjectMode
): ResolvedEntitySummary {
  const isLastViewed = presetId === PRESET_LAST_VIEWED_PLAY;
  return {
    uri,
    pluginId: PLAYBOOK_PLUGIN_ID,
    entityType: 'preset',
    id: presetId,
    accessible: true,
    title: isLastViewed ? 'Zuletzt angesehenes Play' : 'Neuestes Play',
    subtitle: isLastViewed
      ? 'Du hast in diesem Bereich noch kein Play geöffnet.'
      : 'In diesem Bezugskontext existiert noch kein Play.',
    badge: 'Playbook',
    icon: isLastViewed ? 'clock' : 'book-open',
    subjectMode,
    summaryFields: [],
  };
}

/**
 * Strukturierter Daten-Export (`sideline.play-diagram.v1`) für Analyse-Plugins wie `SidelineOS-stats`.
 */
export function exportPlayDiagramData(
  play: PlayRecord,
  playbook?: PlaybookRecord | null
): Record<string, unknown> {
  const surface = resolveSurface(play.surfaceId ?? play.diagram.surfaceId, play.diagram.format);
  return {
    schema: PLAY_DIAGRAM_SCHEMA,
    uri: buildPlaybookEntityUri('play', play.id),
    id: play.id,
    playbookId: play.playbookId,
    playbookName: playbook?.name ?? null,
    bookType: playbook?.bookType ?? 'playbook',
    sport: playbook?.sport ?? 'football',
    unit: playbook?.unit ?? null,
    season: play.season,
    name: play.name,
    side: play.side,
    formationName: play.formationName,
    playType: play.playType ?? '',
    ballHash: play.ballHash,
    surfaceId: surface.id,
    tags: play.tags,
    playerCount: play.diagram.players.length,
    routeCount: play.diagram.players.filter((p) => Boolean(p.route)).length,
    diagram: play.diagram,
    assignments: play.assignments,
    notes: play.notes,
    updatedAt: play.updatedAt,
  };
}

/**
 * Strukturierter Daten-Export (`sideline.playbook-summary.v1`) für Analyse- & Reporting-Plugins.
 */
export function exportPlaybookSummaryData(
  playbook: PlaybookRecord,
  plays: readonly PlayRecord[]
): Record<string, unknown> {
  const formations = Array.from(
    new Set(plays.map((p) => p.formationName).filter((f) => Boolean(f && f.trim())))
  );
  const playTypes = Array.from(
    new Set(plays.map((p) => p.playType ?? '').filter((t) => Boolean(t && t.trim())))
  );
  return {
    schema: PLAYBOOK_SUMMARY_SCHEMA,
    uri: buildPlaybookEntityUri('playbook', playbook.id),
    id: playbook.id,
    name: playbook.name,
    bookType: playbook.bookType,
    sport: playbook.sport,
    format: playbook.format,
    unit: playbook.unit,
    season: playbook.season,
    description: playbook.description,
    playCount: plays.length,
    formations,
    playTypes,
    plays: plays.map((p) => ({
      id: p.id,
      uri: buildPlaybookEntityUri('play', p.id),
      name: p.name,
      side: p.side,
      formationName: p.formationName,
      playType: p.playType ?? '',
      tags: p.tags,
      updatedAt: p.updatedAt,
    })),
    updatedAt: playbook.updatedAt,
  };
}
