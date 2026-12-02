import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClubKontext,
  PluginBackendKontext,
  PluginLaufzeitKontext,
  TeamKontext,
  TeamRolle,
} from '@sidelineos/plugin-sdk';
import { Moon, Sun } from 'lucide-react';
import clientPlugin from '../client.tsx';
import backendPlugin from '../server.ts';
import { createInMemoryPlaybookDb, createInMemoryStorageScope } from './inMemoryDb.ts';

const DEMO_CLUB: ClubKontext = {
  id: 'club_nord_falcons',
  slug: 'nord-falcons',
  name: 'Nord Falcons e.V.',
  speicher: {
    nodeId: 'local-preview',
    quotaBytes: null,
    usedBytes: 0,
    softLimitPercent: 80,
    auslastungProzent: null,
    softLimitErreicht: false,
    hardLimitErreicht: false,
  },
  metadata: {},
  erstelltAm: '2026-01-01T10:00:00.000Z',
};

const DEMO_TEAM: TeamKontext = {
  id: 'team_nord_falcons',
  clubId: DEMO_CLUB.id,
  slug: 'seniors',
  name: 'Nord Falcons Seniors',
  status: 'ACTIVE',
  akzentFarbe: '#f59e0b',
  metadata: {},
  erstelltAm: '2026-01-05T10:00:00.000Z',
};

const DEMO_USER = {
  uuid: 'user_coach_moritz',
  benutzername: 'coach.moritz',
  vollerName: 'Moritz Weber',
  email: 'coach@nord-falcons.example',
  istSysadmin: true,
  preferredLocale: 'de' as const,
  metadata: {},
  erstelltAm: '2026-01-10T10:00:00.000Z',
};

/**
 * Lokaler SidelineOS-Core-v0.2.0-Preview-Harness (SDK v2.0).
 * Simuliert Sidebar-Navigation, `ctx.apiFetch` (`/api/v2/plugins/playbook/teams/...`),
 * Rollen (`TEAM_ADMIN` | `STAFF` | `MEMBER`), `isReadOnly` (Archivierung), `userGroups`
 * sowie einen In-Memory-Storage-Provider für Presigned `.play.md`-Uploads.
 */
export function SidelinePreviewHarness() {
  const sidebarItems =
    clientPlugin.manifest.navigation.sidebarGroups?.flatMap((g) => g.items) ?? [];
  const [activeView, setActiveView] = useState(sidebarItems[0]?.routeSegment ?? 'playbooks');
  const [rolle, setRolle] = useState<TeamRolle>('STAFF');
  const [userGroup, setUserGroup] = useState<string>('ALL');
  const [isArchived, setIsArchived] = useState<boolean>(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const dbRef = useRef(
    createInMemoryPlaybookDb({
      storageKey: 'sidelineos_playbook_preview_v2',
      seedTeamId: DEMO_TEAM.id,
    })
  );

  const storageRef = useRef(createInMemoryStorageScope(`teams/${DEMO_TEAM.id}/playbook`));

  const runtimeStateRef = useRef({ rolle, userGroup, isArchived });
  runtimeStateRef.current = { rolle, userGroup, isArchived };

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('sl-theme-light');
    } else {
      root.classList.remove('sl-theme-light');
    }
  }, [theme]);

  // Lokalen Presigned-Storage-Endpoint (/__preview_storage__/...) für echte PUT/GET-Flows abfangen
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const urlStr =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const handled = storageRef.current.handleSignedFetch(urlStr, init);
      if (handled) return handled;
      return originalFetch(input, init);
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  const apiFetch = useCallback(async (subPfad: string, init?: RequestInit): Promise<Response> => {
    if (!backendPlugin.handleRequest) {
      return new Response(JSON.stringify({ fehler: 'Kein Backend-Handler' }), { status: 500 });
    }
    const normalized = subPfad.startsWith('/') ? subPfad : `/${subPfad}`;
    const parsedUrl = new URL(normalized, 'http://local.sideline');
    const query: Record<string, string> = {};
    parsedUrl.searchParams.forEach((v, k) => {
      query[k] = v;
    });

    let parsedBody: unknown = undefined;
    if (typeof init?.body === 'string' && init.body.length > 0) {
      try {
        parsedBody = JSON.parse(init.body);
      } catch {
        parsedBody = init.body;
      }
    }

    const { rolle: aktRolle, userGroup: aktGrp, isArchived: archived } = runtimeStateRef.current;
    const team: TeamKontext = {
      ...DEMO_TEAM,
      status: archived ? 'ARCHIVED' : 'ACTIVE',
    };

    const backendCtx: PluginBackendKontext = {
      pluginId: 'playbook',
      manifest: backendPlugin.manifest,
      db: dbRef.current,
      storage: storageRef.current.scope,
      user: DEMO_USER,
      locale: 'de',
      club: DEMO_CLUB,
      team,
      isReadOnly: archived,
      clubRolle: aktRolle === 'TEAM_ADMIN' ? 'CLUB_ADMIN' : 'CLUB_MEMBER',
      effektiveTeamRolle: aktRolle,
      userGroups: aktGrp === 'ALL' ? [] : [aktGrp],
      hasPermission: (p) => backendPlugin.manifest.permissions.includes(p),
      hasApprovedCapability: () => false,
    };

    const result = await backendPlugin.handleRequest(
      {
        method: (init?.method ?? 'GET').toUpperCase(),
        path: parsedUrl.pathname,
        scope: 'team',
        params: { teamId: team.id },
        query,
        body: parsedBody,
      },
      backendCtx
    );

    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }, []);

  const ctx: PluginLaufzeitKontext = useMemo(
    () => ({
      pluginId: 'playbook',
      club: DEMO_CLUB,
      team: {
        ...DEMO_TEAM,
        status: isArchived ? 'ARCHIVED' : 'ACTIVE',
      },
      isReadOnly: isArchived,
      clubRolle: rolle === 'TEAM_ADMIN' ? 'CLUB_ADMIN' : 'CLUB_MEMBER',
      effektiveTeamRolle: rolle,
      user: DEMO_USER,
      userGroups: userGroup === 'ALL' ? [] : [userGroup],
      activeView,
      navigateToView: setActiveView,
      locale: 'de',
      apiBaseUrl: `/api/v2/plugins/playbook/teams/${DEMO_TEAM.id}`,
      apiFetch,
    }),
    [rolle, userGroup, isArchived, activeView, apiFetch]
  );

  const HauptAnsicht = clientPlugin.HauptAnsicht;
  const containerBreiteKlasse =
    clientPlugin.manifest.navigation.layout === 'wide' ? 'w-full' : 'max-w-[1440px] mx-auto w-full';

  return (
    <div className="min-h-screen bg-sl-canvas text-sl-primary flex flex-col">
      {/* SidelineOS TopBar */}
      <header className="playbook-screen-root sticky top-0 z-20 border-b border-sl-border bg-sl-topbar">
        <div className={`${containerBreiteKlasse} px-6 h-14 flex items-center justify-between gap-8`}>
          <span className="font-display text-base font-bold tracking-tight text-sl-heading whitespace-nowrap shrink-0">
            Sideline<span className="text-sl-accent">OS</span>
            <span className="ml-2 font-mono text-[10px] font-normal text-sl-muted">SDK 2.0</span>
          </span>

          <nav className="flex items-center gap-6 text-sm font-medium">
            {sidebarItems.map((item) => {
              const active = item.routeSegment === activeView;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.routeSegment)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-sl-accent text-sl-heading'
                      : 'border-transparent text-sl-muted hover:text-sl-primary'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sl-border bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-primary hover:bg-sl-elevated transition-colors whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {theme === 'dark' ? 'Hell' : 'Dunkel'}
          </button>
        </div>
      </header>

      {/* Kompakte Kontext-Leiste für Rollen-, Gruppen- & Archiv-Test (SDK v2.0) */}
      <div className="playbook-screen-root border-b border-sl-border bg-sl-surface/60">
        <div className={`${containerBreiteKlasse} px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs`}>
          <div className="flex items-center gap-2 text-sl-muted">
            <span className="font-medium text-sl-heading">{DEMO_TEAM.name}</span>
            <span aria-hidden="true">·</span>
            <span>{clientPlugin.manifest.name} v{clientPlugin.manifest.version}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-sl-muted">
              Rolle
              <select
                value={rolle}
                onChange={(e) => setRolle(e.target.value as TeamRolle)}
                className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
              >
                <option value="TEAM_ADMIN">TEAM_ADMIN</option>
                <option value="STAFF">STAFF (Coach)</option>
                <option value="MEMBER">MEMBER (Lesen)</option>
              </select>
            </label>

            {rolle === 'MEMBER' && (
              <label className="inline-flex items-center gap-1.5 text-sl-muted">
                Gruppe
                <select
                  value={userGroup}
                  onChange={(e) => setUserGroup(e.target.value)}
                  className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
                >
                  <option value="ALL">Alle Gruppen</option>
                  <option value="Offense">Offense</option>
                  <option value="Defense">Defense</option>
                  <option value="Special Teams">Special Teams</option>
                </select>
              </label>
            )}

            <label className="inline-flex items-center gap-1.5 text-sl-muted cursor-pointer">
              <input
                type="checkbox"
                checked={isArchived}
                onChange={(e) => setIsArchived(e.target.checked)}
                className="accent-sl-accent"
              />
              Archiviert (Read-Only)
            </label>
          </div>
        </div>
      </div>

      {/* Hauptbereich: direktes Rendering des SDK-v2.0-Plugins */}
      <main className={`flex-1 ${containerBreiteKlasse} min-w-0 px-3 sm:px-6 py-4`}>
        {HauptAnsicht ? <HauptAnsicht ctx={ctx} /> : null}
      </main>
    </div>
  );
}
