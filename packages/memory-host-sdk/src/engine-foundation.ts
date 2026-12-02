// Real workspace contract for memory engine foundation concerns.

export {
  resolveAgentContextLimits,
  resolveAgentDir,
  resolveAgentWorkspaceDir,
  resolveDefaultAgentId,
  resolveSessionAgentId,
} from "./host/mindcore-runtime-agent.js";
export {
  resolveMemorySearchConfig,
  resolveMemorySearchSyncConfig,
  type ResolvedMemorySearchConfig,
  type ResolvedMemorySearchSyncConfig,
} from "./host/mindcore-runtime-agent.js";
export { parseDurationMs } from "./host/mindcore-runtime-config.js";
export { resolveStateDir } from "./host/mindcore-runtime-config.js";
export { resolveSessionTranscriptsDirForAgent } from "./host/mindcore-runtime-config.js";
export {
  hasConfiguredSecretInput,
  normalizeResolvedSecretInputString,
} from "./host/mindcore-runtime-config.js";
export { root } from "./host/mindcore-runtime-io.js";
export { isPathInside } from "./host/fs-utils.js";
export { createSubsystemLogger } from "./host/mindcore-runtime-io.js";
export { detectMime } from "./host/mindcore-runtime-io.js";
export { resolveGlobalSingleton } from "./host/mindcore-runtime-io.js";
export { onSessionTranscriptUpdate } from "./host/mindcore-runtime-session.js";
export { splitShellArgs } from "./host/mindcore-runtime-io.js";
export { runTasksWithConcurrency } from "./host/mindcore-runtime-io.js";
export {
  shortenHomeInString,
  shortenHomePath,
  resolveUserPath,
  truncateUtf16Safe,
} from "./host/mindcore-runtime-io.js";
export type { MindCoreConfig } from "./host/mindcore-runtime-config.js";
export type { SecretInput } from "./host/mindcore-runtime-config.js";
export type { MemoryCitationsMode } from "./host/mindcore-runtime-config.js";
export type { MemorySearchConfig } from "./host/mindcore-runtime-config.js";
