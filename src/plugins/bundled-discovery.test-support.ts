// Shared cleanup for bundled-discovery real-state test roots.
import fs from "node:fs/promises";
import { closeMindCoreStateDatabaseByPathAsync } from "../state/mindcore-state-db-cache.js";
import { resolveMindCoreStateSqlitePath } from "../state/mindcore-state-db.paths.js";

/**
 * Removes a temporary MINDCORE_STATE_DIR root after draining its database
 * workers and closing cached handles. The plugins project runs isolate:false, so an open handle
 * would leak into later files, and Windows cannot delete open database files.
 */
export async function removeBundledDiscoveryStateRoot(stateDir: string): Promise<void> {
  await closeMindCoreStateDatabaseByPathAsync(
    resolveMindCoreStateSqlitePath({ MINDCORE_STATE_DIR: stateDir } as NodeJS.ProcessEnv),
  );
  await fs.rm(stateDir, { recursive: true, force: true });
}
