/**
 * Tag-Normalisierung und Anzeigeformat.
 * Portiert aus "obsidian-football-playbook" von Adrián Meléndez (MIT-Lizenz).
 * Quelle: https://github.com/AdrianMelendez/obsidian-football-playbook
 */

/** "Red zone, 3rd Down, #pass" -> ["red-zone", "3rd-down", "pass"] */
export function parseTags(input: string): string[] {
  const tags = input
    .split(',')
    .map((tag) =>
      tag
        .trim()
        .toLowerCase()
        .replace(/^#+/, '')
        .replace(/\s+/g, '-')
        .replace(/[^\p{L}\p{N}_/-]/gu, '')
    )
    .filter((tag) => tag && !/^\d+$/.test(tag));
  return [...new Set(tags)];
}

/** "red-zone" -> "red zone" */
export function tagLabel(tag: string): string {
  return tag.replace(/-/g, ' ');
}
