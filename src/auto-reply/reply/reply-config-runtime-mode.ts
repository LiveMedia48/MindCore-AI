import type { MindCoreConfig } from "../../config/types.mindcore.js";

// Reply completeness is process-local metadata. Keep it off config objects so
// frozen runtime snapshots and identity-keyed caches remain valid.
const replyConfigRuntimeModes = new WeakMap<MindCoreConfig, "fast" | "full">();

export function markReplyConfigRuntimeMode<T extends MindCoreConfig>(
  config: T,
  runtimeMode: "fast" | "full",
): T {
  replyConfigRuntimeModes.set(config, runtimeMode);
  return config;
}

export function isCompleteReplyConfig(config: unknown): config is MindCoreConfig {
  return Boolean(
    config && typeof config === "object" && replyConfigRuntimeModes.has(config as MindCoreConfig),
  );
}

export function usesFullReplyRuntime(config: unknown): boolean {
  if (!config || typeof config !== "object") {
    return false;
  }
  const mode = replyConfigRuntimeModes.get(config as MindCoreConfig);
  return mode === "full";
}
