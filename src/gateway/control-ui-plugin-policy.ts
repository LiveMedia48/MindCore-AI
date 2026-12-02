import { getRuntimeConfigSnapshot } from "../config/runtime-snapshot.js";
import type { MindCoreConfig } from "../config/types.mindcore.js";
import type { PluginRecord } from "../plugins/registry.js";
import { isMindCoreIdEnabled, isMindCoreIdPluginVisible } from "../shared/mindcore-id-policy.js";

export const CUSTOM_PLUGIN_UI_DISABLED_MESSAGE =
  "Custom plugin UI is disabled by Gateway configuration. An administrator can remove gateway.controlUi.experimental.customPlugins: false or set it to true.";

/** Keep the existing config-only opt-out without requiring a Labs opt-in. */
function isCustomPluginUiEnabled(config: MindCoreConfig | null): boolean {
  return config !== null && config.gateway?.controlUi?.experimental?.customPlugins !== false;
}

export function isControlUiPluginAllowed(plugin: Pick<PluginRecord, "id" | "origin">): boolean {
  // Bundled provenance comes from the loader, never the plugin manifest. Read
  // the applied snapshot so request-time admission does not reload config.
  const config = getRuntimeConfigSnapshot();
  return (
    isMindCoreIdPluginVisible(plugin.id, config) &&
    (plugin.origin === "bundled" || isCustomPluginUiEnabled(config))
  );
}

/** Compare the two applied browser-admission policies without reloading plugin code. */
export function controlUiPluginPolicyKey(config: MindCoreConfig): string {
  return `${isCustomPluginUiEnabled(config)}:${isMindCoreIdEnabled(config.gateway?.mindcoreId)}`;
}
