import { formatBlocksPlainText } from './blocks.ts';
import { FORMATS, formatYardLineLabel, resolveLosYardLine } from './formations.ts';
import { playTypeLabel } from './playTypes.ts';
import { tagLabel } from './tags.ts';
import type { PlayRecord, PlaybookRecord } from './types.ts';

export type ExportVisualStyle = 'field' | 'print';
export type ExportScopeMode = 'play' | 'playbook';

export interface PlayExportDataRecord extends Record<string, unknown> {
  playName: string;
  playbookName: string;
  teamName: string;
  season: string;
  format: string;
  formationName: string;
  formationTag: string;
  playType: string;
  side: string;
  unit: string;
  ballHash: string;
  losYardLine: string;
  fieldZone: string;
  tags: string;
  coachingPoints: string;
  notes: string;
  textModules: string;
  assignments: string[][];
  assignmentsText: string;
  diagramImage?: string;
}

export interface PlaybookExportRuntimeInfo {
  scopeType: 'user' | 'space';
  scopeId: string;
  spaceId?: string | null;
  isArchived?: boolean;
  isLocked?: boolean;
}

export interface PlaybookExportContext {
  mode: ExportScopeMode;
  style: ExportVisualStyle;
  playbook: PlaybookRecord | null;
  plays: PlayRecord[];
  teamName: string;
  season: string;
  locale: 'de' | 'en';
  runtime: PlaybookExportRuntimeInfo;
  renderSvg: (play: PlayRecord, style?: ExportVisualStyle) => Promise<string>;
  renderPngDataUrl: (play: PlayRecord, style?: ExportVisualStyle) => Promise<string>;
  renderPngBlob: (play: PlayRecord, style?: ExportVisualStyle) => Promise<Blob>;
  buildExportRecord: (play: PlayRecord, diagramImage?: string) => PlayExportDataRecord;
}

/**
 * Offenes Provider-Interface für integrierte Exporte und externe SidelineOS-Plugins
 * (z. B. pdfme-Templates, Social-Media-Plugin, Messenger-Teilen).
 */
export interface PlaybookExportProvider {
  id: string;
  label: string;
  description?: string;
  badge?: string;
  scopes: ExportScopeMode[];
  category?: 'builtin' | 'plugin';
  isAvailable?: (runtime: PlaybookExportRuntimeInfo) => Promise<boolean> | boolean;
  execute: (ctx: PlaybookExportContext) => Promise<void | { message?: string }>;
}

const GLOBAL_EXPORTER_KEY = '__SIDELINEOS_PLAYBOOK_EXPORTERS__';
const localProviders = new Map<string, PlaybookExportProvider>();

function readGlobalExporters(): PlaybookExportProvider[] {
  const host = globalThis as Record<string, unknown>;
  const raw = host[GLOBAL_EXPORTER_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is PlaybookExportProvider =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as PlaybookExportProvider).id === 'string' &&
      typeof (item as PlaybookExportProvider).label === 'string' &&
      Array.isArray((item as PlaybookExportProvider).scopes) &&
      typeof (item as PlaybookExportProvider).execute === 'function'
  );
}

/**
 * Registriert einen zusätzlichen Export-Provider (auch von externen Plugins nutzbar).
 * Gibt eine Cleanup-Funktion zum Deregistrieren zurück.
 */
export function registerPlaybookExportProvider(provider: PlaybookExportProvider): () => void {
  localProviders.set(provider.id, provider);
  return () => {
    if (localProviders.get(provider.id) === provider) {
      localProviders.delete(provider.id);
    }
  };
}

/**
 * Liefert alle registrierten externen Export-Provider (lokal + globaler Browser-Hook).
 */
export function listRegisteredExportProviders(mode?: ExportScopeMode): PlaybookExportProvider[] {
  const merged = new Map<string, PlaybookExportProvider>();
  for (const p of readGlobalExporters()) {
    merged.set(p.id, p);
  }
  for (const [id, p] of localProviders.entries()) {
    merged.set(id, p);
  }
  const all = Array.from(merged.values());
  return mode ? all.filter((p) => p.scopes.includes(mode)) : all;
}

/** Bereinigt beliebige Namen zu sicheren Dateinamen ohne Pfadtrenner. */
export function slugifyExportFilename(input: string, fallback = 'playbook'): string {
  const cleaned = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

/** Formatiert die Routen-/Aktionsbeschreibung eines Spielers konsistent für Druck & Export. */
export function formatPlayerActionSummary(
  play: PlayRecord,
  playerId: string
): string {
  const player = play.diagram.players.find((p) => p.id === playerId);
  if (!player) return '—';
  const parts: string[] = [];
  if (player.preSnapMotion?.name) {
    parts.push(player.preSnapMotion.name);
  }
  if (player.route) {
    if (player.route.kind === 'man') {
      const tag = player.route.manTag ?? 'MAN';
      const target = player.route.targetPlayerId
        ? play.diagram.players.find((p) => p.id === player.route?.targetPlayerId)
        : null;
      parts.push(target ? `${tag} → ${target.label}` : player.route.name ?? tag);
    } else if (player.route.name) {
      parts.push(
        player.route.depthYards !== undefined
          ? `${player.route.name} (${player.route.depthYards} yd)`
          : player.route.name
      );
    }
  }
  return parts.join(' → ') || '—';
}

/**
 * Baut den 1:1-Datensatz eines Plays für pdfme-Templates und fremde Export-Plugins.
 * Enthält Tabellen-Array (2D) für `@pdfme/schemas/table` sowie Text-Fallbacks.
 */
export function buildPlayExportRecord(params: {
  play: PlayRecord;
  playbook: PlaybookRecord | null;
  teamName: string;
  season: string;
  locale?: 'de' | 'en';
  diagramImage?: string;
}): PlayExportDataRecord {
  const { play, playbook, teamName, season, locale = 'de', diagramImage } = params;
  const formatDef = FORMATS[play.diagram.format] ?? FORMATS['11-man tackle'];
  const primaryPlayers = play.diagram.players.filter((p) => p.side === play.diagram.primarySide);

  const assignmentRows: string[][] = primaryPlayers.map((player) => {
    const entry = play.assignments.find((a) => a.playerId === player.id);
    const action = formatPlayerActionSummary(play, player.id);
    return [player.assignmentKey, action, entry?.text?.trim() || '—'];
  });

  const assignmentsText = assignmentRows
    .map(([pos, action, text]) => `${pos}: ${action}${text !== '—' ? ` — ${text}` : ''}`)
    .join('\n');

  const losYard = resolveLosYardLine(play.diagram);
  const losLabel = formatYardLineLabel(losYard, formatDef.fieldLengthYards, locale);
  const typeText = playTypeLabel(play.playType, locale);
  const formationTagParts = [formatDef.labelDe, play.formationName];
  if (typeText) formationTagParts.push(typeText);

  const hashLabels: Record<string, string> =
    locale === 'en'
      ? { left: 'Left Hash', middle: 'Middle', right: 'Right Hash' }
      : { left: 'Linker Hash', middle: 'Mitte', right: 'Rechter Hash' };

  const sideLabels: Record<string, string> = {
    offense: 'Offense',
    defense: 'Defense',
    special_teams: 'Special Teams',
  };

  const zoneLabels: Record<string, string> = {
    open: locale === 'en' ? 'Open Field' : 'Offenes Feld',
    redzone: 'Redzone',
    goalline: 'Goalline',
  };

  const textModules = formatBlocksPlainText(play.blocks);
  const record: PlayExportDataRecord = {
    playName: play.name,
    playbookName: playbook?.name ?? 'Playbook',
    teamName,
    season,
    format: formatDef.labelDe,
    formationName: play.formationName,
    formationTag: formationTagParts.join(' · '),
    playType: typeText || '',
    side: sideLabels[play.side] ?? play.side,
    unit: playbook?.unit ?? play.side.toUpperCase(),
    ballHash: hashLabels[play.ballHash] ?? play.ballHash,
    losYardLine: losLabel,
    fieldZone: zoneLabels[play.diagram.fieldZone ?? 'open'] ?? 'Open Field',
    tags: play.tags.map(tagLabel).join(', '),
    coachingPoints: play.notes || textModules,
    notes: play.notes || '',
    textModules,
    assignments: assignmentRows,
    assignmentsText,
  };

  if (diagramImage) {
    record.diagramImage = diagramImage;
  }
  return record;
}

/** Baut ein Einzel-Play-JSON-Exportobjekt mit Metadaten. */
export function buildSinglePlayJsonPayload(params: {
  play: PlayRecord;
  playbook: PlaybookRecord | null;
  teamName: string;
  season: string;
}): string {
  return JSON.stringify(
    {
      schemaVersion: 2,
      kind: 'sidelineos-play',
      exportedAt: new Date().toISOString(),
      teamName: params.teamName,
      season: params.season,
      playbook: params.playbook
        ? {
            id: params.playbook.id,
            name: params.playbook.name,
            format: params.playbook.format,
            unit: params.playbook.unit,
            season: params.playbook.season,
          }
        : null,
      play: params.play,
    },
    null,
    2
  );
}

// ---------------------------------------------------------------------------
// Minimaler Zero-Dependency Store-ZIP-Builder (Method 0, IEEE-CRC32, UTF-8)
// ---------------------------------------------------------------------------

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

/**
 * Erzeugt eine standardkonforme, unkomprimierte `.zip`-Datei (Store-Verfahren)
 * ohne externe Bibliotheken — ideal für Multi-Play SVG/PNG-Exporte.
 */
export function buildStoreZip(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const safeName = entry.name.replace(/^\/+/, '').replace(/\.\.\//g, '');
    const nameBytes = encoder.encode(safeName);
    const checksum = crc32(entry.data);
    const size = entry.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed: 2.0
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression: Store (0)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, entry.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // Store
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + size;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}
