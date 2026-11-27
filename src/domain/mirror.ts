/**
 * Links/Rechts-Spiegelung für Play-Namen, Assignments und Vektor-Diagramme.
 * Basis-Logik portiert aus "obsidian-football-playbook" von Adrián Meléndez (MIT-Lizenz).
 * Quelle: https://github.com/AdrianMelendez/obsidian-football-playbook
 */

import type { BallHash, PlayAssignment, PlayDiagram } from './types.ts';

const SWAP: Record<string, string> = {
  right: 'left',
  left: 'right',
  rt: 'lt',
  lt: 'rt',
  rechts: 'links',
  links: 'rechts',
  rg: 'lg',
  lg: 'rg',
};

/**
 * Tauscht links/rechts-Begriffe (DE & EN inkl. RT/LT, RG/LG) unter Erhalt der Groß-/Kleinschreibung.
 * Beispiel: "Trips Right" -> "Trips Left", "Sweep Links" -> "Sweep Rechts".
 */
export function swapSides(text: string): string {
  return text.replace(/\b(right|left|rt|lt|rechts|links|rg|lg)\b/gi, (word) => {
    const swapped = SWAP[word.toLowerCase()];
    if (!swapped) return word;
    if (word === word.toUpperCase()) return swapped.toUpperCase();
    return word[0] === word[0].toUpperCase()
      ? swapped[0].toUpperCase() + swapped.slice(1)
      : swapped;
  });
}

export function mirroredName(name: string): string {
  const swapped = swapSides(name);
  return swapped === name ? `${name} (gespiegelt)` : swapped;
}

export function mirrorBallHash(hash: BallHash): BallHash {
  if (hash === 'left') return 'right';
  if (hash === 'right') return 'left';
  return 'middle';
}

/**
 * Spiegelt das gesamte Vektor-Diagramm an der Feldmitte (x = 0):
 * Spieler-X-Koordinaten, Routen-X-Offsets, Ball-Hash und Positionslabels (LT <-> RT).
 */
export function mirrorDiagram(diagram: PlayDiagram): PlayDiagram {
  const flipNum = (v: number) => Math.round(-v * 100) / 100 + 0;

  return {
    ...diagram,
    ballHash: mirrorBallHash(diagram.ballHash),
    opposingFormation: diagram.opposingFormation
      ? swapSides(diagram.opposingFormation)
      : undefined,
    players: diagram.players.map((p) => ({
      ...p,
      label: swapSides(p.label),
      assignmentKey: swapSides(p.assignmentKey),
      x: flipNum(p.x),
      ...(p.route
        ? {
            route: {
              ...p.route,
              points: p.route.points.map(([dx, dy]) => [flipNum(dx), dy]),
            },
          }
        : {}),
    })),
  };
}

export function mirrorAssignments(assignments: readonly PlayAssignment[]): PlayAssignment[] {
  return assignments.map((a) => ({
    ...a,
    position: swapSides(a.position),
    text: swapSides(a.text),
  }));
}
