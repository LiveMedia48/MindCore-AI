import { closeMindCoreAgentDatabasesAsync } from "../../state/mindcore-agent-db.js";
import { closeMindCoreStateDatabaseAsync } from "../../state/mindcore-state-db.js";
import { withTestDir } from "../../test-helpers/temp-dir.js";

/** Settle retained worker leases before removing the fixture's database files. */
export async function withAcpSessionTestDir<T>(
  options: Parameters<typeof withTestDir>[0],
  run: (dir: string) => Promise<T>,
): Promise<T> {
  return await withTestDir(options, async (dir) => {
    try {
      return await run(dir);
    } finally {
      await closeMindCoreAgentDatabasesAsync();
      await closeMindCoreStateDatabaseAsync();
    }
  });
}
