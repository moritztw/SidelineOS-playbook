import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MemberSpaceSummary,
  PluginBackendKontext,
  PluginLaufzeitKontext,
  SpaceBreadcrumbEintrag,
  SpaceKontext,
  SpaceRolle,
  SpaceStatus,
} from '@sidelineos/plugin-sdk';
import { Moon, Sun } from 'lucide-react';
import clientPlugin from '../client.tsx';
import backendPlugin from '../server.ts';
import { createInMemoryPlaybookDb, createInMemoryStorageScope } from './inMemoryDb.ts';

const DEMO_SPACES: SpaceKontext[] = [
  {
    id: 'space_nord_falcons_club',
    parentSpaceId: null,
    rootSpaceId: 'space_nord_falcons_club',
    depth: 0,
    slug: 'nord-falcons',
    name: 'Nord Falcons e.V.',
    kind: 'club',
    description: 'Gesamtverein Nord Falcons',
    accentColor: '#f59e0b',
    visibility: 'org',
    joinPolicy: 'invite_only',
    memberListVisibility: 'members',
    status: 'ACTIVE',
    inheritParentAdmins: true,
    storageMode: 'own',
    storageNodeId: 'local-preview',
    storageQuotaBytes: null,
    storageUsedBytes: 0,
    storageSoftLimitPercent: 90,
    metadata: {},
    createdAt: '2026-01-01T10:00:00.000Z',
  },
  {
    id: 'team_nord_falcons',
    parentSpaceId: 'space_nord_falcons_club',
    rootSpaceId: 'space_nord_falcons_club',
    depth: 1,
    slug: 'seniors',
    name: 'Nord Falcons Seniors',
    kind: 'team',
    description: 'Herren Tackle Football',
    accentColor: '#f59e0b',
    visibility: 'private',
    joinPolicy: 'invite_only',
    memberListVisibility: 'members',
    status: 'ACTIVE',
    inheritParentAdmins: true,
    storageMode: 'inherit_parent',
    storageNodeId: 'local-preview',
    storageQuotaBytes: null,
    storageUsedBytes: 0,
    storageSoftLimitPercent: 90,
    metadata: {},
    createdAt: '2026-01-05T10:00:00.000Z',
  },
  {
    id: 'unit_nord_falcons_offense',
    parentSpaceId: 'team_nord_falcons',
    rootSpaceId: 'space_nord_falcons_club',
    depth: 2,
    slug: 'offense',
    name: 'Seniors Offense Unit',
    kind: 'unit',
    description: 'Offense-Gruppe (Depth 2)',
    accentColor: '#f59e0b',
    visibility: 'private',
    joinPolicy: 'invite_only',
    memberListVisibility: 'members',
    status: 'ACTIVE',
    inheritParentAdmins: true,
    storageMode: 'inherit_parent',
    storageNodeId: 'local-preview',
    storageQuotaBytes: null,
    storageUsedBytes: 0,
    storageSoftLimitPercent: 90,
    metadata: {},
    createdAt: '2026-01-06T10:00:00.000Z',
  },
  {
    id: 'team_nord_falcons_u19',
    parentSpaceId: 'space_nord_falcons_club',
    rootSpaceId: 'space_nord_falcons_club',
    depth: 1,
    slug: 'u19',
    name: 'Nord Falcons U19',
    kind: 'team',
    description: 'Jugend U19',
    accentColor: '#38bdf8',
    visibility: 'private',
    joinPolicy: 'invite_only',
    memberListVisibility: 'members',
    status: 'ACTIVE',
    inheritParentAdmins: true,
    storageMode: 'inherit_parent',
    storageNodeId: 'local-preview',
    storageQuotaBytes: null,
    storageUsedBytes: 0,
    storageSoftLimitPercent: 90,
    metadata: {},
    createdAt: '2026-01-06T10:00:00.000Z',
  },
];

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

type PreviewMode =
  | 'space:team_nord_falcons'
  | 'space:unit_nord_falcons_offense'
  | 'space:team_nord_falcons_u19'
  | 'space:space_nord_falcons_club'
  | 'user'
  | 'profile';

function buildBreadcrumbs(space: SpaceKontext | null): SpaceBreadcrumbEintrag[] {
  if (!space) return [];
  const trail: SpaceBreadcrumbEintrag[] = [];
  let cursor: SpaceKontext | undefined = space;
  while (cursor) {
    trail.unshift({
      id: cursor.id,
      name: cursor.name,
      slug: cursor.slug,
      kind: cursor.kind,
      depth: cursor.depth,
    });
    cursor = cursor.parentSpaceId
      ? DEMO_SPACES.find((s) => s.id === cursor!.parentSpaceId)
      : undefined;
  }
  return trail;
}

/**
 * Lokaler SidelineOS-Core-Preview-Harness (SDK v3.0 — Unified Space Model).
 * Simuliert 3-stufigen Space-Baum (Verein -> Team -> Unit), persönlichen Bereich,
 * Profil-Tab, Rollen (`SPACE_ADMIN`, `STAFF`, `MEMBER`, `GUEST`), Tags sowie
 * Space-Status (`ACTIVE`, `ARCHIVED` 409, `LOCKED` 423).
 */
export function SidelinePreviewHarness() {
  const sidebarItems =
    clientPlugin.manifest.navigation.sidebarGroups?.flatMap((g) => g.items) ?? [];
  const [activeView, setActiveView] = useState(sidebarItems[0]?.routeSegment ?? 'playbooks');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('space:team_nord_falcons');
  const [rolle, setRolle] = useState<SpaceRolle>('STAFF');
  const [userTag, setUserTag] = useState<string>('ALL');
  const [spaceStatus, setSpaceStatus] = useState<SpaceStatus>('ACTIVE');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const dbRef = useRef(
    createInMemoryPlaybookDb({
      storageKey: 'sidelineos_playbook_preview_v4',
      seedTeamId: 'team_nord_falcons',
      seedUser: { uuid: DEMO_USER.uuid, username: DEMO_USER.benutzername },
    })
  );

  const storageRef = useRef(createInMemoryStorageScope('spaces/team_nord_falcons/playbook'));

  const runtimeStateRef = useRef({ previewMode, rolle, userTag, spaceStatus });
  runtimeStateRef.current = { previewMode, rolle, userTag, spaceStatus };

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('sl-theme-light');
    } else {
      root.classList.remove('sl-theme-light');
    }
  }, [theme]);

  useEffect(() => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (originalDescriptor && !originalDescriptor.configurable && !originalDescriptor.writable) {
      return undefined;
    }

    const originalFetch = window.fetch.bind(window);
    const patchedFetch: typeof window.fetch = async (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      const urlStr =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const handled = storageRef.current.handleSignedFetch(urlStr, init);
      if (handled) return handled;
      return originalFetch(input, init);
    };

    try {
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        writable: true,
        value: patchedFetch,
      });
    } catch {
      return undefined;
    }

    return () => {
      try {
        if (originalDescriptor) {
          Object.defineProperty(window, 'fetch', originalDescriptor);
        } else {
          Object.defineProperty(window, 'fetch', {
            configurable: true,
            writable: true,
            value: originalFetch,
          });
        }
      } catch {
        // Ignorieren, falls window.fetch fixiert wurde
      }
    };
  }, []);

  const buildMemberSpaces = useCallback(
    (aktRolle: SpaceRolle, aktStatus: SpaceStatus, aktSpaceId: string | null): MemberSpaceSummary[] =>
      DEMO_SPACES.map((s) => ({
        spaceId: s.id,
        parentSpaceId: s.parentSpaceId,
        rootSpaceId: s.rootSpaceId,
        depth: s.depth,
        slug: s.slug,
        name: s.name,
        kind: s.kind,
        accentColor: s.accentColor,
        status: s.id === aktSpaceId ? aktStatus : 'ACTIVE',
        effectiveRole: aktRolle,
        tags: [],
      })),
    []
  );

  const apiFetch = useCallback(
    async (subPfad: string, init?: RequestInit): Promise<Response> => {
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

      const {
        previewMode: aktMode,
        rolle: aktRolle,
        userTag: aktTag,
        spaceStatus: aktStatus,
      } = runtimeStateRef.current;

      const isUserScope = aktMode === 'user';
      const selectedBase =
        DEMO_SPACES.find((s) => aktMode === `space:${s.id}`) ?? DEMO_SPACES[1];
      const activeSpace: SpaceKontext | null = isUserScope
        ? null
        : {
            ...selectedBase,
            status: aktStatus,
            lockOwnerNode: aktStatus === 'LOCKED' ? 'camp-mirror-01' : null,
            lockExpiresAt:
              aktStatus === 'LOCKED'
                ? new Date(Date.now() + 3600_000).toISOString()
                : null,
          };

      const isReadOnly =
        !isUserScope && (aktStatus !== 'ACTIVE' || aktRolle === 'GUEST');

      const backendCtx: PluginBackendKontext = {
        pluginId: 'playbook',
        manifest: backendPlugin.manifest,
        activeScope: isUserScope
          ? { type: 'user' }
          : { type: 'space', spaceId: activeSpace!.id },
        db: dbRef.current,
        storage: storageRef.current.scope,
        user: DEMO_USER,
        locale: 'de',
        space: activeSpace,
        spaceBreadcrumbs: buildBreadcrumbs(activeSpace),
        effectiveRole: isUserScope ? null : aktRolle,
        userTags: isUserScope || aktTag === 'ALL' ? [] : [aktTag],
        memberSpaces: buildMemberSpaces(aktRolle, aktStatus, activeSpace?.id ?? null),
        isReadOnly,
        lockInfo:
          !isUserScope && aktStatus === 'LOCKED'
            ? {
                ownerNode: 'camp-mirror-01',
                expiresAt: activeSpace?.lockExpiresAt ?? null,
              }
            : null,
        hasPermission: (p) => backendPlugin.manifest.permissions.includes(p),
        hasApprovedCapability: () => false,
      };

      const result = await backendPlugin.handleRequest(
        {
          method: (init?.method ?? 'GET').toUpperCase(),
          path: parsedUrl.pathname,
          scope: isUserScope ? 'user' : 'space',
          params: isUserScope ? {} : { spaceId: activeSpace!.id },
          query,
          body: parsedBody,
        },
        backendCtx
      );

      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { 'Content-Type': 'application/json' },
      });
    },
    [buildMemberSpaces]
  );

  const publicApiFetch = useCallback(async (subPfad: string, init?: RequestInit): Promise<Response> => {
    if (!backendPlugin.handlePublicRequest) {
      return new Response(JSON.stringify({ fehler: 'Kein Public-Handler' }), { status: 500 });
    }
    const normalized = subPfad.startsWith('/') ? subPfad : `/${subPfad}`;
    const parsedUrl = new URL(normalized, 'http://local.sideline');
    const query: Record<string, string> = {};
    parsedUrl.searchParams.forEach((v, k) => {
      query[k] = v;
    });

    const result = await backendPlugin.handlePublicRequest(
      {
        method: (init?.method ?? 'GET').toUpperCase(),
        path: parsedUrl.pathname,
        query,
        body: undefined,
      },
      dbRef.current,
      {
        pluginId: 'playbook',
        manifest: backendPlugin.manifest,
        viewer: DEMO_USER,
        findUserByUsername: async (username) =>
          username.toLowerCase() === DEMO_USER.benutzername.toLowerCase() ? DEMO_USER : null,
      }
    );

    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }, []);

  const isUserScope = previewMode === 'user';
  const activeSpaceBase =
    DEMO_SPACES.find((s) => previewMode === `space:${s.id}`) ?? DEMO_SPACES[1];

  const activeSpace: SpaceKontext | null = useMemo(
    () =>
      isUserScope
        ? null
        : {
            ...activeSpaceBase,
            status: spaceStatus,
            lockOwnerNode: spaceStatus === 'LOCKED' ? 'camp-mirror-01' : null,
            lockExpiresAt:
              spaceStatus === 'LOCKED'
                ? new Date(Date.now() + 3600_000).toISOString()
                : null,
          },
    [isUserScope, activeSpaceBase, spaceStatus]
  );

  const breadcrumbs = useMemo(() => buildBreadcrumbs(activeSpace), [activeSpace]);

  const ctx: PluginLaufzeitKontext = useMemo(
    () => ({
      pluginId: 'playbook',
      activeScope: isUserScope
        ? { type: 'user' }
        : { type: 'space', spaceId: activeSpaceBase.id },
      space: activeSpace,
      spaceBreadcrumbs: breadcrumbs,
      effectiveRole: isUserScope ? null : rolle,
      userTags: isUserScope || userTag === 'ALL' ? [] : [userTag],
      memberSpaces: buildMemberSpaces(rolle, spaceStatus, activeSpace?.id ?? null),
      isReadOnly: !isUserScope && (spaceStatus !== 'ACTIVE' || rolle === 'GUEST'),
      lockInfo:
        !isUserScope && spaceStatus === 'LOCKED'
          ? {
              ownerNode: 'camp-mirror-01',
              expiresAt: activeSpace?.lockExpiresAt ?? null,
            }
          : null,
      user: DEMO_USER,
      activeView,
      navigateToView: setActiveView,
      navigateToUri: (uri: string) => {
        if (uri.includes('/editor')) setActiveView('editor');
        else if (uri.includes('/formations')) setActiveView('formations');
        else setActiveView('playbooks');
      },
      locale: 'de',
      apiBaseUrl: isUserScope
        ? '/api/v3/plugins/playbook/me'
        : `/api/v3/plugins/playbook/spaces/${activeSpaceBase.id}`,
      apiFetch,
    }),
    [
      isUserScope,
      activeSpaceBase,
      activeSpace,
      breadcrumbs,
      buildMemberSpaces,
      rolle,
      userTag,
      spaceStatus,
      activeView,
      apiFetch,
    ]
  );

  const HauptAnsicht = clientPlugin.HauptAnsicht;
  const ProfileTab = clientPlugin.ProfileTab;

  return (
    <div className="min-h-screen bg-sl-canvas text-sl-primary flex flex-col">
      {/* SidelineOS TopBar */}
      <header className="playbook-screen-root sticky top-0 z-20 border-b border-sl-border bg-sl-topbar">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <span className="font-display text-base font-bold tracking-tight text-sl-heading whitespace-nowrap shrink-0">
            Sideline<span className="text-sl-accent">OS</span>
            <span className="ml-2 font-mono text-[10px] font-normal text-sl-muted">SDK 3.0</span>
          </span>

          {previewMode !== 'profile' && (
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
          )}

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

      {/* Kompakte Kontext-Leiste für Unified Space Model, Rollen, Tags & Status (ACTIVE / ARCHIVED / LOCKED) */}
      <div className="playbook-screen-root border-b border-sl-border bg-sl-surface/60">
        <div className="max-w-[1440px] mx-auto px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-sl-muted">
            <label className="inline-flex items-center gap-1.5">
              Kontext
              <select
                value={previewMode}
                onChange={(e) => setPreviewMode(e.target.value as PreviewMode)}
                className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs font-medium text-sl-heading"
              >
                <option value="space:space_nord_falcons_club">Club (0): Nord Falcons e.V.</option>
                <option value="space:team_nord_falcons">↳ Team (1): Nord Falcons Seniors</option>
                <option value="space:unit_nord_falcons_offense">↳↳ Unit (2): Seniors Offense</option>
                <option value="space:team_nord_falcons_u19">↳ Team (1): Nord Falcons U19</option>
                <option value="user">Persönlich (/me): {DEMO_USER.vollerName}</option>
                <option value="profile">Profil-Tab: /u/{DEMO_USER.benutzername}</option>
              </select>
            </label>
            {breadcrumbs.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sl-subtle">
                  {breadcrumbs.map((b) => b.name).join(' › ')}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{clientPlugin.manifest.name} v{clientPlugin.manifest.version}</span>
          </div>

          {previewMode.startsWith('space:') && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-sl-muted">
                Rolle
                <select
                  value={rolle}
                  onChange={(e) => setRolle(e.target.value as SpaceRolle)}
                  className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
                >
                  <option value="SPACE_ADMIN">SPACE_ADMIN</option>
                  <option value="STAFF">STAFF (Coach)</option>
                  <option value="MEMBER">MEMBER (Lesen)</option>
                  <option value="GUEST">GUEST (Gast)</option>
                </select>
              </label>

              {(rolle === 'MEMBER' || rolle === 'GUEST') && (
                <label className="inline-flex items-center gap-1.5 text-sl-muted">
                  Tag
                  <select
                    value={userTag}
                    onChange={(e) => setUserTag(e.target.value)}
                    className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
                  >
                    <option value="ALL">Alle Tags</option>
                    <option value="Offense">Offense</option>
                    <option value="Defense">Defense</option>
                    <option value="Special Teams">Special Teams</option>
                  </select>
                </label>
              )}

              <label className="inline-flex items-center gap-1.5 text-sl-muted">
                Status
                <select
                  value={spaceStatus}
                  onChange={(e) => setSpaceStatus(e.target.value as SpaceStatus)}
                  className="rounded border border-sl-border bg-sl-canvas px-2 py-0.5 text-xs text-sl-primary"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="ARCHIVED">ARCHIVED (409)</option>
                  <option value="LOCKED">LOCKED (423)</option>
                </select>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Hauptbereich: direktes Rendering des SDK-v3.0-Plugins */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-4">
        {previewMode === 'profile' ? (
          ProfileTab ? (
            <ProfileTab
              profileUser={{
                uuid: DEMO_USER.uuid,
                benutzername: DEMO_USER.benutzername,
                vollerName: DEMO_USER.vollerName,
              }}
              viewer={DEMO_USER}
              isOwner
              locale="de"
              apiFetch={publicApiFetch}
            />
          ) : null
        ) : HauptAnsicht ? (
          <HauptAnsicht ctx={ctx} />
        ) : null}
      </main>
    </div>
  );
}
