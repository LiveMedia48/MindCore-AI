import type { MindCoreConfig } from "./types.mindcore.js";

/** The runtime config owner publishes identity facts before notifying consumers. */
export const runtimeConfigPublication: {
  current?: { config: MindCoreConfig; revision: object };
} = {};
