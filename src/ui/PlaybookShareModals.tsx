import React, { useEffect, useState } from 'react';
import { FolderSync, Share2, X } from 'lucide-react';
import type {
  PlaybookRecord,
  PlaybookScopeType,
  PlaybookVisibility,
  WorkspaceTarget,
} from '../domain/types.ts';

interface ClonePlaybookModalProps {
  open: boolean;
  playbook: PlaybookRecord | null;
  writableWorkspaces: WorkspaceTarget[];
  t: (key: string) => string;
  onClose: () => void;
  onClone: (
    playbookId: string,
    payload: {
      targetScopeType: PlaybookScopeType;
      targetScopeId: string;
      name?: string;
      season?: string;
    }
  ) => Promise<{ clonedPlays: number; clonedFormations: number; targetLabel: string }>;
  onSuccessMessage?: (msg: string) => void;
}

export function ClonePlaybookModal({
  open,
  playbook,
  writableWorkspaces,
  t,
  onClose,
  onClone,
  onSuccessMessage,
}: ClonePlaybookModalProps) {
  const [targetKey, setTargetKey] = useState('');
  const [cloneName, setCloneName] = useState('');
  const [cloneSeason, setCloneSeason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !playbook) return;
    const preferred = writableWorkspaces.find((w) => !w.isCurrent) ?? writableWorkspaces[0];
    setTargetKey(preferred ? `${preferred.scopeType}:${preferred.scopeId}` : '');
    setCloneName(playbook.name);
    setCloneSeason(playbook.season);
    setErrorMsg(null);
  }, [open, playbook, writableWorkspaces]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !playbook) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetKey) return;
    const sepIdx = targetKey.indexOf(':');
    if (sepIdx <= 0) return;
    const targetScopeType = targetKey.slice(0, sepIdx) as PlaybookScopeType;
    const targetScopeId = targetKey.slice(sepIdx + 1);

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await onClone(playbook.id, {
        targetScopeType,
        targetScopeId,
        name: cloneName.trim() || undefined,
        season: cloneSeason.trim() || undefined,
      });
      onSuccessMessage?.(
        `${t('cloneSuccess')}: „${res.targetLabel}“ (${res.clonedPlays} Plays${
          res.clonedFormations > 0 ? `, ${res.clonedFormations} Formationen` : ''
        })`
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Klonen fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-xl border border-sl-border bg-sl-surface p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-sl-border pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <FolderSync className="h-4 w-4 text-sl-accent shrink-0" />
            <h3 className="text-sm font-semibold text-sl-heading truncate">{t('cloneTitle')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cancel')}
            className="rounded-md p-1 text-sl-muted hover:text-sl-primary hover:bg-sl-elevated"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-sl-danger bg-sl-canvas px-3 py-2 text-xs text-sl-danger-text">
            {errorMsg}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-sl-muted mb-1">{t('cloneTargetLabel')}</label>
            <select
              value={targetKey}
              onChange={(e) => setTargetKey(e.target.value)}
              className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
            >
              {writableWorkspaces.map((w) => (
                <option
                  key={`${w.scopeType}:${w.scopeId}`}
                  value={`${w.scopeType}:${w.scopeId}`}
                >
                  {w.label}
                  {w.isCurrent ? ' (aktuell)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-sl-muted mb-1">{t('cloneNewNameLabel')}</label>
              <input
                type="text"
                value={cloneName}
                maxLength={100}
                onChange={(e) => setCloneName(e.target.value)}
                className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-sl-muted mb-1">{t('cloneSeasonLabel')}</label>
              <input
                type="text"
                value={cloneSeason}
                maxLength={20}
                onChange={(e) => setCloneSeason(e.target.value)}
                className="w-full rounded-md border border-sl-border bg-sl-canvas px-2.5 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-sl-border pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={submitting || !targetKey}
            className="rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
          >
            {t('cloneAction')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface PlaybookVisibilityModalProps {
  open: boolean;
  playbook: PlaybookRecord | null;
  t: (key: string) => string;
  onClose: () => void;
  onSaveVisibility: (
    playbookId: string,
    payload: { visibility: PlaybookVisibility; sharedWith: string[] }
  ) => Promise<void>;
  onSuccessMessage?: (msg: string) => void;
}

export function PlaybookVisibilityModal({
  open,
  playbook,
  t,
  onClose,
  onSaveVisibility,
  onSuccessMessage,
}: PlaybookVisibilityModalProps) {
  const [visibility, setVisibility] = useState<PlaybookVisibility>('private');
  const [sharedUsersInput, setSharedUsersInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !playbook) return;
    setVisibility(playbook.visibility ?? 'private');
    setSharedUsersInput((playbook.sharedWith ?? []).join(', '));
    setErrorMsg(null);
  }, [open, playbook]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !playbook) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const sharedWith = sharedUsersInput
        .split(/[\s,;]+/)
        .map((s) => s.trim().replace(/^@/, '').toLowerCase())
        .filter(Boolean);
      await onSaveVisibility(playbook.id, { visibility, sharedWith });
      onSuccessMessage?.(t('visibilitySaved'));
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sichtbarkeit konnte nicht gespeichert werden.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-xl border border-sl-border bg-sl-surface p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-sl-border pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <Share2 className="h-4 w-4 text-sl-accent shrink-0" />
            <h3 className="text-sm font-semibold text-sl-heading truncate">
              {t('visibilityLabel')} · {playbook.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cancel')}
            className="rounded-md p-1 text-sl-muted hover:text-sl-primary hover:bg-sl-elevated"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-sl-danger bg-sl-canvas px-3 py-2 text-xs text-sl-danger-text">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              { value: 'private', label: t('visibilityPrivate') },
              { value: 'public_profile', label: t('visibilityPublicProfile') },
              { value: 'shared_users', label: t('visibilitySharedUsers') },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setVisibility(opt.value)}
              className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                visibility === opt.value
                  ? 'border-sl-accent bg-sl-elevated text-sl-heading'
                  : 'border-sl-border bg-sl-canvas text-sl-muted hover:text-sl-primary'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {visibility === 'shared_users' && (
          <input
            type="text"
            value={sharedUsersInput}
            onChange={(e) => setSharedUsersInput(e.target.value)}
            placeholder={t('sharedWithPlaceholder')}
            className="w-full rounded-md border border-sl-border bg-sl-canvas px-3 py-1.5 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
          />
        )}

        <div className="flex justify-end gap-2 border-t border-sl-border pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-sl-border px-3 py-1.5 text-xs text-sl-muted hover:text-sl-primary"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-sl-accent px-4 py-1.5 text-xs font-semibold text-sl-accent-contrast hover:bg-sl-accent-hover disabled:opacity-60"
          >
            {t('saveVisibility')}
          </button>
        </div>
      </form>
    </div>
  );
}
