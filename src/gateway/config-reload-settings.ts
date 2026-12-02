import type { GatewayReloadMode } from "../config/types.gateway.js";
import type { MindCoreConfig } from "../config/types.mindcore.js";

export function resolveGatewayReloadSettings(
  cfg: MindCoreConfig,
  debounceMs = 300,
): { mode: GatewayReloadMode; debounceMs: number } {
  return { mode: cfg.gateway?.reload?.mode === "off" ? "off" : "hybrid", debounceMs };
}
