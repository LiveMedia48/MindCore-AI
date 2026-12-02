import type { MindCoreConfig } from "../../config/types.mindcore.js";

export function createWorkspaceCompactionConfig(): MindCoreConfig {
  return {
    agents: {
      defaults: {
        compaction: {
          mode: "safeguard",
          postCompactionSections: ["Compaction fixture"],
          recentTurnsPreserve: 0,
          qualityGuard: { enabled: false },
        },
      },
    },
  };
}
