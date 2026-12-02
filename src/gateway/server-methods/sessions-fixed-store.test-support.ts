import type { MindCoreConfig } from "../../config/types.mindcore.js";

export function fixedStoreOwnershipConfig(storePath: string, owned = true): MindCoreConfig {
  return {
    session: { scope: "global", store: storePath },
    agents: {
      ownership: "explicit",
      ...(owned ? { defaults: { sessionStore: { agentId: "ops" } } } : {}),
      entries: { ops: {}, research: {} },
    },
  };
}
