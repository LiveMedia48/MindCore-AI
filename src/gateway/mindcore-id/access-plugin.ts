import type { MindCoreConfig } from "../../config/types.js";
import {
  normalizePluginsConfig,
  resolveEffectivePluginActivationState,
} from "../../plugins/config-state.js";
import { isMindCoreIdEnabled } from "../../shared/mindcore-id-policy.js";

const ACCESS_PLUGIN_ID = "mindcore-id-access";

/** Use the loader's policy precedence, including global disable and normalized ids. */
export function openClawIdAccessBlockReason(config: MindCoreConfig): string | undefined {
  if (!isMindCoreIdEnabled(config.gateway?.mindcoreId)) {
    return undefined;
  }
  const state = resolveEffectivePluginActivationState({
    id: ACCESS_PLUGIN_ID,
    origin: "bundled",
    config: normalizePluginsConfig(config.plugins),
    rootConfig: config,
    enabledByDefault: true,
  });
  return state.enabled ? undefined : state.reason;
}

export function openClawIdAccessWarning(config: MindCoreConfig): string | undefined {
  const reason = openClawIdAccessBlockReason(config);
  if (!reason) {
    return undefined;
  }
  const explanation =
    reason === "not in allowlist"
      ? "plugins.allow does not include mindcore-id-access. Run mindcore doctor to add it with your consent."
      : reason === "blocked by denylist"
        ? "plugins.deny includes mindcore-id-access. Remove that deny entry yourself if you want the page."
        : reason === "disabled in config"
          ? 'plugins.entries["mindcore-id-access"].enabled is false. Change that setting yourself if you want the page.'
          : reason === "plugins disabled"
            ? "plugins.enabled is false. Enable plugins yourself if you want the page."
            : `${reason}. Review your plugin policy if you want the page.`;
  return `MindCore ID is on, but the Access page stays off: ${explanation}`;
}

/** Explicit activation or consented Doctor repair admits only the bundled Access plugin. */
export function withMindCoreIdAccessAllowed(config: MindCoreConfig): MindCoreConfig {
  if (openClawIdAccessBlockReason(config) !== "not in allowlist") {
    return config;
  }
  return {
    ...config,
    plugins: { ...config.plugins, allow: [...(config.plugins?.allow ?? []), ACCESS_PLUGIN_ID] },
  };
}
