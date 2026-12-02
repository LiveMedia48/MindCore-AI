import type {
  MindCoreStateDatabaseOptions,
  MindCoreStateSchemaReadAdmission,
} from "../state/mindcore-state-db-contract.js";
import { isStatePostgres } from "../state/mindcore-state-db-engine.js";
import {
  withExistingMindCoreStateDatabaseArtifactPreservingReadOnly,
  withExistingMindCoreStateDatabaseCurrentReadOnly,
} from "../state/mindcore-state-db-readonly.js";
import type { MindCoreStateReadOnlyDatabase } from "../state/mindcore-state-read.types.js";
import { withEngineStoreAdmission } from "./database-engine/admission-scope.js";

/** PostgreSQL reads admitted rows; SQLite retains private snapshots and legacy catalog admission. */
export function withUpdateRunRead<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions & { allowNativeRead?: true },
  schemaAdmission?: MindCoreStateSchemaReadAdmission,
): T | undefined {
  if (isStatePostgres()) {
    return withEngineStoreAdmission(() =>
      withExistingMindCoreStateDatabaseCurrentReadOnly(operation, options),
    );
  }
  const read = options.allowNativeRead
    ? withExistingMindCoreStateDatabaseCurrentReadOnly
    : withExistingMindCoreStateDatabaseArtifactPreservingReadOnly;
  return read(operation, options, schemaAdmission);
}
