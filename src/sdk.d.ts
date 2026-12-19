declare module '@sidelineos/plugin-sdk' {
  import type { ComponentType, ReactNode } from 'react';

  export type UnterstuetzteSprache = 'de' | 'en';
  export type PluginId = string;
  export type SpaceKind =
    | 'club'
    | 'department'
    | 'team'
    | 'unit'
    | 'event'
    | 'group'
    | 'project';
  export type SpaceRolle = 'SPACE_ADMIN' | 'STAFF' | 'MEMBER' | 'GUEST';
  export type MitgliedschaftStatus = 'ACTIVE' | 'PENDING' | 'SUSPENDED';
  export type SpaceStatus = 'ACTIVE' | 'ARCHIVED' | 'LOCKED';
  export type SpaceVisibility = 'private' | 'org' | 'public';
  export type SpaceJoinPolicy = 'invite_only' | 'approval' | 'open';
  export type SpaceStorageMode = 'own' | 'inherit_parent';
  export type ScopeTyp = 'user' | 'space';
  export type PluginScopeEbene = 'user' | 'space' | 'global';
  export type SettingsPanelZiel = 'account' | 'space' | 'system';
  export type NotificationPrioritaet = 'info' | 'warning' | 'urgent';

  export type PrincipalRef =
    | `user:${string}`
    | `space:${string}`
    | `space-role:${string}:${SpaceRolle}`;

  export type GrantPermission = 'read' | 'comment' | 'write';

  export type PluginCatalogCategory =
    | 'core'
    | 'dev'
    | 'tactics'
    | 'creation'
    | 'organisation'
    | 'community'
    | 'data';

  export type PluginNavigationSection =
    | 'overview'
    | 'organisation'
    | 'tactics'
    | 'creation'
    | 'members'
    | 'community'
    | 'tools';

  export const SIDELINE_SDK_VERSION: '3.0';
  export type PluginSdkVersion = typeof SIDELINE_SDK_VERSION;

  export interface BenutzerKonto {
    uuid: string;
    benutzername: string;
    vollerName: string;
    email: string;
    istSysadmin: boolean;
    preferredLocale: UnterstuetzteSprache;
    preferredTheme?: string;
    actorUri?: string | null;
    homeInstance?: string | null;
    metadata: Record<string, unknown>;
    erstelltAm: string;
  }

  export interface SpaceKontext {
    id: string;
    parentSpaceId: string | null;
    rootSpaceId: string;
    depth: 0 | 1 | 2 | 3;
    slug: string;
    name: string;
    kind: SpaceKind;
    description: string;
    accentColor: string;
    visibility: SpaceVisibility;
    joinPolicy: SpaceJoinPolicy;
    memberListVisibility: 'members' | 'admins_only';
    status: SpaceStatus;
    lockOwnerNode?: string | null;
    lockExpiresAt?: string | null;
    inheritParentAdmins: boolean;
    storageMode: SpaceStorageMode;
    storageNodeId: string;
    storageQuotaBytes: number | null;
    storageUsedBytes: number;
    storageSoftLimitPercent: number;
    actorUri?: string | null;
    homeInstance?: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }

  export interface SpaceBreadcrumbEintrag {
    id: string;
    name: string;
    slug: string;
    kind: SpaceKind;
    depth: 0 | 1 | 2 | 3;
  }

  export interface MemberSpaceSummary {
    spaceId: string;
    parentSpaceId: string | null;
    rootSpaceId: string;
    depth: 0 | 1 | 2 | 3;
    slug: string;
    name: string;
    kind: SpaceKind;
    accentColor: string;
    status: SpaceStatus;
    effectiveRole: SpaceRolle;
    tags: string[];
  }

  export interface ActiveScope {
    type: ScopeTyp;
    spaceId?: string;
  }

  export interface SpaceLockInfo {
    ownerNode: string;
    expiresAt: string | null;
  }

  export type SidelineCssToken =
    | '--sl-color-scheme'
    | '--sl-bg-canvas'
    | '--sl-bg-topbar'
    | '--sl-bg-surface'
    | '--sl-bg-elevated'
    | '--sl-border'
    | '--sl-border-strong'
    | '--sl-text-heading'
    | '--sl-text-primary'
    | '--sl-text-muted'
    | '--sl-text-subtle'
    | '--sl-accent'
    | '--sl-accent-hover'
    | '--sl-accent-contrast'
    | '--sl-danger'
    | '--sl-danger-text'
    | '--sl-success'
    | '--sl-success-text'
    | '--sl-warning-text';

  export interface PluginThemePreset {
    id: string;
    name: string;
    beschreibung?: string;
    colorScheme: 'dark' | 'light';
    tokens: Partial<Record<SidelineCssToken, string>>;
    overrideTeamAccent?: boolean;
  }

  export type PluginIconName =
    | 'film'
    | 'book-open'
    | 'clipboard-check'
    | 'layers'
    | 'puzzle'
    | 'users'
    | 'hard-drive'
    | 'mail'
    | 'store'
    | 'git-branch'
    | 'shield'
    | 'calendar'
    | 'bar-chart-3'
    | 'activity'
    | 'share-2'
    | 'clock'
    | 'file-text'
    | 'globe';

  export type StandardPluginPermission =
    | 'db:plugin-schema'
    | 'storage:user-rw'
    | 'storage:space-rw'
    | 'notifications:send'
    | 'notifications:channel'
    | 'share:public-links'
    | 'grants:manage'
    | 'metrics:emit'
    | 'theme:presets'
    | 'ui:home-widget'
    | 'ui:profile-tab'
    | 'ui:entity-slot'
    | 'ui:entity-embed'
    | 'entities:data-export'
    | 'ui:account-panel'
    | 'ui:space-panel'
    | 'ui:system-panel';

  export type PrivilegiertePluginPermission =
    | 'storage:provider'
    | 'storage:driver'
    | 'core:org-manage'
    | 'core:users-manage'
    | 'core:plugins-manage'
    | 'core:storage-quota-manage'
    | 'core:storage-nodes-manage'
    | 'core:analytics-read'
    | 'core:space-lock'
    | 'public:routes'
    | 'dev:git-install';

  export type PluginPermission = StandardPluginPermission | PrivilegiertePluginPermission;

  export const PRIVILEGIERTE_CAPABILITIES: readonly PrivilegiertePluginPermission[];
  export function istPrivilegierteCapability(
    permission: PluginPermission
  ): permission is PrivilegiertePluginPermission;

  export type PluginSurfaceTyp = 'app' | 'headless' | 'system';

  export interface PluginSidebarItem {
    id: string;
    label: string;
    routeSegment: string;
    requiredRoles?: SpaceRolle[];
    badgeKey?: string;
  }

  export interface PluginSidebarGroup {
    id: string;
    label: string;
    items: PluginSidebarItem[];
  }

  export interface PluginSettingsPanelDef {
    id: string;
    target: SettingsPanelZiel;
    group: string;
    label: string;
    routeSegment: string;
    requiredRoles?: SpaceRolle[];
  }

  export interface PluginHomeWidgetDef {
    id: string;
    title: string;
    description?: string;
    scopes: ScopeTyp[];
    size?: 'sm' | 'md' | 'lg';
  }

  export interface PluginProfileTabDef {
    id: string;
    label: string;
    routeSegment: string;
  }

  export type EntityDisplayMode = 'chip' | 'card' | 'embed' | 'stage';
  export type EntityPresetSubjectMode = 'viewer' | 'space' | 'pin_creator' | 'member';
  export type PluginEntityKind = 'item' | 'preset';
  export type EntitySlotRegion = 'badge' | 'header-action' | 'sidebar' | 'panel' | 'tab';

  export interface PluginEntityQuickCreateDef {
    label: string;
    routeSegment: string;
  }

  export interface PluginEntityDef {
    type: string;
    kind: PluginEntityKind;
    presetId?: string;
    label: string;
    pluralLabel?: string;
    description?: string;
    icon?: PluginIconName;
    modes: EntityDisplayMode[];
    scopes: ScopeTyp[];
    pickerEnabled?: boolean;
    pinnableToHome?: boolean;
    defaultPinned?: boolean;
    defaultSpan?: 'half' | 'full';
    supportsLiveSync?: boolean;
    quickCreate?: PluginEntityQuickCreateDef;
    dataSchemas?: string[];
    allowedSubjectModes?: EntityPresetSubjectMode[];
    defaultSubjectMode?: EntityPresetSubjectMode;
  }

  export interface PluginEntitySlotDef {
    id: string;
    targetEntityType: string;
    label: string;
    labelEn?: string;
    order?: number;
    placement?: 'tab' | 'card';
    region?: EntitySlotRegion;
  }

  export interface PluginEntityRouteDef {
    entityType: string;
    routeTemplate: string;
  }

  export interface PluginPublicRouteDef {
    pathPrefix: string;
    label?: string;
  }

  export interface PluginGuestRouteDef {
    enabled: boolean;
    label?: string;
  }

  export type PluginNavigationLayout = 'standard' | 'wide';

  export interface PluginNavigationManifest {
    surface: PluginSurfaceTyp;
    scopes: PluginScopeEbene[];
    section?: PluginNavigationSection;
    order?: number;
    sidebarGroups?: PluginSidebarGroup[];
    settingsPanels?: PluginSettingsPanelDef[];
    defaultSidebarCollapsed?: boolean;
    layout?: PluginNavigationLayout;
  }

  export interface PluginManifest {
    id: PluginId;
    name: string;
    kurzbeschreibung: string;
    version: string;
    sdkVersion: '3.0';
    minCoreVersion: string;
    catalogCategory: PluginCatalogCategory;
    icon: PluginIconName;
    permissions: PluginPermission[];
    navigation: PluginNavigationManifest;
    storagePrefix?: string;
    repositoryUrl?: string;
    author?: string;
    themes?: PluginThemePreset[];
    widgets?: PluginHomeWidgetDef[];
    profileTabs?: PluginProfileTabDef[];
    entities?: PluginEntityDef[];
    entitySlots?: PluginEntitySlotDef[];
    entityRoutes?: PluginEntityRouteDef[];
    publicRoutes?: PluginPublicRouteDef[];
    guestRoute?: PluginGuestRouteDef;
  }

  export interface StorageMultipartPartRef {
    partNumber: number;
    etag: string;
  }

  export interface StoragePresignUploadParams {
    objectPath: string;
    contentType?: string;
    fileSizeBytes?: number;
    expiresInSeconds?: number;
    targetNodeId?: string;
  }

  export interface StoragePresignDownloadParams {
    objectPath: string;
    expiresInSeconds?: number;
    nodeId?: string;
  }

  export interface PluginStorageScope {
    readonly prefix: string;
    getSignedUploadUrl(
      params: StoragePresignUploadParams
    ): Promise<{ url: string; key: string; expiresIn: number; nodeId?: string }>;
    getSignedDownloadUrl(
      params: StoragePresignDownloadParams
    ): Promise<{ url: string; key: string; expiresIn: number; nodeId?: string }>;
    initiateMultipartUpload(params: {
      objectPath: string;
      contentType?: string;
      fileSizeBytes?: number;
      targetNodeId?: string;
    }): Promise<{ uploadId: string; key: string; maxFileSizeBytes: number; nodeId?: string }>;
    getSignedMultipartPartUrl(params: {
      objectPath: string;
      uploadId: string;
      partNumber: number;
      expiresInSeconds?: number;
      nodeId?: string;
    }): Promise<{ url: string; key: string; partNumber: number; expiresIn: number }>;
    completeMultipartUpload(params: {
      objectPath: string;
      uploadId: string;
      parts: StorageMultipartPartRef[];
      nodeId?: string;
    }): Promise<{ key: string; etag?: string; location?: string }>;
    abortMultipartUpload(params: {
      objectPath: string;
      uploadId: string;
      nodeId?: string;
    }): Promise<void>;
    deleteObject(objectPath: string, estimatedBytes?: number, nodeId?: string): Promise<void>;
  }

  export interface ResourceGrantRecord {
    id: string;
    pluginId: PluginId;
    resourceType: string;
    resourceId: string;
    ownerPrincipal: PrincipalRef;
    granteePrincipal: PrincipalRef;
    permission: GrantPermission;
    grantedBy: string | null;
    expiresAt: string | null;
    createdAt: string;
  }

  export interface PluginGrantsScope {
    grant(input: {
      resourceType: string;
      resourceId: string;
      grantee: PrincipalRef;
      permission?: GrantPermission;
      expiresAt?: string | null;
    }): Promise<ResourceGrantRecord>;
    revoke(input: {
      resourceType: string;
      resourceId: string;
      grantee: PrincipalRef;
    }): Promise<boolean>;
    listForResource(resourceType: string, resourceId: string): Promise<ResourceGrantRecord[]>;
    listAccessibleForCurrentUser(resourceType?: string): Promise<ResourceGrantRecord[]>;
    canCurrentUserAccess(
      resourceType: string,
      resourceId: string,
      minPermission?: GrantPermission
    ): Promise<boolean>;
  }

  export interface PluginMetricsScope {
    increment(metricKey: string, amount?: number): Promise<void>;
  }

  export interface PluginSearchResultItem {
    id: string;
    entityType: string;
    title: string;
    subtitle?: string;
    uri: string;
    spaceId?: string | null;
    badge?: string;
  }

  export interface EntitySummaryField {
    label: string;
    value: string;
  }

  export interface PickableEntityItem {
    uri: string;
    pluginId?: PluginId;
    entityType: string;
    id: string;
    title: string;
    subtitle?: string;
    badge?: string;
    icon?: PluginIconName;
    thumbnailUrl?: string;
    accentColor?: string;
    spaceId?: string | null;
    updatedAt?: string;
    dataSchemas?: string[];
  }

  export interface EntityResolveRequestItem {
    uri: string;
    entityType: string;
    id: string;
    config?: Record<string, unknown>;
    subjectMode?: EntityPresetSubjectMode;
    subjectUserUuid?: string | null;
  }

  export interface ResolvedEntitySummary {
    uri: string;
    pluginId: PluginId;
    entityType: string;
    id: string;
    accessible: boolean;
    title: string;
    subtitle?: string;
    badge?: string;
    icon?: PluginIconName;
    thumbnailUrl?: string;
    accentColor?: string;
    summaryFields?: EntitySummaryField[];
    unavailableReason?: 'FORBIDDEN' | 'NOT_FOUND' | 'UNAVAILABLE';
    resolvedTargetUri?: string;
    subjectMode?: EntityPresetSubjectMode;
    updatedAt?: string;
  }

  export interface EntityLiveSession {
    sessionId: string;
    role: 'presenter' | 'spectator';
    state: Record<string, unknown>;
    onStateChange?: (patch: Record<string, unknown>) => void;
  }

  export interface NotificationPayload {
    eventType: string;
    title: string;
    message: string;
    linkPath?: string;
    priority?: NotificationPrioritaet;
    recipientUserUuids?: string[];
    channels?: string[];
    metadata?: Record<string, unknown>;
  }

  export interface PluginNotificationScope {
    send(payload: NotificationPayload): Promise<{
      notificationIds: string[];
      recipientCount: number;
    }>;
  }

  export interface PluginLaufzeitKontext {
    pluginId: PluginId;
    activeScope: ActiveScope;
    space: SpaceKontext | null;
    spaceBreadcrumbs: SpaceBreadcrumbEintrag[];
    effectiveRole: SpaceRolle | null;
    userTags: string[];
    memberSpaces: readonly MemberSpaceSummary[];
    isReadOnly: boolean;
    lockInfo?: SpaceLockInfo | null;
    user: BenutzerKonto;
    activeView: string;
    navigateToView: (routeSegment: string) => void;
    navigateToUri?: (uri: string) => void;
    renderEntitySlots?: (params: {
      entityType: string;
      entityUri: string;
      entityMeta?: Record<string, unknown>;
      placement?: 'tab' | 'card';
      region?: EntitySlotRegion;
    }) => ReactNode;
    renderEntityAttachments?: (options: {
      sourceUri: string;
      spaceId?: string | null;
      title?: string;
      addButtonLabel?: string;
      allowedKinds?: PluginEntityKind[];
      editable?: boolean;
    }) => ReactNode;
    openEntityPicker?: (options: {
      title?: string;
      allowedKinds?: PluginEntityKind[];
      allowedEntityTypes?: string[];
      requiredDataSchema?: string;
      multiple?: boolean;
      onSelect: (items: PickableEntityItem[]) => void;
    }) => void;
    renderEntity?: (options: {
      uri: string;
      mode: EntityDisplayMode;
      config?: Record<string, unknown>;
      liveSession?: EntityLiveSession;
    }) => ReactNode;
    locale: UnterstuetzteSprache;
    apiBaseUrl: string;
    apiFetch: (subPfad: string, init?: RequestInit) => Promise<Response>;
  }

  export interface PluginAnsichtProps {
    ctx: PluginLaufzeitKontext;
  }

  export interface PluginHomeWidgetProps {
    widgetId: string;
    ctx: PluginLaufzeitKontext;
  }

  export interface PluginProfileTabProps {
    profileUser: Pick<BenutzerKonto, 'uuid' | 'benutzername' | 'vollerName'>;
    viewer?: BenutzerKonto | null;
    isOwner?: boolean;
    locale: UnterstuetzteSprache;
    apiFetch: (subPfad: string, init?: RequestInit) => Promise<Response>;
  }

  export interface PluginEntitySlotProps {
    slotId: string;
    entityType: string;
    entityUri: string;
    entityMeta?: Record<string, unknown>;
    ctx: PluginLaufzeitKontext;
  }

  export interface PluginPublicRouteProps {
    subPath: string;
    locale: UnterstuetzteSprache;
    publicApiFetch: (subPfad: string, init?: RequestInit) => Promise<Response>;
  }

  export interface PluginGuestViewProps {
    pluginId: PluginId;
    token: string;
    subPath: string;
    locale: UnterstuetzteSprache;
    guestApiFetch: (subPfad: string, init?: RequestInit) => Promise<Response>;
  }

  export interface PluginSettingsPanelProps {
    panelId: string;
    target: SettingsPanelZiel;
    space: SpaceKontext | null;
    user: BenutzerKonto;
    locale: UnterstuetzteSprache;
    apiFetch: (subPfad: string, init?: RequestInit) => Promise<Response>;
    onContextRefresh: () => Promise<void>;
  }

  export interface EntityEmbedProps {
    uri: string;
    entityType: string;
    id: string;
    mode: EntityDisplayMode;
    summary?: ResolvedEntitySummary | null;
    config?: Record<string, unknown>;
    subjectMode?: EntityPresetSubjectMode;
    subjectUserUuid?: string | null;
    liveSession?: EntityLiveSession;
    onOpen?: (uri: string) => void;
    ctx: PluginLaufzeitKontext;
  }

  export interface SidelinePlugin {
    manifest: PluginManifest;
    HauptAnsicht?: ComponentType<PluginAnsichtProps>;
    OeffentlicheAnsicht?: ComponentType<{ token: string; locale: UnterstuetzteSprache }>;
    HomeWidget?: ComponentType<PluginHomeWidgetProps>;
    ProfileTab?: ComponentType<PluginProfileTabProps>;
    EntitySlot?: ComponentType<PluginEntitySlotProps>;
    EntityEmbed?: ComponentType<EntityEmbedProps>;
    OeffentlicheRouteAnsicht?: ComponentType<PluginPublicRouteProps>;
    GuestAnsicht?: ComponentType<PluginGuestViewProps>;
    SettingsPanel?: ComponentType<PluginSettingsPanelProps>;
  }

  export interface PluginSqlMigration {
    name: string;
    sql: string;
  }

  export interface PluginDbScope {
    readonly schemaName: string;
    query<T = Record<string, unknown>>(
      sql: string,
      params?: unknown[]
    ): Promise<{ rows: T[]; rowCount: number }>;
  }

  export interface PluginBackendAnfrage {
    method: string;
    path: string;
    scope: 'user' | 'space' | 'system';
    params: Record<string, string>;
    query: Record<string, unknown>;
    body: unknown;
  }

  export interface PluginBackendAntwort {
    status: number;
    body: unknown;
  }

  export interface PluginBackendKontext {
    pluginId: PluginId;
    manifest: PluginManifest;
    activeScope: ActiveScope;
    db: PluginDbScope;
    storage?: PluginStorageScope;
    grants?: PluginGrantsScope;
    metrics?: PluginMetricsScope;
    notifications?: PluginNotificationScope;
    user: BenutzerKonto;
    locale: UnterstuetzteSprache;
    space: SpaceKontext | null;
    spaceBreadcrumbs: SpaceBreadcrumbEintrag[];
    effectiveRole: SpaceRolle | null;
    userTags: string[];
    memberSpaces: readonly MemberSpaceSummary[];
    isReadOnly: boolean;
    lockInfo?: SpaceLockInfo | null;
    hasPermission(permission: PluginPermission): boolean;
    hasApprovedCapability(capability: PrivilegiertePluginPermission): boolean;
  }

  export interface PluginPublicKontext {
    pluginId: PluginId;
    manifest: PluginManifest;
    viewer?: BenutzerKonto | null;
    findUserByUsername?: (username: string) => Promise<BenutzerKonto | null>;
    getSignedDownloadUrlForSpace?: (params: {
      spaceId: string;
      objectPath: string;
      expiresInSeconds?: number;
    }) => Promise<{ url: string; key: string; expiresIn: number }>;
    getSignedDownloadUrlForUser?: (params: {
      userUuid: string;
      objectPath: string;
      expiresInSeconds?: number;
    }) => Promise<{ url: string; key: string; expiresIn: number }>;
  }

  export interface PluginEntityHookKontext {
    pluginId: PluginId;
    manifest: PluginManifest;
    db: PluginDbScope;
    user: BenutzerKonto;
    activeScope: ActiveScope;
    space: SpaceKontext | null;
    effectiveRole?: SpaceRolle | null;
    userTags?: string[];
    memberSpaces: readonly MemberSpaceSummary[];
    grants?: PluginGrantsScope;
    locale?: UnterstuetzteSprache;
  }

  export interface SidelineBackendPlugin {
    manifest: PluginManifest;
    migrations?: PluginSqlMigration[];
    handleRequest?: (
      req: PluginBackendAnfrage,
      ctx: PluginBackendKontext
    ) => Promise<PluginBackendAntwort>;
    handlePublicRequest?: (
      req: Omit<PluginBackendAnfrage, 'params' | 'scope'>,
      db: PluginDbScope,
      publicCtx: PluginPublicKontext
    ) => Promise<PluginBackendAntwort>;
    searchEntities?: (
      query: string,
      ctx: PluginEntityHookKontext
    ) => Promise<readonly PluginSearchResultItem[]>;
    listPickableEntities?: (
      params: { query: string; entityType?: string; limit: number },
      ctx: PluginEntityHookKontext
    ) => Promise<readonly PickableEntityItem[]>;
    resolveEntities?: (
      params: { requests: readonly EntityResolveRequestItem[] },
      ctx: PluginEntityHookKontext
    ) => Promise<readonly ResolvedEntitySummary[]>;
    exportEntityData?: (
      params: { uri: string; entityType: string; id: string; schema: string },
      ctx: PluginEntityHookKontext
    ) => Promise<Record<string, unknown> | null>;
  }

  export function baueHomeSourceUri(scopeType: ScopeTyp, scopeId: string): string;
  export function parseSidelineUri(uri: string): {
    originInstance?: string;
    pluginId: string;
    entityType: string;
    id: string;
  } | null;
  export function formatSidelineUri(parts: {
    originInstance?: string;
    pluginId: string;
    entityType: string;
    id: string;
  }): string;
  export function definierePlugin(plugin: SidelinePlugin): SidelinePlugin;
  export function definiereBackendPlugin(plugin: SidelineBackendPlugin): SidelineBackendPlugin;
}

declare module '*.sql' {
  const sql: string;
  export default sql;
}
