import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  ChevronDown,
  FileUp,
  FolderSync,
  GitBranch,
  GitCompareArrows,
  Printer,
  Share2,
  Upload,
} from 'lucide-react';
import {
  buildTransferMenuSections,
  type TransferActionId,
  type TransferMenuContext,
  type TransferMenuItemSpec,
  type TransferMenuSectionSpec,
  type TransferScreen,
} from './transferMenuModel.ts';

export {
  buildTransferMenuSections,
  type TransferActionId,
  type TransferMenuContext,
  type TransferMenuItemSpec,
  type TransferMenuSectionSpec,
  type TransferScreen,
};

export interface TransferMenuProps {
  context: TransferMenuContext;
  t: (key: string) => string;
  onAction: (action: TransferActionId) => void;
}

function renderActionIcon(id: TransferActionId) {
  switch (id) {
    case 'export_play':
      return <Printer className="h-3.5 w-3.5 shrink-0" />;
    case 'export_book':
      return <BookOpen className="h-3.5 w-3.5 shrink-0" />;
    case 'import_book_json':
      return <Upload className="h-3.5 w-3.5 shrink-0" />;
    case 'import_play_md':
      return <FileUp className="h-3.5 w-3.5 shrink-0" />;
    case 'clone_book':
      return <FolderSync className="h-3.5 w-3.5 shrink-0" />;
    case 'share_visibility':
      return <Share2 className="h-3.5 w-3.5 shrink-0" />;
    case 'github_public':
      return <GitBranch className="h-3.5 w-3.5 shrink-0" />;
    case 'github_sync':
      return <GitCompareArrows className="h-3.5 w-3.5 shrink-0" />;
  }
}

export function TransferMenu({ context, t, onAction }: TransferMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const sections = buildTransferMenuSections(context);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          open
            ? 'border-sl-accent bg-sl-elevated text-sl-heading'
            : 'border-sl-border bg-sl-surface text-sl-primary hover:bg-sl-elevated'
        }`}
      >
        <ArrowUpDown className="h-3.5 w-3.5" />
        <span>{t('transferMenuLabel')}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-sl-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-sl-border bg-sl-surface shadow-xl z-40 py-1.5 divide-y divide-sl-border"
        >
          {sections.map((section) => (
            <div key={section.id} className="py-1.5 first:pt-1 last:pb-1">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-sl-muted">
                {t(section.titleKey)}
              </div>
              <div className="space-y-0.5 px-1.5">
                {section.items.map((item) => {
                  const reasonText = item.disabledReasonKey ? t(item.disabledReasonKey) : '';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      disabled={!item.enabled}
                      title={!item.enabled ? reasonText : undefined}
                      onClick={() => {
                        if (!item.enabled) return;
                        setOpen(false);
                        onAction(item.id);
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                        item.enabled
                          ? 'text-sl-primary hover:bg-sl-elevated hover:text-sl-heading cursor-pointer'
                          : 'text-sl-muted opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {renderActionIcon(item.id)}
                        <span className="truncate">{t(item.labelKey)}</span>
                      </span>
                      {!item.enabled && reasonText && (
                        <span className="text-[10px] text-sl-muted shrink-0 whitespace-nowrap">
                          {reasonText}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
