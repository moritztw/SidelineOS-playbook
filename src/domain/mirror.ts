/**
 * Links/Rechts-Spiegelung für Play-Namen, Assignments und Vektor-Diagramme.
 * Basis-Logik portiert aus "obsidian-football-playbook" von Adrián Meléndez (MIT-Lizenz).
 * Quelle: https://github.com/AdrianMelendez/obsidian-football-playbook
 */

import { mirrorAnnotations } from './annotations.ts';
import type { BallHash, BoardBlock, DiagramRoute, PlayAssignment, PlayDiagram } from './types.ts';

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

function mirrorRoute(route: DiagramRoute, flipNum: (v: number) => number): DiagramRoute {
  return {
    ...route,
    ...(route.direction ? { direction: route.direction === 'left' ? 'right' : 'left' } : {}),
    points: route.points.map(([dx, dy]) => [flipNum(dx), dy]),
  };
}

/**
 * Spiegelt das gesamte Vektor-Diagramm an der Feldmitte (x = 0):
 * Spieler-X-Koordinaten, Ausrichtung (Rotation), Pre-Snap Motion, Routen-X-Offsets, Ball-Hash und Positionslabels.
 */
export function mirrorDiagram(diagram: PlayDiagram): PlayDiagram {
  const flipNum = (v: number) => Math.round(-v * 100) / 100 + 0;

  return {
    ...diagram,
    ballHash: mirrorBallHash(diagram.ballHash),
    opposingFormation: diagram.opposingFormation
      ? swapSides(diagram.opposingFormation)
      : undefined,
    players: diagram.players.map((p) => {
      const mirroredRotation =
        typeof p.rotation === 'number'
          ? Math.abs(p.rotation) === 180
            ? 180
            : flipNum(p.rotation)
          : undefined;
      return {
        ...p,
        label: swapSides(p.label),
        assignmentKey: swapSides(p.assignmentKey),
        x: flipNum(p.x),
        ...(mirroredRotation !== undefined ? { rotation: mirroredRotation } : {}),
        ...(p.preSnapMotion ? { preSnapMotion: mirrorRoute(p.preSnapMotion, flipNum) } : {}),
        ...(p.route ? { route: mirrorRoute(p.route, flipNum) } : {}),
      };
    }),
    ...(diagram.annotations && diagram.annotations.length > 0
      ? { annotations: mirrorAnnotations(diagram.annotations, swapSides) }
      : {}),
  };
}

export function mirrorAssignments(assignments: readonly PlayAssignment[]): PlayAssignment[] {
  return assignments.map((a) => ({
    ...a,
    position: swapSides(a.position),
    text: swapSides(a.text),
  }));
}

export function mirrorBlocks(blocks: readonly BoardBlock[]): BoardBlock[] {
  return blocks.map((block): BoardBlock => {
    if (block.kind === 'richtext') {
      return { ...block, title: swapSides(block.title), content: swapSides(block.content) };
    }
    if (block.kind === 'table') {
      return {
        ...block,
        title: swapSides(block.title),
        columns: block.columns.map(swapSides),
        rows: block.rows.map((row) => row.map(swapSides)),
      };
    }
    if (block.kind === 'checklist') {
      return {
        ...block,
        title: swapSides(block.title),
        items: block.items.map((item) => ({ ...item, text: swapSides(item.text) })),
      };
    }
    if (block.kind === 'meta') {
      return {
        ...block,
        title: swapSides(block.title),
        entries: block.entries.map((entry) => ({
          key: swapSides(entry.key),
          value: swapSides(entry.value),
        })),
      };
    }
    return { ...block, title: swapSides(block.title) };
  });
}
