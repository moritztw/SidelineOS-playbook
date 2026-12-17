/**
 * Modulare Text-Blöcke für Boards/Plays im `Text`-Tab (SDK v3.0 / sidelineos-play/v2).
 * Jede Zeichnung kann beliebig viele Textmodule enthalten:
 * - `assignments`: Live-Assignments (synchronisiert mit den Spieler-Symbolen auf dem Feld)
 * - `richtext`: Freitextfeld (Coaching-Notizen, Progression, Variationen)
 * - `table`: Bearbeitbare Tabelle (Reads, Stationen, Zeiten, Optionen)
 * - `checklist`: Checkliste mit Status (Material, Aufbau, Coaching-Keys)
 * - `meta`: Steckbrief / Kennzahlen (Dauer, Spielerzahl, Ziel, Intensität)
 */

export type BoardBlockKind =
  | 'football_meta'
  | 'assignments'
  | 'richtext'
  | 'table'
  | 'checklist'
  | 'meta';

export interface FootballMetaBlock {
  id: string;
  kind: 'football_meta';
  title: string;
}

export interface AssignmentsBlock {
  id: string;
  kind: 'assignments';
  title: string;
}

export interface RichTextBlock {
  id: string;
  kind: 'richtext';
  title: string;
  content: string;
}

export interface TableBlock {
  id: string;
  kind: 'table';
  title: string;
  columns: string[];
  rows: string[][];
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ChecklistBlock {
  id: string;
  kind: 'checklist';
  title: string;
  items: ChecklistItem[];
}

export interface MetaEntry {
  key: string;
  value: string;
}

export interface MetaBlock {
  id: string;
  kind: 'meta';
  title: string;
  entries: MetaEntry[];
}

export type BoardBlock =
  | FootballMetaBlock
  | AssignmentsBlock
  | RichTextBlock
  | TableBlock
  | ChecklistBlock
  | MetaBlock;

export const MAX_BOARD_BLOCKS = 20;
const MAX_TITLE_LEN = 80;
const MAX_RICHTEXT_LEN = 4000;
const MAX_TABLE_COLS = 8;
const MAX_TABLE_ROWS = 40;
const MAX_CELL_LEN = 200;
const MAX_CHECKLIST_ITEMS = 40;
const MAX_CHECKLIST_TEXT = 200;
const MAX_META_ENTRIES = 20;
const MAX_META_KEY = 60;
const MAX_META_VALUE = 200;

function stripControlChars(raw: unknown, maxLen: number, preserveNewlines = false): string {
  if (typeof raw !== 'string') return '';
  const cleaned = preserveNewlines
    ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n/g, '\n')
    : raw
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .replace(/[\t\r\n]+/g, ' ');
  return cleaned.trim().slice(0, maxLen);
}

export function createBlockId(prefix = 'blk'): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Erzeugt einen neuen Text-Block mit praxisnahen Defaults (DE/EN). */
export function createDefaultBlock(
  kind: BoardBlockKind,
  locale: 'de' | 'en' = 'de'
): BoardBlock {
  const isEn = locale === 'en';
  const id = createBlockId('blk');

  switch (kind) {
    case 'football_meta':
      return {
        id,
        kind: 'football_meta',
        title: isEn ? 'Football Details' : 'Football-Details',
      };
    case 'assignments':
      return {
        id,
        kind: 'assignments',
        title: isEn ? 'Player Assignments' : 'Spieler-Assignments',
      };
    case 'richtext':
      return {
        id,
        kind: 'richtext',
        title: isEn ? 'Notes & Coaching Points' : 'Freitext & Coaching-Punkte',
        content: '',
      };
    case 'table':
      return {
        id,
        kind: 'table',
        title: isEn ? 'Table' : 'Tabelle',
        columns: isEn ? ['Key', 'Detail'] : ['Punkt', 'Beschreibung'],
        rows: [
          ['', ''],
          ['', ''],
        ],
      };
    case 'checklist':
      return {
        id,
        kind: 'checklist',
        title: isEn ? 'Checklist / Equipment' : 'Checkliste / Aufbau',
        items: [{ id: createBlockId('chk'), text: '', done: false }],
      };
    case 'meta':
      return {
        id,
        kind: 'meta',
        title: isEn ? 'Quick Facts' : 'Steckbrief',
        entries: isEn
          ? [
              { key: 'Duration', value: '10 min' },
              { key: 'Players', value: '6–12' },
              { key: 'Focus', value: '' },
            ]
          : [
              { key: 'Dauer', value: '10 Min.' },
              { key: 'Spieler', value: '6–12' },
              { key: 'Fokus', value: '' },
            ],
      };
  }
}

/**
 * Validiert und bereinigt ein beliebiges JSON-Array in ein sicheres `BoardBlock[]`.
 * Schutz vor übergroßen Payloads, Steuerzeichen und ungültigen Blocktypen.
 */
export function sanitizeBlocks(raw: unknown): BoardBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: BoardBlock[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (out.length >= MAX_BOARD_BLOCKS) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind;
    let id = stripControlChars(rec.id, 40) || createBlockId('blk');
    if (seenIds.has(id)) {
      id = `${id}_${out.length + 1}`.slice(0, 40);
    }
    seenIds.add(id);

    if (kind === 'football_meta') {
      out.push({
        id,
        kind: 'football_meta',
        title: stripControlChars(rec.title, MAX_TITLE_LEN) || 'Football-Details',
      });
      continue;
    }

    if (kind === 'assignments') {
      out.push({
        id,
        kind: 'assignments',
        title: stripControlChars(rec.title, MAX_TITLE_LEN) || 'Spieler-Assignments',
      });
      continue;
    }

    if (kind === 'richtext') {
      out.push({
        id,
        kind: 'richtext',
        title: stripControlChars(rec.title, MAX_TITLE_LEN) || 'Notizen',
        content: stripControlChars(rec.content, MAX_RICHTEXT_LEN, true),
      });
      continue;
    }

    if (kind === 'table') {
      const rawCols = Array.isArray(rec.columns) ? rec.columns : [];
      const columns = rawCols
        .slice(0, MAX_TABLE_COLS)
        .map((c, idx) => stripControlChars(c, MAX_CELL_LEN) || `Spalte ${idx + 1}`);
      if (columns.length === 0) {
        columns.push('Punkt', 'Beschreibung');
      }
      const rawRows = Array.isArray(rec.rows) ? rec.rows : [];
      const rows = rawRows.slice(0, MAX_TABLE_ROWS).map((row) => {
        const arr = Array.isArray(row) ? row : [];
        return columns.map((_, colIdx) => stripControlChars(arr[colIdx], MAX_CELL_LEN));
      });
      out.push({
        id,
        kind: 'table',
        title: stripControlChars(rec.title, MAX_TITLE_LEN) || 'Tabelle',
        columns,
        rows,
      });
      continue;
    }

    if (kind === 'checklist') {
      const rawItems = Array.isArray(rec.items) ? rec.items : [];
      const items: ChecklistItem[] = rawItems.slice(0, MAX_CHECKLIST_ITEMS).map((entry, idx) => {
        const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
        return {
          id: stripControlChars(obj.id, 40) || `${id}_i${idx + 1}`,
          text: stripControlChars(obj.text, MAX_CHECKLIST_TEXT),
          done: obj.done === true,
        };
      });
      out.push({
        id,
        kind: 'checklist',
        title: stripControlChars(rec.title, MAX_TITLE_LEN) || 'Checkliste',
        items,
      });
      continue;
    }

    if (kind === 'meta') {
      const rawEntries = Array.isArray(rec.entries) ? rec.entries : [];
      const entries: MetaEntry[] = rawEntries
        .slice(0, MAX_META_ENTRIES)
        .map((entry) => {
          const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
          return {
            key: stripControlChars(obj.key, MAX_META_KEY),
            value: stripControlChars(obj.value, MAX_META_VALUE),
          };
        })
        .filter((e) => e.key.length > 0 || e.value.length > 0);
      out.push({
        id,
        kind: 'meta',
        title: stripControlChars(rec.title, MAX_TITLE_LEN) || 'Steckbrief',
        entries,
      });
    }
  }

  return out;
}

/**
 * Liefert die im Editor/Druck anzuzeigenden Blöcke mit voller v1-Abwärtskompatibilität:
 * Besitzt ein Play noch keine expliziten Blöcke, werden automatisch Football-Details
 * (Formation, Play-Type, Tags) + Live-Assignments eingeblendet; vorhandene Legacy-Notizen
 * werden verlustfrei als Freitext-Block übernommen.
 */
export function resolveVisibleBlocks(
  blocks: readonly BoardBlock[] | undefined,
  locale: 'de' | 'en' = 'de',
  options?: { legacyNotes?: string }
): BoardBlock[] {
  if (Array.isArray(blocks) && blocks.length > 0) {
    return sanitizeBlocks(blocks);
  }
  const isEn = locale === 'en';
  const defaults: BoardBlock[] = [
    {
      id: 'blk_football_meta_default',
      kind: 'football_meta',
      title: isEn ? 'Football Details' : 'Football-Details',
    },
    {
      id: 'blk_assignments_default',
      kind: 'assignments',
      title: isEn ? 'Player Assignments' : 'Spieler-Assignments',
    },
  ];
  const legacy = typeof options?.legacyNotes === 'string' ? options.legacyNotes.trim() : '';
  if (legacy) {
    defaults.push({
      id: 'blk_legacy_notes',
      kind: 'richtext',
      title: isEn ? 'Coaching Notes' : 'Coaching-Notizen',
      content: legacy,
    });
  }
  return defaults;
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

/**
 * Rendert alle zusätzlichen Textmodule (ohne den separaten Assignments-Abschnitt)
 * als sauberes, menschenlesbares Markdown für `.play.md` & Git-Diffs.
 */
export function renderBlocksToMarkdown(blocks: readonly BoardBlock[]): string[] {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.kind === 'assignments' || block.kind === 'football_meta') continue;
    const title = block.title.replace(/\r?\n/g, ' ').trim() || 'Modul';

    if (block.kind === 'richtext') {
      if (!block.content.trim()) continue;
      lines.push(`### ${title}`, '', block.content.trim(), '');
      continue;
    }

    if (block.kind === 'table') {
      const nonEmptyRows = block.rows.filter((r) => r.some((cell) => cell.trim().length > 0));
      if (block.columns.length === 0 || nonEmptyRows.length === 0) continue;
      lines.push(`### ${title}`, '');
      lines.push(`| ${block.columns.map(escapeMarkdownCell).join(' | ')} |`);
      lines.push(`| ${block.columns.map(() => '---').join(' | ')} |`);
      for (const row of nonEmptyRows) {
        lines.push(`| ${block.columns.map((_, idx) => escapeMarkdownCell(row[idx] ?? '')).join(' | ')} |`);
      }
      lines.push('');
      continue;
    }

    if (block.kind === 'checklist') {
      const nonEmpty = block.items.filter((i) => i.text.trim().length > 0);
      if (nonEmpty.length === 0) continue;
      lines.push(`### ${title}`, '');
      for (const item of nonEmpty) {
        lines.push(`- [${item.done ? 'x' : ' '}] ${item.text.trim()}`);
      }
      lines.push('');
      continue;
    }

    if (block.kind === 'meta') {
      const nonEmpty = block.entries.filter((e) => e.key.trim() || e.value.trim());
      if (nonEmpty.length === 0) continue;
      lines.push(`### ${title}`, '');
      for (const entry of nonEmpty) {
        lines.push(`- **${entry.key.trim() || 'Info'}:** ${entry.value.trim() || '—'}`);
      }
      lines.push('');
    }
  }
  return lines;
}

/**
 * Formatiert zusätzliche Textmodule als kompakten Fließtext für `pdfme`-Vorlagen und Exporte.
 */
export function formatBlocksPlainText(blocks: readonly BoardBlock[] | undefined): string {
  if (!blocks || blocks.length === 0) return '';
  const sections: string[] = [];

  for (const block of blocks) {
    if (block.kind === 'assignments' || block.kind === 'football_meta') continue;
    if (block.kind === 'richtext') {
      if (!block.content.trim()) continue;
      sections.push(`${block.title}\n${block.content.trim()}`);
    } else if (block.kind === 'table') {
      const nonEmptyRows = block.rows.filter((r) => r.some((c) => c.trim().length > 0));
      if (nonEmptyRows.length === 0) continue;
      const body = nonEmptyRows
        .map((r) =>
          block.columns
            .map((col, idx) => `${col}: ${r[idx]?.trim() || '—'}`)
            .join(' | ')
        )
        .join('\n');
      sections.push(`${block.title}\n${body}`);
    } else if (block.kind === 'checklist') {
      const nonEmpty = block.items.filter((i) => i.text.trim().length > 0);
      if (nonEmpty.length === 0) continue;
      const body = nonEmpty.map((i) => `${i.done ? '[x]' : '[ ]'} ${i.text.trim()}`).join('\n');
      sections.push(`${block.title}\n${body}`);
    } else if (block.kind === 'meta') {
      const nonEmpty = block.entries.filter((e) => e.key.trim() || e.value.trim());
      if (nonEmpty.length === 0) continue;
      const body = nonEmpty.map((e) => `${e.key.trim()}: ${e.value.trim() || '—'}`).join(' · ');
      sections.push(`${block.title}\n${body}`);
    }
  }

  return sections.join('\n\n');
}
