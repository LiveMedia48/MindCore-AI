import { afterAll, beforeAll, beforeEach } from "vitest";
import { closeMindCoreStateDatabaseByPathAsync } from "../state/mindcore-state-db-cache.js";
import { resolveMindCoreStateSqlitePath } from "../state/mindcore-state-db.paths.js";
import { createSuiteTempRootTracker } from "../test-helpers/temp-dir.js";
import type { PairedDevice } from "./device-pairing.js";

export function usePairingState(prefix: string) {
  const dirs = createSuiteTempRootTracker({ prefix });
  const paths = new Set<string>();
  const state: { baseDir: string; env: NodeJS.ProcessEnv } = { baseDir: "", env: {} };
  beforeAll(() => dirs.setup());
  beforeEach(async () => {
    state.baseDir = await dirs.make();
    state.env = { ...process.env, MINDCORE_STATE_DIR: state.baseDir };
    paths.add(resolveMindCoreStateSqlitePath(state.env));
  });
  afterAll(async () => {
    for (const databasePath of paths) {
      await closeMindCoreStateDatabaseByPathAsync(databasePath);
    }
    await dirs.cleanup();
  });
  return state;
}

export const pairingTimestamps = { createdAtMs: 1, approvedAtMs: 1 };

export function legacyNodeDevice(
  deviceId: string,
  extra: Partial<PairedDevice> = {},
): PairedDevice {
  return {
    deviceId,
    publicKey: `pk-${deviceId}`,
    role: "node",
    roles: ["node"],
    tokens: { node: { token: `legacy-${deviceId}`, role: "node", scopes: [], createdAtMs: 1 } },
    approvedVia: "owner",
    ...pairingTimestamps,
    ...extra,
  };
}
