/**
 * Browser test-support re-exports from shared plugin-sdk test fixtures.
 */
export {
  createCliRuntimeCapture,
  expectGeneratedTokenPersistedToGatewayAuth,
  type CliRuntimeCapture,
} from "mindcore/plugin-sdk/test-fixtures";
export { createTempHomeEnv, useAutoCleanupTempDirTracker } from "mindcore/plugin-sdk/test-env";
export { isLiveTestEnabled } from "mindcore/plugin-sdk/test-live";
export type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
