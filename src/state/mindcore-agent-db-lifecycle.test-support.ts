import { afterEach } from "vitest";
import { createTempDirTracker } from "../../test/helpers/temp-dir.js";
import {
  closeMindCoreAgentDatabasesAsync,
  closeMindCoreAgentDatabasesForTest,
} from "./mindcore-agent-db-lifecycle.js";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
} from "./mindcore-state-db.js";

/** Release callers before native handles, and native handles before their files. */
export function useAgentDatabaseDirectories(beforeClose: () => void | Promise<void> = () => {}) {
  const directories = createTempDirTracker();
  afterEach(async () => {
    await beforeClose();
    await closeMindCoreAgentDatabasesAsync();
    closeMindCoreAgentDatabasesForTest();
    await closeMindCoreStateDatabaseAsync();
    closeMindCoreStateDatabaseForTest();
    directories.cleanup();
  });
  return directories;
}
