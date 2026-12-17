import type { PlaybookExportRuntimeInfo } from '../domain/export.ts';

export interface PdfmeTemplateField {
  name: string;
  type: string;
  pageIndex?: number;
  readOnly?: boolean;
}

export interface PdfmeExportTemplate {
  id: string;
  scopeType: 'user' | 'space' | 'club' | 'team';
  name: string;
  description?: string;
  category?: string;
  domain?: string;
  targetModules?: string[];
  fields: PdfmeTemplateField[];
  pageCount?: number;
  updatedAt?: string;
}

export interface PdfmeDiscoveryResult {
  available: boolean;
  includedScopes: string[];
  templates: PdfmeExportTemplate[];
}

export const PDFME_MAX_RECORDS_PER_EXPORT = 50;

/**
 * Bestimmt den Gateway-Basis-Pfad für `sidelineos-pdfme` (SDK v3.0) anhand des aktiven Scopes.
 */
export function buildPdfmeExportBase(runtime: PlaybookExportRuntimeInfo): string {
  const spaceId = runtime.spaceId || (runtime.scopeType === 'space' ? runtime.scopeId : null);
  if (runtime.scopeType === 'user' || !spaceId) {
    return '/api/v3/plugins/pdfme/me/export';
  }
  return `/api/v3/plugins/pdfme/spaces/${encodeURIComponent(spaceId)}/export`;
}

/**
 * Leitet die Browser-Route der `pdfme`-App für den Handoff (`?handoff=...`) aus der aktuellen URL ab.
 */
export function resolvePdfmeAppUrl(
  openQuery: string,
  currentPathname?: string,
  runtime?: PlaybookExportRuntimeInfo
): string {
  const query = openQuery.startsWith('?') ? openQuery : `?${openQuery}`;
  const path = currentPathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');

  const replacedModule = path.replace(/\/modules\/playbook(\/.*)?$/, '/modules/pdfme');
  if (replacedModule !== path && replacedModule.endsWith('/modules/pdfme')) {
    return `${replacedModule}${query}`;
  }

  const replacedLegacy = path.replace(/\/playbook(\/.*)?$/, '/pdfme');
  if (replacedLegacy !== path && replacedLegacy.endsWith('/pdfme')) {
    return `${replacedLegacy}${query}`;
  }

  const spaceId = runtime?.spaceId || (runtime?.scopeType === 'space' ? runtime.scopeId : null);
  if (spaceId) {
    return `/spaces/${encodeURIComponent(spaceId)}/modules/pdfme${query}`;
  }
  return `/modules/pdfme${query}`;
}

/**
 * Prüft, ob `sidelineos-pdfme` verfügbar ist und lädt alle für `playbook` freigegebenen Vorlagen.
 * Bei `404`/`403` (nicht installiert oder deaktiviert) wird still `available: false` zurückgegeben.
 */
export async function fetchPdfmeTemplates(
  runtime: PlaybookExportRuntimeInfo,
  moduleId = 'playbook',
  fetchImpl: typeof fetch = fetch
): Promise<PdfmeDiscoveryResult> {
  try {
    const base = buildPdfmeExportBase(runtime);
    const res = await fetchImpl(
      `${base}/templates?module=${encodeURIComponent(moduleId)}`,
      { credentials: 'include' }
    );
    if (!res.ok) {
      return { available: false, includedScopes: [], templates: [] };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { available: false, includedScopes: [], templates: [] };
    }
    const data = (await res.json()) as {
      includedScopes?: string[];
      templates?: PdfmeExportTemplate[];
    };
    return {
      available: true,
      includedScopes: Array.isArray(data.includedScopes) ? data.includedScopes : [],
      templates: Array.isArray(data.templates) ? data.templates : [],
    };
  } catch {
    return { available: false, includedScopes: [], templates: [] };
  }
}

async function postWithReadOnlyFallback(
  runtime: PlaybookExportRuntimeInfo,
  subPath: string,
  payload: unknown,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const base = buildPdfmeExportBase(runtime);
  const init: RequestInit = {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  };

  let res = await fetchImpl(`${base}${subPath}`, init);

  // Archivierte (409) oder gesperrte (423) Spaces blockieren POST auf /spaces/:id -> Fallback auf /me
  const hasSpaceScope =
    runtime.scopeType === 'space' && Boolean(runtime.spaceId || runtime.scopeId);
  if ((res.status === 409 || res.status === 423) && hasSpaceScope) {
    res = await fetchImpl(`/api/v3/plugins/pdfme/me/export${subPath}`, init);
  }
  return res;
}

/**
 * Option A (Direkt-PDF): Rendert ein PDF über `sidelineos-pdfme` und liefert das fertige PDF-Blob.
 */
export async function renderPdfmeDirectPdf(
  runtime: PlaybookExportRuntimeInfo,
  params: {
    templateId: string;
    fileName: string;
    inputs: Record<string, unknown>[];
  },
  fetchImpl: typeof fetch = fetch
): Promise<{ blob: Blob; fileName: string; pageCount: number }> {
  if (params.inputs.length === 0) {
    throw new Error('Keine Plays zum Exportieren ausgewählt.');
  }
  if (params.inputs.length > PDFME_MAX_RECORDS_PER_EXPORT) {
    throw new Error(
      `pdfme unterstützt maximal ${PDFME_MAX_RECORDS_PER_EXPORT} Plays pro PDF-Export (aktuell ${params.inputs.length}). Bitte filtere das Playbook.`
    );
  }

  const res = await postWithReadOnlyFallback(
    runtime,
    `/templates/${encodeURIComponent(params.templateId)}/render`,
    {
      fileName: params.fileName,
      inputs: params.inputs,
    },
    fetchImpl
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      res.status === 413
        ? 'Die Exportdaten überschreiten das 10-MiB-Limit von pdfme. Bitte weniger Plays auswählen.'
        : errText || `pdfme-PDF-Export fehlgeschlagen (HTTP ${res.status}).`
    );
  }

  const data = (await res.json()) as {
    pdfBase64: string;
    fileName?: string;
    pageCount?: number;
  };
  const bin = atob(data.pdfBase64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const safeFileName = data.fileName || `${params.fileName}.pdf`;

  return {
    blob: new Blob([bytes], { type: 'application/pdf' }),
    fileName: safeFileName.endsWith('.pdf') ? safeFileName : `${safeFileName}.pdf`,
    pageCount: data.pageCount ?? params.inputs.length,
  };
}

/**
 * Option C (Handoff): Legt eine 30 Min. gültige Übergabe in `pdfme` an und liefert die Ziel-URL.
 */
export async function createPdfmeHandoff(
  runtime: PlaybookExportRuntimeInfo,
  params: {
    templateId: string;
    fileName: string;
    inputs: Record<string, unknown>[];
    sourceModule?: string;
  },
  fetchImpl: typeof fetch = fetch
): Promise<{ handoffId: string; openQuery: string; targetUrl: string; expiresAt?: string }> {
  if (params.inputs.length === 0) {
    throw new Error('Keine Plays zur Übergabe ausgewählt.');
  }
  if (params.inputs.length > PDFME_MAX_RECORDS_PER_EXPORT) {
    throw new Error(
      `pdfme unterstützt maximal ${PDFME_MAX_RECORDS_PER_EXPORT} Plays pro Übergabe (aktuell ${params.inputs.length}).`
    );
  }

  const res = await postWithReadOnlyFallback(
    runtime,
    '/handoffs',
    {
      templateId: params.templateId,
      sourceModule: params.sourceModule ?? 'playbook',
      fileName: params.fileName,
      inputs: params.inputs,
    },
    fetchImpl
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      res.status === 413
        ? 'Die Exportdaten überschreiten das 10-MiB-Limit von pdfme.'
        : errText || `pdfme-Übergabe fehlgeschlagen (HTTP ${res.status}).`
    );
  }

  const data = (await res.json()) as {
    handoffId: string;
    openQuery: string;
    expiresAt?: string;
  };
  return {
    handoffId: data.handoffId,
    openQuery: data.openQuery,
    targetUrl: resolvePdfmeAppUrl(data.openQuery, undefined, runtime),
    expiresAt: data.expiresAt,
  };
}
