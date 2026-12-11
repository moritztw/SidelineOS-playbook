import React, { useCallback, useEffect, useState } from 'react';
import type { PluginProfileTabProps } from '@sidelineos/plugin-sdk';
import { ArrowLeft, BookOpen, Globe, Users } from 'lucide-react';
import { FORMATS } from '../domain/formations.ts';
import { playTypeLabel } from '../domain/playTypes.ts';
import { tagLabel } from '../domain/tags.ts';
import type { PlayRecord, PlaybookRecord } from '../domain/types.ts';
import { playbookApi } from '../services/playbookApi.ts';
import { FieldSvg } from './FieldSvg.tsx';
import { translatePlaybook } from './i18n.ts';

/**
 * Öffentlicher / geteilter Profil-Tab auf `/u/<username>` (`ui:profile-tab`).
 * Zeigt veröffentlichte (`public_profile`) sowie für den aktuellen Betrachter
 * privat freigegebene (`shared_users`) Playbooks im Lesemodus an.
 */
export function ProfilePlaybooksTab({
  profileUser,
  locale,
  apiFetch,
}: PluginProfileTabProps) {
  const t = useCallback((key: string) => translatePlaybook(locale, key), [locale]);

  const [playbooks, setPlaybooks] = useState<PlaybookRecord[]>([]);
  const [selectedPlaybook, setSelectedPlaybook] = useState<PlaybookRecord | null>(null);
  const [plays, setPlays] = useState<PlayRecord[]>([]);
  const [activePlay, setActivePlay] = useState<PlayRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingPlays, setLoadingPlays] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setSelectedPlaybook(null);
    setActivePlay(null);
    setPlays([]);

    playbookApi
      .listProfilePlaybooks(apiFetch, profileUser.benutzername)
      .then((res) => {
        if (cancelled) return;
        setPlaybooks(res.playbooks);
        if (res.playbooks.length > 0) {
          setSelectedPlaybook(res.playbooks[0]);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Playbooks konnten nicht geladen werden.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiFetch, profileUser.benutzername]);

  useEffect(() => {
    if (!selectedPlaybook) {
      setPlays([]);
      return;
    }
    let cancelled = false;
    setLoadingPlays(true);
    playbookApi
      .listProfilePlaybookPlays(apiFetch, profileUser.benutzername, selectedPlaybook.id)
      .then((res) => {
        if (!cancelled) setPlays(res.plays);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Plays konnten nicht geladen werden.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPlays(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiFetch, profileUser.benutzername, selectedPlaybook?.id]);

  return (
    <div className="playbook-plugin-root space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sl-border pb-3">
        <div>
          <h2 className="text-base font-semibold text-sl-heading">
            {t('profileTabTitle')} · @{profileUser.benutzername}
          </h2>
          <p className="text-xs text-sl-muted">{profileUser.vollerName}</p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-sl-danger bg-sl-surface px-4 py-2.5 text-xs text-sl-danger-text">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-40 rounded-xl border border-sl-border bg-sl-surface animate-pulse"
            />
          ))}
        </div>
      ) : playbooks.length === 0 ? (
        <section className="rounded-xl border border-sl-border bg-sl-surface p-8 text-center space-y-2">
          <BookOpen className="h-7 w-7 text-sl-muted mx-auto" />
          <p className="text-sm text-sl-muted">{t('profileTabEmpty')}</p>
        </section>
      ) : activePlay ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActivePlay(null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {selectedPlaybook?.name ?? t('backToPlaybooks')}
            </button>
            <div className="text-right">
              <h3 className="text-sm font-semibold text-sl-heading">{activePlay.name}</h3>
              <p className="text-xs text-sl-muted">
                {activePlay.formationName} · Hash: {activePlay.ballHash}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-sl-border bg-sl-surface p-3">
            <FieldSvg diagram={activePlay.diagram} />
          </div>

          {activePlay.notes && (
            <div className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-sl-muted">
                {t('coachingNotes')}
              </h4>
              <p className="text-xs text-sl-primary whitespace-pre-wrap">{activePlay.notes}</p>
            </div>
          )}

          {activePlay.assignments.some((a) => a.text.trim()) && (
            <div className="rounded-xl border border-sl-border bg-sl-surface p-4 space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-sl-muted">
                {t('assignments')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activePlay.assignments
                  .filter((a) => a.text.trim())
                  .map((a) => (
                    <div
                      key={a.playerId}
                      className="rounded-lg border border-sl-border bg-sl-canvas px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-sl-heading">{a.position}:</span>{' '}
                      <span className="text-sl-primary">{a.text}</span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <aside className="lg:col-span-4 rounded-xl border border-sl-border bg-sl-surface p-3 space-y-1.5">
            {playbooks.map((pb) => {
              const isSelected = pb.id === selectedPlaybook?.id;
              return (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => setSelectedPlaybook(pb)}
                  className={`w-full text-left rounded-lg px-3 py-2.5 transition-colors ${
                    isSelected
                      ? 'bg-sl-elevated text-sl-heading'
                      : 'hover:bg-sl-canvas text-sl-primary'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate">{pb.name}</span>
                    <span className="inline-flex items-center gap-1 rounded border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-[10px] text-sl-muted shrink-0">
                      {pb.visibility === 'shared_users' ? (
                        <>
                          <Users className="h-2.5 w-2.5" />
                          {t('profileTabSharedBadge')}
                        </>
                      ) : (
                        <>
                          <Globe className="h-2.5 w-2.5" />
                          {t('profileTabPublicBadge')}
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-sl-muted mt-0.5 tabular-nums truncate">
                    {FORMATS[pb.format]?.labelDe ?? pb.format} · {pb.season} · {pb.playCount ?? 0}{' '}
                    Plays
                  </p>
                </button>
              );
            })}
          </aside>

          <div className="lg:col-span-8 space-y-3">
            {selectedPlaybook && (
              <div className="border-b border-sl-border pb-2.5">
                <h3 className="text-base font-semibold text-sl-heading">{selectedPlaybook.name}</h3>
                {selectedPlaybook.description && (
                  <p className="text-xs text-sl-muted mt-0.5">{selectedPlaybook.description}</p>
                )}
              </div>
            )}

            {loadingPlays ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-56 rounded-xl border border-sl-border bg-sl-surface animate-pulse"
                  />
                ))}
              </div>
            ) : plays.length === 0 ? (
              <div className="rounded-xl border border-sl-border bg-sl-surface p-6 text-center text-xs text-sl-muted">
                {t('noPlaysTitle')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {plays.map((play) => {
                  const ptLabel = playTypeLabel(play.playType, locale);
                  return (
                    <article
                      key={play.id}
                      onClick={() => setActivePlay(play)}
                      className="group rounded-xl border border-sl-border bg-sl-surface hover:border-sl-border-strong transition-colors cursor-pointer overflow-hidden flex flex-col"
                    >
                      <div className="p-3 pb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <h4 className="text-sm font-semibold text-sl-heading truncate group-hover:text-sl-accent">
                            {play.name}
                          </h4>
                          {ptLabel && (
                            <span className="rounded border border-sl-border bg-sl-canvas px-1.5 py-0.5 text-[10px] font-medium text-sl-primary shrink-0">
                              {ptLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-sl-muted truncate mt-0.5">
                          {play.formationName}
                          {play.tags.length > 0 ? ` · ${play.tags.map(tagLabel).join(', ')}` : ''}
                        </p>
                      </div>
                      <div className="px-3 pb-3">
                        <div className="rounded-lg border border-sl-border overflow-hidden">
                          <FieldSvg diagram={play.diagram} compact />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
