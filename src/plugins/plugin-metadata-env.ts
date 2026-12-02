import { tryProcessCwd } from "../infra/safe-cwd.js";
import { shouldTrustTestBundledPluginsDirOverride } from "./bundled-dir.js";
import {
  hasActivePluginInstallRoots,
  resolveActivePluginInstallRoots,
} from "./install-root-context.js";
import { hashJson } from "./installed-plugin-index-hash.js";

const PLUGIN_METADATA_ENV_KEYS = [
  "ANDROID_DATA",
  "APPDATA",
  "HOME",
  "MINDCORE_BUNDLED_PLUGINS_DIR",
  "MINDCORE_COMPATIBILITY_HOST_VERSION",
  "MINDCORE_CONFIG_PATH",
  "MINDCORE_DEV_SOURCE_ROOT",
  "MINDCORE_DISABLE_BUNDLED_PLUGINS",
  "MINDCORE_DISABLE_BUNDLED_SOURCE_OVERLAYS",
  "MINDCORE_HOME",
  "MINDCORE_NIX_MODE",
  "MINDCORE_STATE_DIR",
  "PREFIX",
  "USERPROFILE",
  "XDG_CONFIG_HOME",
] as const;

/** Compares discovery namespaces without resolving or probing filesystem roots. */
export function resolvePluginMetadataEnvFingerprint(env: NodeJS.ProcessEnv = process.env): string {
  return hashJson({
    env: Object.fromEntries(
      PLUGIN_METADATA_ENV_KEYS.flatMap((key) => {
        const value = env[key];
        return value === undefined ? [] : [[key, value]];
      }),
    ),
    installRoots: hasActivePluginInstallRoots() ? resolveActivePluginInstallRoots() : undefined,
    trustBundledPluginsDirOverride: shouldTrustTestBundledPluginsDirOverride(env),
    cwd: tryProcessCwd(),
  });
}
