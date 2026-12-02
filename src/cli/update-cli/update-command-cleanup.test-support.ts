import { vi } from "vitest";
import { closeMindCoreStateDatabaseForTest } from "../../state/mindcore-state-db.js";

export function cleanupUpdateCommandTest() {
  closeMindCoreStateDatabaseForTest();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
}
