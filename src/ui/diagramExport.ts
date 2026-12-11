import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ExportVisualStyle } from '../domain/export.ts';
import type { PlayDiagram } from '../domain/types.ts';
import { FieldSvg } from './FieldSvg.tsx';

export interface RenderedDiagramSvg {
  svgMarkup: string;
  width: number;
  height: number;
}

/**
 * Rendert ein `FieldSvg` isoliert im Offscreen-DOM und liefert ein eigenständiges,
 * überall darstellbares SVG-Dokument inkl. `xmlns`, `width`, `height` und XML-Header.
 */
export function renderDiagramToSvg(
  diagram: PlayDiagram,
  style: ExportVisualStyle = 'field'
): RenderedDiagramSvg {
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '-10000px';
  host.style.pointerEvents = 'none';
  host.setAttribute('aria-hidden', 'true');
  document.body.appendChild(host);

  const root = createRoot(host);
  try {
    flushSync(() => {
      root.render(
        React.createElement(FieldSvg, {
          diagram,
          printMode: style === 'print',
          interactive: false,
          readOnly: true,
        })
      );
    });

    const svgEl = host.querySelector('svg');
    if (!svgEl) {
      throw new Error('SVG-Diagramm konnte nicht erzeugt werden.');
    }

    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.removeAttribute('class');

    const vb = (clone.getAttribute('viewBox') || '0 0 1120 760')
      .trim()
      .split(/\s+/)
      .map(Number);
    const width = Number.isFinite(vb[2]) && vb[2] > 0 ? Math.round(vb[2]) : 1120;
    const height = Number.isFinite(vb[3]) && vb[3] > 0 ? Math.round(vb[3]) : 760;

    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));

    // Inline-Stil für saubere Darstellung in externen SVG-Viewern (Inkscape, Illustrator, Browser)
    clone.setAttribute(
      'style',
      `background:${style === 'print' ? '#ffffff' : '#0f5132'};font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;`
    );

    const serialized = new XMLSerializer().serializeToString(clone);
    return {
      svgMarkup: `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`,
      width,
      height,
    };
  } finally {
    root.unmount();
    host.remove();
  }
}

/**
 * Rasterisiert ein `FieldSvg` clientseitig über `<canvas>` in ein hochauflösendes PNG.
 */
export async function renderDiagramToPng(
  diagram: PlayDiagram,
  style: ExportVisualStyle = 'field',
  options?: { maxWidthPx?: number; scale?: number }
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const { svgMarkup, width, height } = renderDiagramToSvg(diagram, style);
  const scale = options?.scale ?? 2;
  const maxWidthPx = options?.maxWidthPx ?? 2000;
  const targetWidth = Math.min(Math.round(width * scale), maxWidthPx);
  const targetHeight = Math.max(1, Math.round((height / width) * targetWidth));

  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('SVG konnte nicht in PNG konvertiert werden.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      throw new Error('Canvas-2D-Kontext ist nicht verfügbar.');
    }

    ctx2d.fillStyle = style === 'print' ? '#ffffff' : '#0f5132';
    ctx2d.fillRect(0, 0, targetWidth, targetHeight);
    ctx2d.drawImage(img, 0, 0, targetWidth, targetHeight);

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('PNG-Blob konnte nicht erzeugt werden.'));
      }, 'image/png');
    });

    return { blob, dataUrl, width: targetWidth, height: targetHeight };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Löst einen sicheren Client-Download aus (Blob oder Text). */
export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
