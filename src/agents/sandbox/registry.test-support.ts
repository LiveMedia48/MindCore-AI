import path from "node:path";
import { afterEach, beforeEach, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../test/helpers/temp-dir.js";
import { clearRuntimeConfigSnapshot } from "../../config/runtime-snapshot.js";
import { readGatewayLockProcessNamespace } from "../../infra/gateway-lock-payload.js";
import { acquireGatewayStateOwner } from "../../infra/gateway-state-owner.js";
import {
  closeMindCoreAgentDatabasesAsync,
  closeMindCoreAgentDatabasesForTest,
} from "../../state/mindcore-agent-db.js";
import { resolveMindCoreStateSqlitePath } from "../../state/mindcore-state-db.paths.js";
import { closeStateDatabaseForTest } from "../../test-utils/database-cleanup.js";

export function acquireSandboxGatewayOwner(configRoot: string) {
  const owner = acquireGatewayStateOwner({
    databasePath: resolveMindCoreStateSqlitePath(),
    payload: {
      pid: process.pid,
      processNamespace: readGatewayLockProcessNamespace(),
      createdAt: new Date().toISOString(),
      configPath: path.join(configRoot, "mindcore.json"),
      role: "gateway",
    },
  });
  return { ...owner, [Symbol.dispose]: () => owner.release() };
}

export function useSandboxRegistryState(prefix: string, dispose = () => {}) {
  const dirs = useAutoCleanupTempDirTracker((cleanup) =>
    afterEach(async () => {
      dispose();
      vi.restoreAllMocks();
      await closeMindCoreAgentDatabasesAsync();
      closeMindCoreAgentDatabasesForTest();
      await closeStateDatabaseForTest();
      clearRuntimeConfigSnapshot();
      vi.unstubAllEnvs();
      cleanup();
    }),
  );
  const state = { root: "", make: (...args: Parameters<typeof dirs.make>) => dirs.make(...args) };
  beforeEach(() => {
    state.root = dirs.make(prefix);
    vi.stubEnv("MINDCORE_STATE_DIR", state.root);
  });
  return state;
}
