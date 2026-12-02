import {
  recordBackupRunInDatabase,
  type PreparedBackupRunRecord,
} from "./backup-run-records.kernel.js";
import { assertMindCoreStateDatabaseOwner } from "./mindcore-state-db-maintenance.js";
import { withExistingMindCoreStateDatabaseArtifactPreservingReadOnly } from "./mindcore-state-db-readonly.js";
import { isMindCoreStateDatabaseOpen } from "./mindcore-state-db.js";
import type { WorkerWriteOperationContext } from "./worker-operation-registry.js";

export const backupRunOperations = {
  "backup.recordOutcome": (
    input: PreparedBackupRunRecord,
    context: WorkerWriteOperationContext,
  ) => {
    const options = context.stateOptions();
    // A best-effort ledger must not initialize or change a refused backup source.
    // An already-admitted writer carries ownership; cold admission stays read-only.
    if (!isMindCoreStateDatabaseOpen(options.path)) {
      const existing = withExistingMindCoreStateDatabaseArtifactPreservingReadOnly(({ db }) => {
        assertMindCoreStateDatabaseOwner(db, { pathname: options.path });
        return true;
      }, options);
      if (!existing) {
        return undefined;
      }
    }
    return context.write(({ db }) => recordBackupRunInDatabase(db, input));
  },
};
