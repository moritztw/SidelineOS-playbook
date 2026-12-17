import type { PlaybookScopeType } from '../domain/types.ts';

export type TransferScreen = 'playbooks' | 'editor' | 'formations';

export type TransferActionId =
  | 'export_play'
  | 'export_book'
  | 'import_book_json'
  | 'import_play_md'
  | 'clone_book'
  | 'share_visibility'
  | 'github_public'
  | 'github_sync';

export interface TransferMenuContext {
  screen: TransferScreen;
  hasPlaybook: boolean;
  hasPlay: boolean;
  readOnly: boolean;
  workspaceType: PlaybookScopeType;
  canClone: boolean;
}

export interface TransferMenuItemSpec {
  id: TransferActionId;
  labelKey: string;
  enabled: boolean;
  disabledReasonKey?: string;
}

export interface TransferMenuSectionSpec {
  id: 'export' | 'import' | 'share' | 'github';
  titleKey: string;
  items: TransferMenuItemSpec[];
}

/**
 * Erzeugt die feste, screen-unabhängige Menüstruktur für „Import / Export“.
 * Nicht verfügbare Aktionen bleiben sichtbar, werden aber mit Begründung ausgegraut.
 */
export function buildTransferMenuSections(ctx: TransferMenuContext): TransferMenuSectionSpec[] {
  const canExportPlay = ctx.screen === 'editor' && ctx.hasPlay;
  const canExportBook = ctx.hasPlaybook;
  const canImportBook = !ctx.readOnly;
  const canImportPlay = !ctx.readOnly && ctx.hasPlaybook;
  const canCloneBook = ctx.hasPlaybook && ctx.canClone;
  const canShareVisibility =
    ctx.workspaceType === 'user' && !ctx.readOnly && ctx.hasPlaybook;
  const canUseGitHub = !ctx.readOnly;

  return [
    {
      id: 'export',
      titleKey: 'transferSectionExport',
      items: [
        {
          id: 'export_play',
          labelKey: 'transferExportPlay',
          enabled: canExportPlay,
          ...(canExportPlay ? {} : { disabledReasonKey: 'transferReasonEditorOnly' }),
        },
        {
          id: 'export_book',
          labelKey: 'transferExportBook',
          enabled: canExportBook,
          ...(canExportBook ? {} : { disabledReasonKey: 'transferReasonSelectBook' }),
        },
      ],
    },
    {
      id: 'import',
      titleKey: 'transferSectionImport',
      items: [
        {
          id: 'import_book_json',
          labelKey: 'transferImportBookJson',
          enabled: canImportBook,
          ...(canImportBook ? {} : { disabledReasonKey: 'transferReasonReadOnly' }),
        },
        {
          id: 'import_play_md',
          labelKey: 'transferImportPlayMd',
          enabled: canImportPlay,
          ...(canImportPlay
            ? {}
            : {
                disabledReasonKey: ctx.readOnly
                  ? 'transferReasonReadOnly'
                  : 'transferReasonSelectBook',
              }),
        },
      ],
    },
    {
      id: 'share',
      titleKey: 'transferSectionShare',
      items: [
        {
          id: 'clone_book',
          labelKey: 'transferCloneBook',
          enabled: canCloneBook,
          ...(canCloneBook
            ? {}
            : {
                disabledReasonKey: !ctx.hasPlaybook
                  ? 'transferReasonSelectBook'
                  : 'transferReasonNoTargetWorkspace',
              }),
        },
        {
          id: 'share_visibility',
          labelKey: 'transferShareVisibility',
          enabled: canShareVisibility,
          ...(canShareVisibility
            ? {}
            : {
                disabledReasonKey:
                  ctx.workspaceType !== 'user'
                    ? 'transferReasonPersonalOnly'
                    : ctx.readOnly
                      ? 'transferReasonReadOnly'
                      : 'transferReasonSelectBook',
              }),
        },
      ],
    },
    {
      id: 'github',
      titleKey: 'transferSectionGitHub',
      items: [
        {
          id: 'github_public',
          labelKey: 'transferGitHubPublic',
          enabled: canUseGitHub,
          ...(canUseGitHub ? {} : { disabledReasonKey: 'transferReasonReadOnly' }),
        },
        {
          id: 'github_sync',
          labelKey: 'transferGitHubSync',
          enabled: canUseGitHub,
          ...(canUseGitHub ? {} : { disabledReasonKey: 'transferReasonReadOnly' }),
        },
      ],
    },
  ];
}
