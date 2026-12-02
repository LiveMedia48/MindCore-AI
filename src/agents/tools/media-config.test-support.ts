import { setRuntimeConfigSnapshot } from "../../config/runtime-snapshot.js";
import type { MindCoreConfig } from "../../config/types.mindcore.js";

export function configWithDefaults(
  defaults: NonNullable<NonNullable<MindCoreConfig["agents"]>["defaults"]>,
): MindCoreConfig {
  const config = { agents: { defaults } };
  setRuntimeConfigSnapshot(config, config);
  return config;
}
