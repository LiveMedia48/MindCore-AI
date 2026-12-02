import {
  clearRuntimeConfigSnapshot,
  setRuntimeConfigSnapshot,
} from "../config/runtime-snapshot.js";
import { closeMindCoreStateDatabaseByPathAsync } from "../state/mindcore-state-db.js";
import { resolveMindCoreStateSqlitePath } from "../state/mindcore-state-db.paths.js";
import { withEnvAsync } from "../test-utils/env.js";

export async function withGatewayWorkerEnvironmentStartupState<T>(
  stateDir: string,
  run: () => Promise<T>,
): Promise<T> {
  const databasePath = resolveMindCoreStateSqlitePath({ MINDCORE_STATE_DIR: stateDir });
  return await withEnvAsync({ MINDCORE_STATE_DIR: stateDir }, async () => {
    setRuntimeConfigSnapshot({});
    let result: T;
    try {
      result = await run();
    } catch (bodyError) {
      const [cleanup] = await Promise.allSettled([
        closeMindCoreStateDatabaseByPathAsync(databasePath),
      ]);
      if (cleanup.status === "rejected") {
        throw new AggregateError(
          [bodyError, cleanup.reason],
          "Worker environment startup fixture and database cleanup failed",
          { cause: bodyError },
        );
      }
      throw bodyError;
    }
    await closeMindCoreStateDatabaseByPathAsync(databasePath);
    return result;
  }).finally(clearRuntimeConfigSnapshot);
}
