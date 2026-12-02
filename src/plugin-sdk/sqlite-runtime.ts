// Narrow SQLite schema, path, and transaction helpers for first-party runtime.

export type { Generated, Selectable } from "kysely";
export { runQueuedStoreWrite, type StoreWriterQueue } from "../shared/store-writer-queue.js";
export { hasSqliteWorkerOutcomeUnknown } from "../infra/sqlite-worker-contract.js";
export { isSqliteSnapshotCapacityError } from "../infra/sqlite-snapshot-capacity-error.js";
export {
  openSqliteWorkerStore,
  runSqliteWorkerStoreOperation,
  runSqliteWorkerStoreWrite,
  SqliteWorkerError,
  type SqliteWorkerBackend,
  type SqliteWorkerCommand,
  type SqliteWorkerOperations,
  type SqliteWorkerStore,
} from "../infra/sqlite-worker-store.js";
export { requestSqliteWorkerOperationAdmission } from "../infra/sqlite-worker-operation-admission.js";
export {
  readSqliteDatabaseScopedWriteTokenForPath,
  readSqliteDatabaseWriteTokenForPath,
  retireSqliteDatabaseAdmissionForPath,
} from "../infra/sqlite-database-admission.js";
export {
  openMindCoreAgentSqliteWorkerStore,
  openMindCoreAgentSqliteWorkerStoreV2,
  type MindCoreAgentSqliteWorkerStore,
  type MindCoreAgentSqliteWorkerAuthorityV2,
  type MindCoreAgentSqliteWorkerStoreV2,
} from "../state/mindcore-agent-worker-store.js";

export {
  ensureMindCoreAgentDatabaseSchema,
  resolveMindCoreAgentSqlitePath,
} from "../state/mindcore-agent-db.js";
export { withMindCoreAgentDatabaseReadOnly } from "../state/mindcore-agent-db-readonly.js";
export { withFreshMindCoreAgentDatabaseReadOnly } from "../state/mindcore-agent-db-readonly-open.js";
export { readMindCoreAgentDatabaseIdentity } from "../state/mindcore-agent-db-identity.js";
export {
  captureMindCoreAgentDatabaseExecution,
  supportsMindCoreAgentDatabaseExecution,
} from "../state/mindcore-agent-execution.js";
export type { MindCoreAgentDatabaseExecution } from "../state/mindcore-agent-execution-contract.js";
export { assertMindCoreAgentDatabaseForMaintenance } from "../state/mindcore-agent-db-maintenance.js";
export { ensureMindCoreAgentStandingIntentsSchema } from "../state/mindcore-agent-standing-intents-schema.js";
export {
  compileSqliteQueryBindings,
  enableNodeSqliteKyselyStatementCache,
  sqliteStringSet,
} from "../infra/kysely-sync.js";
export { resolveExistingSqliteFileUri } from "../infra/node-sqlite.js";
export { withSqliteReadOnlyInspection } from "../infra/sqlite-maintenance-inspection.js";
export {
  prepareSqliteReadOnlyLocation,
  prepareSqliteReadOnlyLocationSync,
  startSqliteReadOnlyLocationAsync,
} from "../infra/sqlite-snapshot-source.js";
export { assertTransactionUsable } from "../infra/sqlite-transaction.js";
export {
  borrowMindCoreAgentDatabase,
  executeSqliteQuerySync,
  executeSqliteQueryTakeFirstSync,
  getNodeSqliteKysely,
  iterateSqliteQuerySync,
  openNodeSqliteDatabase,
  openMindCoreAgentDatabase,
  prepareSqliteQuerySync,
  runMindCoreAgentWriteAdmission,
  runSqliteImmediateTransaction,
  runSqliteImmediateTransactionSync,
  withMindCoreAgentDatabaseAsync,
  withMindCoreAgentDatabaseWrite,
} from "./sqlite-runtime-legacy.js";
export { tableExists } from "../state/mindcore-state-db-schema-helpers.js";
