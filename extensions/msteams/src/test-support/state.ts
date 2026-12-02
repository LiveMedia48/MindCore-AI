import { resetPluginStateStoreForTests } from "mindcore/plugin-sdk/plugin-state-test-runtime";
import { closeMindCoreStateDatabaseAsync } from "mindcore/plugin-sdk/sqlite-runtime-testing";
import { useAutoCleanupTempDirTracker } from "mindcore/plugin-sdk/test-env";
import { afterAll } from "vitest";

export function useMSTeamsStateTempDirs() {
  return useAutoCleanupTempDirTracker((cleanup) =>
    afterAll(async () => {
      await closeMindCoreStateDatabaseAsync();
      resetPluginStateStoreForTests();
      cleanup();
    }),
  );
}
