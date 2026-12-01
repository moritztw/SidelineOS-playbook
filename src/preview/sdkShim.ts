import type { SidelineBackendPlugin, SidelinePlugin } from '@sidelineos/plugin-sdk';

/**
 * Lokaler SDK-v2.0-Shim ausschließlich für die Vite-Vorschau und lokale Tests.
 * Im produktiven Plugin-Build (dist/client.js / dist/server.js) bleibt
 * `@sidelineos/plugin-sdk` extern und wird über den SidelineOS-Core aufgelöst.
 */
export const SIDELINE_SDK_VERSION = '2.0';

export function definierePlugin(plugin: SidelinePlugin): SidelinePlugin {
  return plugin;
}

export function definiereBackendPlugin(plugin: SidelineBackendPlugin): SidelineBackendPlugin {
  return plugin;
}
