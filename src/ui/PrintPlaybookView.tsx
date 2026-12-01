import React from 'react';
import { FORMATS } from '../domain/formations.ts';
import { playTypeLabel } from '../domain/playTypes.ts';
import { tagLabel } from '../domain/tags.ts';
import type { PlayRecord, PlaybookRecord } from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';

interface PrintPlaybookViewProps {
  teamName: string;
  season: string;
  playbook: PlaybookRecord | null;
  plays: PlayRecord[];
}

/**
 * Druck- & PDF-Ansicht (nur unter @media print sichtbar).
 * Jedes Play erhält eine eigene Seite inkl. Vektor-Diagramm, Notizen und Assignment-Tabelle.
 */
export function PrintPlaybookView({
  teamName,
  season,
  playbook,
  plays,
}: PrintPlaybookViewProps) {
  if (plays.length === 0) return null;

  return (
    <div className="playbook-print-root hidden">
      {plays.map((play, idx) => {
        const formatDef = FORMATS[play.diagram.format] ?? FORMATS['11-man tackle'];
        const primaryPlayers = play.diagram.players.filter(
          (p) => p.side === play.diagram.primarySide
        );

        return (
          <article
            key={play.id}
            className="playbook-print-page"
            style={idx < plays.length - 1 ? { breakAfter: 'page' } : undefined}
          >
            <header className="flex items-baseline justify-between border-b border-black pb-2 mb-3">
              <div>
                <h1 className="text-xl font-bold text-black">{play.name}</h1>
                <p className="text-xs text-black">
                  {teamName} · Saison {season} · {playbook?.name ?? 'Playbook'} · {formatDef.labelDe} ·{' '}
                  {play.formationName}
                  {playTypeLabel(play.playType) ? ` · ${playTypeLabel(play.playType)}` : ''} · Hash:{' '}
                  {play.ballHash}
                  {play.diagram.fieldZone && play.diagram.fieldZone !== 'open'
                    ? ` · ${play.diagram.fieldZone === 'goalline' ? 'Goalline' : 'Redzone'} (${play.diagram.yardLine ?? (play.diagram.fieldZone === 'goalline' ? 3 : 15)} yd)`
                    : ''}
                </p>
              </div>
              {play.tags.length > 0 && (
                <p className="text-xs text-black">
                  {play.tags.map(tagLabel).join(' · ')}
                </p>
              )}
            </header>

            <div className="mb-3 border border-black p-1">
              <FieldSvg diagram={play.diagram} printMode />
            </div>

            {play.notes && (
              <section className="mb-3">
                <h2 className="text-xs font-bold uppercase tracking-wide text-black mb-1">
                  Coaching-Notizen
                </h2>
                <p className="text-xs text-black whitespace-pre-wrap">{play.notes}</p>
              </section>
            )}

            <section>
              <h2 className="text-xs font-bold uppercase tracking-wide text-black mb-1">
                Spieler-Assignments
              </h2>
              <table className="w-full border-collapse text-xs text-black">
                <thead>
                  <tr className="border-b border-black text-left">
                    <th className="py-1 pr-3 w-28">Position</th>
                    <th className="py-1 pr-3 w-36">Route / Aktion</th>
                    <th className="py-1">Aufgabe</th>
                  </tr>
                </thead>
                <tbody>
                  {primaryPlayers.map((player) => {
                    const entry = play.assignments.find((a) => a.playerId === player.id);
                    const actionParts: string[] = [];
                    if (player.preSnapMotion?.name) {
                      actionParts.push(player.preSnapMotion.name);
                    }
                    if (player.route) {
                      if (player.route.kind === 'man') {
                        const tag = player.route.manTag ?? 'MAN';
                        const target = player.route.targetPlayerId
                          ? play.diagram.players.find((p) => p.id === player.route?.targetPlayerId)
                          : null;
                        actionParts.push(target ? `${tag} → ${target.label}` : player.route.name ?? tag);
                      } else if (player.route.name) {
                        actionParts.push(
                          player.route.depthYards !== undefined
                            ? `${player.route.name} (${player.route.depthYards} yd)`
                            : player.route.name
                        );
                      }
                    }
                    return (
                      <tr key={player.id} className="border-b border-black/20">
                        <td className="py-1 pr-3 font-mono font-semibold">{player.assignmentKey}</td>
                        <td className="py-1 pr-3">{actionParts.join(' → ') || '—'}</td>
                        <td className="py-1">{entry?.text || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          </article>
        );
      })}
    </div>
  );
}
