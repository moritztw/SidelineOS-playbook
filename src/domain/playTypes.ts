/**
 * Play-Type-Kategorisierung, Filterung und Gruppierung (Issue #13).
 */

import { tagLabel } from './tags.ts';
import type { PlayRecord, PlaySide, PlayUnit } from './types.ts';

export type PlayGroupBy = 'none' | 'formation' | 'playType';

export const PLAY_TYPE_NONE_FILTER = '__NONE__';

export interface PlayTypePreset {
  value: string;
  labelDe: string;
  labelEn: string;
  unit: PlayUnit;
}

export const PLAY_TYPE_PRESETS: readonly PlayTypePreset[] = [
  // Offense
  { value: 'run', labelDe: 'Run / Lauf', labelEn: 'Run', unit: 'OFFENSE' },
  { value: 'pass', labelDe: 'Pass', labelEn: 'Pass', unit: 'OFFENSE' },
  { value: 'play-action', labelDe: 'Play Action', labelEn: 'Play Action', unit: 'OFFENSE' },
  { value: 'rpo', labelDe: 'RPO', labelEn: 'RPO', unit: 'OFFENSE' },
  { value: 'screen', labelDe: 'Screen', labelEn: 'Screen', unit: 'OFFENSE' },
  { value: 'trick', labelDe: 'Trick Play', labelEn: 'Trick Play', unit: 'OFFENSE' },
  { value: 'short-yardage', labelDe: 'Short Yardage / 2-Pt', labelEn: 'Short Yardage / 2-Pt', unit: 'OFFENSE' },
  // Defense
  { value: 'base-coverage', labelDe: 'Base Coverage', labelEn: 'Base Coverage', unit: 'DEFENSE' },
  { value: 'zone-coverage', labelDe: 'Zone Coverage', labelEn: 'Zone Coverage', unit: 'DEFENSE' },
  { value: 'man-coverage', labelDe: 'Man Coverage', labelEn: 'Man Coverage', unit: 'DEFENSE' },
  { value: 'blitz', labelDe: 'Blitz / Pressure', labelEn: 'Blitz / Pressure', unit: 'DEFENSE' },
  { value: 'stunt', labelDe: 'Stunt / Twist', labelEn: 'Stunt / Twist', unit: 'DEFENSE' },
  { value: 'prevent', labelDe: 'Prevent / Dime', labelEn: 'Prevent / Dime', unit: 'DEFENSE' },
  { value: 'goalline-defense', labelDe: 'Goalline / Goal Stand', labelEn: 'Goalline / Goal Stand', unit: 'DEFENSE' },
  // Special Teams
  { value: 'kickoff', labelDe: 'Kickoff', labelEn: 'Kickoff', unit: 'SPECIAL_TEAMS' },
  { value: 'kick-return', labelDe: 'Kick Return', labelEn: 'Kick Return', unit: 'SPECIAL_TEAMS' },
  { value: 'punt', labelDe: 'Punt', labelEn: 'Punt', unit: 'SPECIAL_TEAMS' },
  { value: 'punt-return', labelDe: 'Punt Return', labelEn: 'Punt Return', unit: 'SPECIAL_TEAMS' },
  { value: 'fg-pat', labelDe: 'FG / PAT', labelEn: 'FG / PAT', unit: 'SPECIAL_TEAMS' },
  { value: 'fg-block', labelDe: 'FG Block', labelEn: 'FG Block', unit: 'SPECIAL_TEAMS' },
] as const;

const PRESET_MAP = new Map<string, PlayTypePreset>(
  PLAY_TYPE_PRESETS.map((preset) => [preset.value, preset])
);

export function normalizePlayType(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 40);
}

/**
 * Liefert die passenden Play-Type-Presets für die aktive Unit bzw. Perspektive.
 */
export function getPlayTypeOptions(side: PlaySide, unit?: PlayUnit): PlayTypePreset[] {
  const effectiveUnit: PlayUnit =
    side === 'special_teams' || unit === 'SPECIAL_TEAMS'
      ? 'SPECIAL_TEAMS'
      : side === 'defense'
        ? 'DEFENSE'
        : 'OFFENSE';
  return PLAY_TYPE_PRESETS.filter((p) => p.unit === effectiveUnit);
}

/**
 * Wandelt einen gespeicherten Play-Type-Key in ein lesbares Label um.
 * Unbekannte (benutzerdefinierte) Werte werden unverändert zurückgegeben.
 */
export function playTypeLabel(rawValue: string | undefined | null, locale?: string): string {
  const clean = normalizePlayType(rawValue);
  if (!clean) return '';
  const preset = PRESET_MAP.get(clean.toLowerCase());
  if (!preset) return clean;
  return locale === 'en' ? preset.labelEn : preset.labelDe;
}

export interface PlayFilterCriteria {
  search?: string;
  formation?: string;
  playType?: string;
  tag?: string;
  locale?: string;
}

export function filterPlays(plays: readonly PlayRecord[], criteria: PlayFilterCriteria): PlayRecord[] {
  const q = (criteria.search ?? '').trim().toLowerCase();
  const formation = criteria.formation ?? 'ALL';
  const playType = criteria.playType ?? 'ALL';
  const tag = criteria.tag ?? 'ALL';

  return plays.filter((p) => {
    if (formation !== 'ALL' && p.formationName !== formation) return false;
    const normalizedType = normalizePlayType(p.playType);
    if (playType === PLAY_TYPE_NONE_FILTER) {
      if (normalizedType !== '') return false;
    } else if (playType !== 'ALL' && normalizedType !== playType) {
      return false;
    }
    if (tag !== 'ALL' && !p.tags.includes(tag)) return false;
    if (!q) return true;
    const typeText = playTypeLabel(normalizedType, criteria.locale).toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.formationName.toLowerCase().includes(q) ||
      normalizedType.toLowerCase().includes(q) ||
      typeText.includes(q) ||
      p.notes.toLowerCase().includes(q) ||
      p.tags.some((tg) => tg.includes(q) || tagLabel(tg).includes(q))
    );
  });
}

export interface PlayGroup {
  key: string;
  label: string;
  plays: PlayRecord[];
}

/**
 * Gruppiert gefilterte Plays nach Formation oder Play-Type.
 * Nicht kategorisierte Plays werden stets als letzte Gruppe einsortiert.
 */
export function groupPlays(
  plays: readonly PlayRecord[],
  groupBy: PlayGroupBy,
  options?: { uncategorizedLabel?: string; locale?: string }
): PlayGroup[] {
  if (groupBy === 'none') {
    return plays.length > 0 ? [{ key: 'all', label: '', plays: [...plays] }] : [];
  }

  const uncategorized = options?.uncategorizedLabel ?? 'Ohne Play-Type';
  const map = new Map<string, PlayGroup>();

  for (const play of plays) {
    let key: string;
    let label: string;
    if (groupBy === 'formation') {
      key = play.formationName || PLAY_TYPE_NONE_FILTER;
      label = play.formationName || uncategorized;
    } else {
      const normalized = normalizePlayType(play.playType);
      key = normalized || PLAY_TYPE_NONE_FILTER;
      label = normalized ? playTypeLabel(normalized, options?.locale) : uncategorized;
    }
    const existing = map.get(key);
    if (existing) {
      existing.plays.push(play);
    } else {
      map.set(key, { key, label, plays: [play] });
    }
  }

  return [...map.values()].sort((a, b) => {
    if (a.key === PLAY_TYPE_NONE_FILTER) return 1;
    if (b.key === PLAY_TYPE_NONE_FILTER) return -1;
    return a.label.localeCompare(b.label, options?.locale === 'en' ? 'en' : 'de');
  });
}
