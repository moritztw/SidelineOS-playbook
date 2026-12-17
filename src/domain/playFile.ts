/**
 * Kanonisches, menschen- und maschinenlesbares Dateiformat (.play.md) für einzelne Plays
 * sowie Git-Repository-kompatible Storage-Pfadkonventionen für den internen SidelineOS-Storage.
 *
 * Aufbau einer `.play.md`-Datei:
 * 1. YAML-Frontmatter mit Metadaten (`schema: sidelineos-play/v1`, Name, Saison, Formation, Tags, …)
 * 2. Menschenlesbare Markdown-Sektionen (`# Titel`, `## Coaching Notes`, `## Assignments`)
 * 3. Deterministischer ```play-diagram``` JSON-Codeblock für verlustfreies Maschinen-Parsing & Git-Diffs
 */

import { renderBlocksToMarkdown, sanitizeBlocks } from './blocks.ts';
import { isValidFormat } from './formations.ts';
import { sanitizeDiagram } from './share.ts';
import { parseTags } from './tags.ts';
import {
  PLAY_FILE_SCHEMA,
  PLAY_FILE_SCHEMA_V2,
  type BallHash,
  type BoardBlock,
  type FormationRecord,
  type PlayAssignment,
  type PlayDiagram,
  type PlayFormatKey,
  type PlayRecord,
  type PlaySide,
  type PlaybookRecord,
} from './types.ts';

const MAX_PLAY_FILE_BYTES = 256 * 1024;
const VALID_SIDES = new Set<PlaySide>(['offense', 'defense', 'special_teams']);
const VALID_HASHES = new Set<BallHash>(['left', 'middle', 'right']);
const SUPPORTED_SCHEMAS = new Set<string>([PLAY_FILE_SCHEMA, PLAY_FILE_SCHEMA_V2]);

export function slugifySegment(raw: string, fallback = 'item'): string {
  const slug = raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || fallback;
}

function shortId(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toLowerCase();
  return clean || '00000000';
}

/** Git-kompatibler Pfad für eine Playbook-Metadatendatei im Team-Storage. */
export function buildPlaybookStoragePath(playbook: Pick<PlaybookRecord, 'id' | 'season' | 'name'>): string {
  const season = slugifySegment(playbook.season || '2026', '2026');
  const pbFolder = `${slugifySegment(playbook.name, 'playbook')}__${shortId(playbook.id)}`;
  return `${season}/${pbFolder}/playbook.json`;
}

/** Git-kompatibler Pfad für eine einzelne `.play.md`-Datei im Team-Storage. */
export function buildPlayStoragePath(
  playbook: Pick<PlaybookRecord, 'id' | 'season' | 'name'>,
  play: Pick<PlayRecord, 'id' | 'name'>
): string {
  const season = slugifySegment(playbook.season || '2026', '2026');
  const pbFolder = `${slugifySegment(playbook.name, 'playbook')}__${shortId(playbook.id)}`;
  const playFile = `${slugifySegment(play.name, 'play')}__${shortId(play.id)}.play.md`;
  return `${season}/${pbFolder}/plays/${playFile}`;
}

/** Git-kompatibler Pfad für eine benutzerdefinierte Formation im Team-Storage. */
export function buildFormationStoragePath(
  formation: Pick<FormationRecord, 'id' | 'format' | 'side' | 'name'>
): string {
  const fmt = slugifySegment(formation.format, '11-man-tackle');
  const nameSlug = `${slugifySegment(formation.name, 'formation')}__${shortId(formation.id)}`;
  return `formations/${fmt}/${formation.side}/${nameSlug}.formation.json`;
}

/** Deterministisches JSON für `playbook.json` im Storage. */
export function serializePlaybookMetaJson(playbook: PlaybookRecord): string {
  return (
    JSON.stringify(
      {
        schema: 'sidelineos-playbook/v1',
        id: playbook.id,
        season: playbook.season,
        name: playbook.name,
        format: playbook.format,
        unit: playbook.unit,
        description: playbook.description,
        updatedAt: playbook.updatedAt,
      },
      null,
      2
    ) + '\n'
  );
}

/** Deterministisches JSON für benutzerdefinierte Formationen im Storage. */
export function serializeFormationJson(formation: FormationRecord): string {
  return (
    JSON.stringify(
      {
        schema: 'sidelineos-formation/v1',
        id: formation.id,
        format: formation.format,
        side: formation.side,
        name: formation.name,
        players: formation.players,
        updatedAt: formation.updatedAt ?? new Date().toISOString(),
      },
      null,
      2
    ) + '\n'
  );
}

function yamlQuote(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ').trim();
  if (/^[a-zA-Z0-9._/@ -]+$/.test(clean) && !/^(true|false|null|\d+(\.\d+)?)$/i.test(clean) && clean.length > 0) {
    return clean;
  }
  return JSON.stringify(clean);
}

/**
 * Serialisiert ein Play in das kanonische `.play.md`-Format (Markdown + YAML-Frontmatter + JSON-Diagramm).
 * Schreibt `sidelineos-play/v2` sobald erweiterte Features (Textmodule oder Surface) genutzt werden,
 * und bleibt für klassische Plays 100 % abwärtskompatibel zu `sidelineos-play/v1`.
 */
export function serializePlayMarkdown(play: {
  id: string;
  name: string;
  season: string;
  side: PlaySide;
  formationName: string;
  playType?: string;
  ballHash: BallHash;
  tags: string[];
  diagram: PlayDiagram;
  notes: string;
  assignments: PlayAssignment[];
  blocks?: BoardBlock[];
  surfaceId?: string;
}): string {
  const cleanBlocks = sanitizeBlocks(play.blocks ?? []);
  const hasExtendedBlocks = cleanBlocks.length > 0;
  const customSurface =
    typeof play.surfaceId === 'string' && play.surfaceId.trim().length > 0
      ? play.surfaceId.trim().slice(0, 48)
      : undefined;
  const hasAnnotations = Boolean(play.diagram.annotations && play.diagram.annotations.length > 0);
  const useV2 = hasExtendedBlocks || Boolean(customSurface) || hasAnnotations;

  const lines: string[] = [
    '---',
    `schema: ${useV2 ? PLAY_FILE_SCHEMA_V2 : PLAY_FILE_SCHEMA}`,
    `id: ${yamlQuote(play.id)}`,
    `name: ${yamlQuote(play.name)}`,
    `season: ${JSON.stringify(play.season)}`,
    `side: ${play.side}`,
    `format: ${yamlQuote(play.diagram.format)}`,
    ...(customSurface ? [`surface: ${yamlQuote(customSurface)}`] : []),
    `formation: ${yamlQuote(play.formationName)}`,
    `playType: ${yamlQuote(play.playType ?? '')}`,
    `ballHash: ${play.ballHash}`,
  ];

  if (play.tags.length > 0) {
    lines.push('tags:');
    for (const tag of play.tags) {
      lines.push(`  - ${yamlQuote(tag)}`);
    }
  } else {
    lines.push('tags: []');
  }

  lines.push('---', '', `# ${play.name.replace(/\r?\n/g, ' ').trim()}`, '');

  lines.push('## Coaching Notes');
  lines.push(play.notes.trim() ? play.notes.trim() : '_Keine Notizen hinterlegt._');
  lines.push('');

  lines.push('## Assignments');
  const nonEmptyAssignments = play.assignments.filter((a) => a.text.trim().length > 0);
  if (nonEmptyAssignments.length > 0) {
    for (const a of nonEmptyAssignments) {
      const safePos = a.position.replace(/\r?\n/g, ' ').trim();
      const safeId = a.playerId.replace(/\r?\n/g, ' ').trim();
      const safeText = a.text.replace(/\r?\n/g, ' ').trim();
      lines.push(`- **${safePos}** (\`${safeId}\`): ${safeText}`);
    }
  } else {
    lines.push('_Keine individuellen Assignments hinterlegt._');
  }

  const blockMdLines = renderBlocksToMarkdown(cleanBlocks);
  if (blockMdLines.length > 0) {
    lines.push('', '## Text Modules', '', ...blockMdLines);
  }

  lines.push('', '```play-diagram', JSON.stringify(play.diagram, null, 2), '```');

  if (hasExtendedBlocks) {
    lines.push('', '```play-blocks', JSON.stringify(cleanBlocks, null, 2), '```');
  }

  lines.push('');
  return lines.join('\n');
}

export interface ParsedPlayMarkdown {
  schemaVersion: 1 | 2;
  name: string;
  season?: string;
  side: PlaySide;
  format: PlayFormatKey;
  surfaceId?: string;
  formationName: string;
  playType: string;
  ballHash: BallHash;
  tags: string[];
  notes: string;
  assignments: PlayAssignment[];
  blocks: BoardBlock[];
  diagram: PlayDiagram;
}

function parseYamlValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      return typeof parsed === 'string' ? parsed : trimmed;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Parst und validiert eine `.play.md`-Datei zurück in strukturierte Play-Daten.
 */
export function parsePlayMarkdown(
  rawMarkdown: string,
  fallbackFormat: PlayFormatKey = '11-man tackle'
): ParsedPlayMarkdown {
  if (typeof rawMarkdown !== 'string' || rawMarkdown.trim().length === 0) {
    throw new Error('Die .play.md-Datei ist leer.');
  }
  if (rawMarkdown.length > MAX_PLAY_FILE_BYTES) {
    throw new Error('Die .play.md-Datei überschreitet das Limit von 256 KB.');
  }
  if (rawMarkdown.includes('excalidraw-onload-script')) {
    throw new Error('Die Datei enthält nicht erlaubte Skript-Inhalte.');
  }

  const normalized = rawMarkdown.replace(/\r\n/g, '\n');

  // 1. YAML-Frontmatter parsen
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!fmMatch) {
    throw new Error('Ungültige .play.md-Datei: YAML-Frontmatter fehlt.');
  }

  const meta: Record<string, string> = {};
  const tagsList: string[] = [];
  let inTagsList = false;

  for (const line of fmMatch[1].split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (inTagsList && trimmed.startsWith('- ')) {
      tagsList.push(parseYamlValue(trimmed.slice(2)));
      continue;
    }
    inTagsList = false;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    const val = trimmed.slice(colonIdx + 1).trim();
    if (key === 'tags') {
      if (val === '' || val === '[]') {
        inTagsList = val === '';
      } else if (val.startsWith('[') && val.endsWith(']')) {
        val
          .slice(1, -1)
          .split(',')
          .map((s) => parseYamlValue(s))
          .filter(Boolean)
          .forEach((tg) => tagsList.push(tg));
      } else {
        tagsList.push(...parseTags(parseYamlValue(val)));
      }
      continue;
    }
    meta[key] = parseYamlValue(val);
  }

  if (meta.schema && !SUPPORTED_SCHEMAS.has(meta.schema)) {
    throw new Error(`Nicht unterstütztes Play-Dateischema: "${meta.schema}".`);
  }
  const schemaVersion: 1 | 2 = meta.schema === PLAY_FILE_SCHEMA_V2 ? 2 : 1;

  const body = normalized.slice(fmMatch[0].length);

  // 2. Diagramm-JSON-Block extrahieren
  const diagramMatch = body.match(/```play-diagram\s*\n([\s\S]*?)\n```/);
  if (!diagramMatch) {
    throw new Error('Ungültige .play.md-Datei: ```play-diagram```-Block fehlt.');
  }

  let rawDiagram: unknown;
  try {
    rawDiagram = JSON.parse(diagramMatch[1]);
  } catch {
    throw new Error('Ungültiges JSON im ```play-diagram```-Block.');
  }

  const format: PlayFormatKey = isValidFormat(meta.format) ? meta.format : fallbackFormat;
  const diagram = sanitizeDiagram(rawDiagram, format);
  if (!diagram) {
    throw new Error('Diagrammdaten in der .play.md-Datei sind ungültig.');
  }

  // 3. Optionale Textmodule (sidelineos-play/v2) extrahieren
  let blocks: BoardBlock[] = [];
  const blocksMatch = body.match(/```play-blocks\s*\n([\s\S]*?)\n```/);
  if (blocksMatch) {
    try {
      blocks = sanitizeBlocks(JSON.parse(blocksMatch[1]));
    } catch {
      throw new Error('Ungültiges JSON im ```play-blocks```-Block.');
    }
  }

  // 4. Coaching Notes extrahieren
  const notesMatch = body.match(/## Coaching Notes\n([\s\S]*?)(?=\n## |\n```play-diagram|$)/);
  const rawNotes = notesMatch ? notesMatch[1].trim() : '';
  const notes =
    rawNotes === '_Keine Notizen hinterlegt._' ? '' : rawNotes.slice(0, 2000);

  // 5. Assignments extrahieren
  const assignments: PlayAssignment[] = [];
  const assignMatch = body.match(/## Assignments\n([\s\S]*?)(?=\n## |\n```play-diagram|$)/);
  if (assignMatch) {
    for (const line of assignMatch[1].split('\n')) {
      const m = line.match(/^\s*-\s+\*\*(.+?)\*\*(?:\s*\(`([^`]+)`\))?:\s*(.+)$/);
      if (!m) continue;
      const position = m[1].trim().slice(0, 32);
      const explicitId = m[2]?.trim().slice(0, 32);
      const text = m[3].trim().slice(0, 240);
      const matchedPlayer =
        diagram.players.find((p) => (explicitId ? p.id === explicitId : p.assignmentKey === position)) ??
        diagram.players.find((p) => p.label === position);
      assignments.push({
        playerId: explicitId || matchedPlayer?.id || slugifySegment(position, 'p'),
        position,
        text,
      });
    }
  }

  // 6. Metadaten validieren
  const h1Match = body.match(/^#\s+(.+)$/m);
  const name = (meta.name || h1Match?.[1] || 'Importiertes Play').trim().slice(0, 100);
  const side: PlaySide = VALID_SIDES.has(meta.side as PlaySide)
    ? (meta.side as PlaySide)
    : diagram.primarySide;
  const ballHash: BallHash = VALID_HASHES.has(meta.ballHash as BallHash)
    ? (meta.ballHash as BallHash)
    : diagram.ballHash;
  const formationName = (meta.formation || 'Custom').trim().slice(0, 80);
  const playType = (meta.playType || '').trim().slice(0, 40);
  const surfaceId = meta.surface ? meta.surface.trim().slice(0, 48) : diagram.surfaceId;
  const tags = parseTags(tagsList.join(','));
  const finalDiagram = surfaceId && !diagram.surfaceId ? { ...diagram, surfaceId } : diagram;

  return {
    schemaVersion,
    name,
    ...(meta.season ? { season: meta.season.slice(0, 20) } : {}),
    side,
    format: finalDiagram.format,
    ...(surfaceId ? { surfaceId } : {}),
    formationName,
    playType,
    ballHash,
    tags,
    notes,
    assignments,
    blocks,
    diagram: finalDiagram,
  };
}

/**
 * Berechnet SHA-256 als 64-stelligen Hex-String in Node 22 und modernen Browsern.
 */
export async function computeSha256Hex(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  if (globalThis.crypto?.subtle) {
    const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministischer Fallback falls WebCrypto in sehr eingeschränkter Umgebung fehlt
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < bytes.length; i += 1) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  ).padEnd(64, '0');
}
