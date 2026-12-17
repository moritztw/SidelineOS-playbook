import React from 'react';
import {
  Check,
  Circle,
  Hash,
  Minus,
  MoveUpRight,
  Square,
  Trash2,
  Triangle,
  Type,
  X,
} from 'lucide-react';
import {
  ANNOTATION_COLOR_PALETTE,
  DEFAULT_ANNOTATION_COLOR,
  DEFAULT_ANNOTATION_FONT_SIZE,
  DEFAULT_ANNOTATION_STROKE_WIDTH,
  type AnnotationAnchor,
  type AnnotationKind,
  type AnnotationStrokeStyle,
  type DiagramAnnotation,
} from '../domain/annotations.ts';

interface GeneralToolPanelProps {
  activeTool: AnnotationKind | null;
  strokeStyle: AnnotationStrokeStyle;
  color: string;
  strokeWidth: number;
  filled: boolean;
  draftPointCount: number;
  selectedAnnotation: DiagramAnnotation | null;
  selectedJoint?: AnnotationAnchor | null;
  canRemoveSelectedJoint?: boolean;
  branchingActive?: boolean;
  locale: 'de' | 'en';
  t: (key: string) => string;
  onSelectTool: (tool: AnnotationKind | null) => void;
  onChangeStrokeStyle: (style: AnnotationStrokeStyle) => void;
  onChangeColor: (color: string) => void;
  onChangeStrokeWidth: (width: number) => void;
  onToggleFilled: () => void;
  onFinishDraft: () => void;
  onCancelDraft: () => void;
  onUpdateAnnotation: (id: string, updater: (ann: DiagramAnnotation) => DiagramAnnotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onRemoveSelectedJoint?: () => void;
}

function TLineIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <line x1="2" y1="13" x2="11.5" y2="4.5" strokeLinecap="round" />
      <line x1="8.5" y1="2" x2="14" y2="7.5" strokeLinecap="round" />
    </svg>
  );
}

const STROKE_WIDTH_PRESETS = [
  { label: 'S', value: 1.8 },
  { label: 'M', value: DEFAULT_ANNOTATION_STROKE_WIDTH },
  { label: 'L', value: 3.8 },
];

const FONT_SIZE_PRESETS = [
  { label: 'S', value: 11 },
  { label: 'M', value: DEFAULT_ANNOTATION_FONT_SIZE },
  { label: 'L', value: 17 },
];

export function GeneralToolPanel({
  activeTool,
  strokeStyle,
  color,
  strokeWidth,
  filled,
  draftPointCount,
  selectedAnnotation,
  selectedJoint,
  canRemoveSelectedJoint,
  branchingActive,
  locale,
  t,
  onSelectTool,
  onChangeStrokeStyle,
  onChangeColor,
  onChangeStrokeWidth,
  onToggleFilled,
  onFinishDraft,
  onCancelDraft,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onRemoveSelectedJoint,
}: GeneralToolPanelProps) {
  const tools: Array<{
    kind: AnnotationKind;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { kind: 'arrow', label: t('toolArrow'), Icon: MoveUpRight },
    { kind: 'line', label: t('toolLine'), Icon: Minus },
    { kind: 'tbar', label: t('toolTLine'), Icon: TLineIcon },
    { kind: 'text', label: t('toolText'), Icon: Type },
    { kind: 'badge', label: t('toolBadge'), Icon: Hash },
    { kind: 'rect', label: t('toolRect'), Icon: Square },
    { kind: 'triangle', label: t('toolTriangle'), Icon: Triangle },
    { kind: 'ellipse', label: t('toolEllipse'), Icon: Circle },
  ];

  const isPathTool = activeTool === 'arrow' || activeTool === 'line' || activeTool === 'tbar';
  const isShapeTool = activeTool === 'rect' || activeTool === 'triangle' || activeTool === 'ellipse';
  const selectedIsPath =
    selectedAnnotation?.kind === 'arrow' ||
    selectedAnnotation?.kind === 'line' ||
    selectedAnnotation?.kind === 'tbar';
  const selectedIsShape =
    selectedAnnotation?.kind === 'rect' ||
    selectedAnnotation?.kind === 'triangle' ||
    selectedAnnotation?.kind === 'ellipse';

  const showStrokeOptions = isPathTool || isShapeTool || selectedIsPath || selectedIsShape;
  const showFillToggle = isShapeTool || selectedIsShape;
  const showControls = Boolean(activeTool || selectedAnnotation || selectedJoint);

  const effectiveStyle: AnnotationStrokeStyle =
    selectedAnnotation && (selectedIsPath || selectedIsShape)
      ? selectedAnnotation.strokeStyle ?? 'solid'
      : strokeStyle;
  const effectiveColor = selectedAnnotation?.color ?? color;
  const effectiveWidth =
    selectedAnnotation && (selectedIsPath || selectedIsShape)
      ? selectedAnnotation.strokeWidth ?? DEFAULT_ANNOTATION_STROKE_WIDTH
      : strokeWidth;
  const effectiveFilled =
    selectedAnnotation && selectedIsShape ? Boolean(selectedAnnotation.filled) : filled;

  const handleStylePick = (nextStyle: AnnotationStrokeStyle) => {
    onChangeStrokeStyle(nextStyle);
    if (selectedAnnotation && (selectedIsPath || selectedIsShape)) {
      onUpdateAnnotation(selectedAnnotation.id, (ann) => {
        if (ann.kind === 'text' || ann.kind === 'badge' || ann.kind === 'equipment') return ann;
        return {
          ...ann,
          strokeStyle: nextStyle === 'solid' ? undefined : nextStyle,
        };
      });
    }
  };

  const handleColorPick = (nextColor: string) => {
    onChangeColor(nextColor);
    if (selectedAnnotation) {
      onUpdateAnnotation(selectedAnnotation.id, (ann) => ({
        ...ann,
        color: nextColor === DEFAULT_ANNOTATION_COLOR ? undefined : nextColor,
      }));
    }
  };

  const handleWidthPick = (nextWidth: number) => {
    onChangeStrokeWidth(nextWidth);
    if (selectedAnnotation && (selectedIsPath || selectedIsShape)) {
      onUpdateAnnotation(selectedAnnotation.id, (ann) => {
        if (ann.kind === 'text' || ann.kind === 'badge' || ann.kind === 'equipment') return ann;
        return {
          ...ann,
          strokeWidth: nextWidth === DEFAULT_ANNOTATION_STROKE_WIDTH ? undefined : nextWidth,
        };
      });
    }
  };

  const handleFillToggle = () => {
    onToggleFilled();
    if (selectedAnnotation && selectedIsShape) {
      onUpdateAnnotation(selectedAnnotation.id, (ann) =>
        ann.kind === 'rect' || ann.kind === 'triangle' || ann.kind === 'ellipse'
          ? { ...ann, filled: ann.filled ? undefined : true }
          : ann
      );
    }
  };

  return (
    <section className="space-y-2 pb-3 border-b border-sl-border">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-sl-muted">
          {t('generalToolsTitle')}
        </span>
        {activeTool && (
          <button
            type="button"
            onClick={() => onSelectTool(null)}
            className="text-[10px] text-sl-muted hover:text-sl-heading inline-flex items-center gap-0.5"
          >
            <X className="h-3 w-3" />
            {t('cancel')}
          </button>
        )}
      </div>

      {/* 2×4 Raster: Pfeil, Linie, T-Linie, Text / Nr.-Badge, Rechteck, Dreieck, Ellipse */}
      <div className="grid grid-cols-4 gap-1">
        {tools.map(({ kind, label, Icon }) => {
          const isActive = activeTool === kind;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onSelectTool(isActive ? null : kind)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 text-[10px] font-medium transition-colors ${
                isActive
                  ? 'border-sl-accent bg-sl-accent text-sl-accent-contrast'
                  : 'border-sl-border bg-sl-canvas text-sl-primary hover:border-sl-accent hover:text-sl-heading'
              }`}
              title={label}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Aktiver Zeichenhinweis / Optionen / Selektierte Annotation */}
      {showControls && (
        <div className="rounded-lg border border-sl-border bg-sl-canvas/70 p-2 space-y-2">
          {/* Zeichenstatus für Polylinien / Abzweigungen */}
          {isPathTool && (
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] text-sl-muted">
                {branchingActive && draftPointCount === 1
                  ? t('jointBranchingHint')
                  : draftPointCount === 0
                    ? t('drawGeneralPathHint')
                    : `${draftPointCount} ${t('drawGeneralPoints')}`}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={draftPointCount < 2}
                  onClick={onFinishDraft}
                  className="inline-flex items-center gap-0.5 rounded bg-sl-accent px-2 py-0.5 text-[10px] font-semibold text-sl-accent-contrast disabled:opacity-40"
                >
                  <Check className="h-3 w-3" />
                  {t('finishDrawing')}
                </button>
                {draftPointCount > 0 && (
                  <button
                    type="button"
                    onClick={onCancelDraft}
                    className="rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-muted hover:text-sl-heading"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Aktives Gelenk (auf Linie oder Spieler-Route) -> nahtlose Abzweigung */}
          {selectedJoint && !isPathTool && (
            <div className="flex items-center justify-between gap-2 rounded border border-sl-accent/40 bg-sl-surface/80 px-2 py-1">
              <span className="text-[10px] text-sl-primary">{t('jointSelectedHint')}</span>
              {canRemoveSelectedJoint && onRemoveSelectedJoint && (
                <button
                  type="button"
                  onClick={onRemoveSelectedJoint}
                  className="shrink-0 rounded border border-sl-border px-1.5 py-0.5 text-[10px] text-sl-danger-text hover:bg-sl-elevated"
                >
                  {t('removeJoint')}
                </button>
              )}
            </div>
          )}

          {/* Platzierungshinweis für Text, Badge & Formen */}
          {activeTool && !isPathTool && (
            <p className="text-[10px] text-sl-muted">{t('placeGeneralItemHint')}</p>
          )}

          {/* Linienstil: Durchgezogen | Gestrichelt | Gewellt */}
          {showStrokeOptions && (
            <div className="space-y-1">
              <div className="grid grid-cols-3 gap-1">
                {(['solid', 'dashed', 'wavy'] as AnnotationStrokeStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => handleStylePick(style)}
                    className={`rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                      effectiveStyle === style
                        ? 'border-sl-accent bg-sl-surface text-sl-heading'
                        : 'border-sl-border text-sl-muted hover:text-sl-primary'
                    }`}
                  >
                    {style === 'solid'
                      ? t('strokeSolid')
                      : style === 'dashed'
                        ? t('strokeDashed')
                        : t('strokeWavy')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Farben, Linienstärke & Füllung */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              {ANNOTATION_COLOR_PALETTE.map((swatch) => {
                const isPicked = effectiveColor.toLowerCase() === swatch.value;
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    onClick={() => handleColorPick(swatch.value)}
                    title={locale === 'en' ? swatch.labelEn : swatch.labelDe}
                    className={`h-4 w-4 rounded-full border transition-transform ${
                      isPicked ? 'scale-115 ring-2 ring-sl-accent border-sl-canvas' : 'border-sl-border'
                    }`}
                    style={{ backgroundColor: swatch.value }}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              {showStrokeOptions &&
                STROKE_WIDTH_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleWidthPick(preset.value)}
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-mono ${
                      Math.abs(effectiveWidth - preset.value) < 0.3
                        ? 'border-sl-accent bg-sl-surface text-sl-heading font-semibold'
                        : 'border-sl-border text-sl-muted hover:text-sl-primary'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}

              {showFillToggle && (
                <button
                  type="button"
                  onClick={handleFillToggle}
                  className={`rounded border px-1.5 py-0.5 text-[10px] ${
                    effectiveFilled
                      ? 'border-sl-accent bg-sl-surface text-sl-heading font-semibold'
                      : 'border-sl-border text-sl-muted hover:text-sl-primary'
                  }`}
                >
                  {t('shapeFill')}
                </button>
              )}
            </div>
          </div>

          {/* Detail-Steuerung für ausgewählte Annotation */}
          {selectedAnnotation && (
            <div className="space-y-1.5 border-t border-sl-border pt-1.5">
              {selectedAnnotation.kind === 'text' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={80}
                    value={selectedAnnotation.text}
                    onChange={(e) =>
                      onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                        ann.kind === 'text' ? { ...ann, text: e.target.value } : ann
                      )
                    }
                    className="flex-1 min-w-0 rounded border border-sl-border bg-sl-surface px-2 py-1 text-xs text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                  <div className="flex items-center gap-0.5 shrink-0">
                    {FONT_SIZE_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() =>
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.kind === 'text'
                              ? {
                                  ...ann,
                                  fontSize: p.value === DEFAULT_ANNOTATION_FONT_SIZE ? undefined : p.value,
                                }
                              : ann
                          )
                        }
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-mono ${
                          (selectedAnnotation.fontSize ?? DEFAULT_ANNOTATION_FONT_SIZE) === p.value
                            ? 'border-sl-accent bg-sl-surface text-sl-heading font-semibold'
                            : 'border-sl-border text-sl-muted'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedAnnotation.kind === 'badge' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-sl-muted">{t('badgeNumberLabel')}</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={selectedAnnotation.number}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                      onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                        ann.kind === 'badge' ? { ...ann, number: val } : ann
                      );
                    }}
                    className="w-16 rounded border border-sl-border bg-sl-surface px-2 py-0.5 text-xs font-mono text-sl-primary focus:border-sl-accent focus:outline-none"
                  />
                </div>
              )}

              {selectedIsShape &&
                (selectedAnnotation.kind === 'rect' ||
                  selectedAnnotation.kind === 'triangle' ||
                  selectedAnnotation.kind === 'ellipse') && (
                  <div className="grid grid-cols-2 gap-2 text-[10px] text-sl-muted">
                    <label className="space-y-0.5">
                      <span className="flex justify-between">
                        <span>{t('zoneWidthLabel')}</span>
                        <span className="font-mono text-sl-primary">{selectedAnnotation.width} yd</span>
                      </span>
                      <input
                        type="range"
                        min={2}
                        max={30}
                        step={0.5}
                        value={selectedAnnotation.width}
                        onChange={(e) =>
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.kind === 'rect' || ann.kind === 'triangle' || ann.kind === 'ellipse'
                              ? { ...ann, width: Number(e.target.value) }
                              : ann
                          )
                        }
                        className="w-full accent-sl-accent"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="flex justify-between">
                        <span>{t('shapeHeightLabel')}</span>
                        <span className="font-mono text-sl-primary">{selectedAnnotation.height} yd</span>
                      </span>
                      <input
                        type="range"
                        min={2}
                        max={30}
                        step={0.5}
                        value={selectedAnnotation.height}
                        onChange={(e) =>
                          onUpdateAnnotation(selectedAnnotation.id, (ann) =>
                            ann.kind === 'rect' || ann.kind === 'triangle' || ann.kind === 'ellipse'
                              ? { ...ann, height: Number(e.target.value) }
                              : ann
                          )
                        }
                        className="w-full accent-sl-accent"
                      />
                    </label>
                  </div>
                )}

              {selectedIsPath && (
                <p className="text-[10px] text-sl-muted">{t('jointInsertHint')}</p>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onDeleteAnnotation(selectedAnnotation.id)}
                  className="inline-flex items-center gap-1 rounded border border-sl-border px-2 py-0.5 text-[10px] text-sl-danger-text hover:bg-sl-elevated"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{t('deleteBlock')}</span>
                  <kbd className="ml-0.5 rounded border border-sl-border bg-sl-canvas px-1 text-[9px] font-mono text-sl-muted">
                    {t('deleteHotkeyHint')}
                  </kbd>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
