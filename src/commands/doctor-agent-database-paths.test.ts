import { afterEach, expect, it } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../test/helpers/temp-dir.js";
import {
  closeMindCoreAgentDatabasesAsync,
  openMindCoreAgentDatabase,
} from "../state/mindcore-agent-db.js";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
} from "../state/mindcore-state-db.js";
import { listSqliteSidecars } from "../test-utils/store-snapshot.test-support.js";
import { noteDoctorAgentDatabasePathHealth } from "./doctor-agent-database-paths.js";

const tempDirs = useAutoCleanupTempDirTracker(afterEach);

afterEach(async () => {
  await closeMindCoreAgentDatabasesAsync();
  await closeMindCoreStateDatabaseAsync();
});

it("takes the repair's write path for a registry no connection holds, leaving no sidecars", async () => {
  const root = tempDirs.make("mindcore-doctor-agent-paths-");
  const env = { MINDCORE_STATE_DIR: root } as NodeJS.ProcessEnv;
  openMindCoreAgentDatabase({ agentId: "main", env });
  await closeMindCoreAgentDatabasesAsync();
  await closeMindCoreStateDatabaseAsync();
  expect(listSqliteSidecars(root)).toEqual([]);

  // A read-only look would create the WAL sidecars and could not remove them.
  expect(noteDoctorAgentDatabasePathHealth({ env, shouldRepair: true })).toEqual([]);
  closeMindCoreStateDatabaseForTest();

  expect(listSqliteSidecars(root)).toEqual([]);
});
