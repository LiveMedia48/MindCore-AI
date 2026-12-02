import { afterEach, beforeEach, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../../test/helpers/temp-dir.js";
import { resolvePreferredMindCoreTmpDir } from "../../../infra/tmp-mindcore-dir.js";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
  openMindCoreStateDatabase,
  type MindCoreStateDatabase,
} from "../../../state/mindcore-state-db.js";
import { subagentRuns } from "../registry/subagent-registry-memory.js";
import { admitCompletionFixtureDatabase } from "./subagent-completion-admission.test-helpers.js";

export function useCompletionDatabase(prefix: string, closed?: () => void) {
  let database: MindCoreStateDatabase;
  const tempDirs = useAutoCleanupTempDirTracker(afterEach);
  beforeEach(async () => {
    vi.stubEnv("MINDCORE_STATE_DIR", tempDirs.make(prefix, resolvePreferredMindCoreTmpDir()));
    database = openMindCoreStateDatabase();
    await admitCompletionFixtureDatabase();
  });
  afterEach(async () => {
    await closeMindCoreStateDatabaseAsync();
    closed?.();
    subagentRuns.clear();
    closeMindCoreStateDatabaseForTest();
    vi.unstubAllEnvs();
  });
  return {
    get value() {
      return database;
    },
    set value(opened: MindCoreStateDatabase) {
      database = opened;
    },
  };
}
