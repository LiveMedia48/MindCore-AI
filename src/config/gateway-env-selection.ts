import { collectConfigRuntimeEnvVars } from "./env-vars.js";
import type { MindCoreConfig } from "./types.js";

export const GATEWAY_CONFIG_SELECTION_ENV_KEYS: ReadonlySet<string> = new Set([
  "ANDROID_DATA",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "MINDCORE_AGENT_DIR",
  "MINDCORE_CONFIG_PATH",
  "MINDCORE_HOME",
  "MINDCORE_INCLUDE_ROOTS",
  "MINDCORE_CONFIG_READONLY",
  "MINDCORE_NIX_MODE",
  "MINDCORE_OAUTH_DIR",
  "MINDCORE_PACKAGE_DIR",
  "MINDCORE_PROFILE",
  "MINDCORE_STATE_DIR",
  "MINDCORE_WORKSPACE_DIR",
  "PI_CODING_AGENT_DIR",
  "PREFIX",
  "USERPROFILE",
]);

/** Rejects config.env changes that would retarget a running Gateway process. */
export function assertGatewayConfigEnvSelectionUnchanged(
  previousConfig: MindCoreConfig,
  nextConfig: MindCoreConfig,
): void {
  const normalize = (config: MindCoreConfig) =>
    new Map(
      Object.entries(collectConfigRuntimeEnvVars(config)).map(([key, value]) => [
        key.toUpperCase(),
        value,
      ]),
    );
  const previous = normalize(previousConfig);
  const next = normalize(nextConfig);
  for (const key of GATEWAY_CONFIG_SELECTION_ENV_KEYS) {
    if (previous.get(key) !== next.get(key)) {
      throw new Error(
        `Config env cannot change process-stable Gateway selector ${key} during reload. Restart with the target environment instead.`,
      );
    }
  }
}
