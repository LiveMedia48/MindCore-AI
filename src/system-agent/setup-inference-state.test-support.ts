import { vi } from "vitest";
import { clearConfigCache } from "../config/config.js";
import { closeMindCoreAgentDatabasesForTest } from "../state/mindcore-agent-db.js";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
} from "../state/mindcore-state-db.js";
import { tempDirs } from "./setup-inference-activate.test-support.js";

export async function resetSetupInferenceState() {
  closeMindCoreAgentDatabasesForTest();
  await closeMindCoreStateDatabaseAsync();
  closeMindCoreStateDatabaseForTest();
  tempDirs.cleanup();
  clearConfigCache();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
}
