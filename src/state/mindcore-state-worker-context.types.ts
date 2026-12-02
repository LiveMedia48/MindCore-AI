import type { SqliteWorkerStateContext } from "../infra/sqlite-worker-state-context.js";
import type {
  MindCoreDatabaseMaintenanceScope,
  MindCoreStateDatabaseReadAdmission,
} from "./mindcore-state-db-async-lifecycle.js";

export type MindCoreStateWorkerContext = Omit<SqliteWorkerStateContext, "environment"> & {
  environment: {
    MINDCORE_STATE_DIR: string;
    MINDCORE_SUPERVISOR_MODE?: "external";
  };
  admission: MindCoreStateDatabaseReadAdmission;
  /** Committed facts outlive a caller's schema borrow, but never the captured database generation. */
  assertPublicationCurrent?: () => void;
  /** Host-only captured scope; reentry never extends the original admission lifetime. */
  runInCapturedSchemaScope?: <T>(operation: () => T) => T;
  /** Host-only ownership; workers request live schema grants through their job admission. */
  maintenanceScope?: MindCoreDatabaseMaintenanceScope;
};
