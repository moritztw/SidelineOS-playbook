import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  PluginBackendKontext,
  PluginLaufzeitKontext,
  SpielerUnit,
  TeamRolle,
} from '@sidelineos/plugin-sdk';
import { Moon, Sun } from 'lucide-react';
import clientPlugin from '../client.tsx';
import backendPlugin from '../server.ts';
import { createInMemoryPlaybookDb } from './inMemoryDb.ts';

const DEMO_TEAM = {
  id: 'team_nord_falcons',
  name: 'Nord Falcons',
  kurzname: 'FAL',
  aktiveSaison: '2026',
  saisons: ['2026', '2025'],
  primaerFarbe: '#f59e0b',
  aktivierteModule: ['playbook'],
  customProfilFelder: [],
};

const DEMO_USER = {
  uuid: 'user_coach_moritz',
  benutzername: 'coach.moritz',
  vollerName: 'Moritz Weber',
  email: 'coach@nord-falcons.example',
  istSysadmin: true,
  erstelltAm: '2026-01-10T10:00:00.000Z',
  preferredLocale: 'de' as const,
  customProfilWerte: {},
};

/**
 * Lokaler SidelineOS-Core-Preview-Harness.
 * Leitet Plugin-Gateway-Requests (`/api/v1/plugins/playbook/teams/...`) direkt
 * an den echten `src/server.ts`-Handler mit In-Memory/LocalStorage-Datenbank weiter.
 */
export function SidelinePreviewHarness() {
  const [aktuellerTab, setAktuellerTab] = useState(clientPlugin.defaultTab ?? 'playbooks');
  const [rolle, setRolle] = useState<TeamRolle>('COACH');
  const [playerUnit, setPlayerUnit] = useState<'ALL' | SpielerUnit>('ALL');
  const [saison, setSaison] = useState<string>('2026');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const dbRef = useRef(
    createInMemoryPlaybookDb({
      storageKey: 'sidelineos_playbook_preview_v1',
      seedTeamId: DEMO_TEAM.id,
    })
  );

  // Aktuellen Rollen-/Unit-Kontext für den lokalen Fetch-Interceptor bereitstellen
  const runtimeStateRef = useRef({ rolle, playerUnit });
  runtimeStateRef.current = { rolle, playerUnit };

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('sl-theme-light');
    } else {
      root.classList.remove('sl-theme-light');
    }
  }, [theme]);

  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const prefix = `/api/v1/plugins/playbook/teams/`;
      const parsedUrl = new URL(urlStr, window.location.origin);

      if (parsedUrl.pathname.startsWith(prefix) && backendPlugin.handleRequest) {
        const rest = parsedUrl.pathname.slice(prefix.length);
        const slashIdx = rest.indexOf('/');
        const pluginPath = slashIdx >= 0 ? rest.slice(slashIdx) : '/';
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

        const { rolle: aktRolle, playerUnit: aktUnit } = runtimeStateRef.current;
        const backendCtx: PluginBackendKontext = {
          pluginId: 'playbook',
          manifest: backendPlugin.manifest,
          db: dbRef.current,
          user: DEMO_USER,
          locale: 'de',
          team: DEMO_TEAM,
          teamRolle: aktRolle,
          userUnits: aktUnit === 'ALL' ? [] : [aktUnit],
          hasPermission: (p) => backendPlugin.manifest.permissions.includes(p),
        };

        const result = await backendPlugin.handleRequest(
          {
            method: (init?.method ?? 'GET').toUpperCase(),
            path: pluginPath,
            params: {},
            query,
            body: parsedBody,
          },
          backendCtx
        );

        return new Response(JSON.stringify(result.body), {
          status: result.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return originalFetch(input, init);
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  const tabs = useMemo(
    () => clientPlugin.getTabs?.({ teamRolle: rolle, locale: 'de' }) ?? [],
    [rolle]
  );

  const ctx: PluginLaufzeitKontext = useMemo(
    () => ({
      team: DEMO_TEAM,
      aktiveTeamAnsicht: rolle,
      userUnits: playerUnit === 'ALL' ? [] : [playerUnit],
      gewaehlteSaison: saison,
      benutzer: DEMO_USER,
      locale: 'de',
      aktuellerTab,
      onTabWechseln: setAktuellerTab,
      onTeamSettingsOeffnen: () => {},
      onZurueckZurStartseite: () => setAktuellerTab('playbooks'),
    }),
    [rolle, playerUnit, saison, aktuellerTab]
  );

  return (
    <div className="min-h-screen bg-sl-canvas text-sl-primary flex flex-col">
      {/* SidelineOS TopBar (3-Zonen-Vertrag) */}
      <header className="playbook-screen-root sticky top-0 z-20 border-b border-sl-border bg-sl-topbar">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <span className="font-display text-base font-bold tracking-tight text-sl-heading whitespace-nowrap shrink-0">
            Sideline<span className="text-sl-accent">OS</span>
          </span>

          <nav className="flex items-center gap-6 text-sm font-medium">
            {tabs.map((tab) => {
              const active = tab.id === aktuellerTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAktuellerTab(tab.id)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-sl-accent text-sl-heading'
                      : 'border-transparent text-sl-muted hover:text-sl-primary'
                  }`}
                >
                  {tab.label}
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

      {/* Kompakte Kontext-Leiste für Team, Saison & Rollen-Test */}
      <div className="playbook-screen-root border-b border-sl-border bg-sl-surface/60">
        <div className="max-w-[1440px] mx-auto px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-sl-muted">
            <span className="font-medium text-sl-heading">{DEMO_TEAM.name}</span>
            <span aria-hidden="true">·</span>
            <span>Plugin: {clientPlugin.manifest.name}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-sl-muted">
              Saison
              <select
                value={saison}
                onChange={(e) => setSaison(e.target.value)}
                className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
              >
                <option value="2026">2026</option>
                <option value="2025">2025</option>
                <option value="ALL">Alle</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-sl-muted">
              Rolle
              <select
                value={rolle}
                onChange={(e) => setRolle(e.target.value as TeamRolle)}
                className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
              >
                <option value="TEAM_ADMIN">Team-Admin</option>
                <option value="COACH">Coach</option>
                <option value="PLAYER">Spieler (Lesen)</option>
              </select>
            </label>

            {rolle === 'PLAYER' && (
              <label className="inline-flex items-center gap-1.5 text-sl-muted">
                Unit
                <select
                  value={playerUnit}
                  onChange={(e) => setPlayerUnit(e.target.value as 'ALL' | SpielerUnit)}
                  className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
                >
                  <option value="ALL">Alle Units</option>
                  <option value="OFFENSE">Nur Offense</option>
                  <option value="DEFENSE">Nur Defense</option>
                  <option value="SPECIAL_TEAMS">Nur Special Teams</option>
                </select>
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Hauptbereich: direktes Rendering des SidelinePlugins */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {clientPlugin.renderMainView?.(ctx)}
      </main>
    </div>
  );
}
