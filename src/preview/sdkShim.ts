import type { SprachWoerterbuecher } from '@sidelineos/plugin-sdk';

/**
 * Lokaler SDK-Shim ausschließlich für die Vite-Vorschau.
 * Im produktiven Plugin-Build (dist/client.js) bleibt `@sidelineos/plugin-sdk`
 * extern und wird über die Core-ImportMap (`__SIDELINE_RUNTIME__`) aufgelöst.
 */
export function uebersetzeSchluessel(
  woerterbuecher: SprachWoerterbuecher,
  sprache: string | undefined,
  schluessel: string,
  variablen?: Record<string, string | number | undefined>
): string {
  const code = sprache === 'en' ? 'en' : 'de';
  const paket = woerterbuecher[code] ?? woerterbuecher.de;
  let text = paket[schluessel] ?? woerterbuecher.de[schluessel] ?? schluessel;
  if (variablen) {
    for (const [k, v] of Object.entries(variablen)) {
      if (v !== undefined) {
        text = text.replaceAll(`{{${k}}}`, String(v));
      }
    }
  }
  return text;
}

export function createPluginTranslator(
  woerterbuecher: SprachWoerterbuecher,
  locale?: string
) {
  return (schluessel: string, variablen?: Record<string, string | number | undefined>) =>
    uebersetzeSchluessel(woerterbuecher, locale, schluessel, variablen);
}
