import type { SqliteWorkerCommand } from "../infra/sqlite-worker-contract.js";
import { requestSqliteWorkerOperationAdmission } from "../infra/sqlite-worker-operation-admission.js";
import { releaseExitedMindCoreAgentDatabaseLeaseInDatabase } from "./mindcore-agent-db-lease-rows.js";
import { requireMindCoreStateDatabaseIdentity } from "./mindcore-state-db-cache.js";
import type { MindCoreStateDatabase } from "./mindcore-state-db-contract.js";
import { runMindCoreStateWriteTransaction } from "./mindcore-state-db.js";
import type { MindCoreStateWorkerCleanupOperations } from "./mindcore-state-worker-contract.js";

export function executeAgentDatabaseCleanupCommand(
  command: SqliteWorkerCommand<
    Pick<MindCoreStateWorkerCleanupOperations, "agentDatabases.releaseExitedLease">
  >,
  database: MindCoreStateDatabase,
  env: NodeJS.ProcessEnv,
): void {
  runMindCoreStateWriteTransaction(
    (current) => {
      if (
        current.path !== command.input.sharedStatePath ||
        requireMindCoreStateDatabaseIdentity(current).key !== command.input.sharedStateIdentity
      ) {
        throw new Error("Retired agent cleanup cannot adopt a replacement shared database");
      }
      releaseExitedMindCoreAgentDatabaseLeaseInDatabase(
        current.db,
        command.input,
        command.input.outcome,
        () =>
          requestSqliteWorkerOperationAdmission({
            stage: "prepare",
            facts: "agent-integrity-invalidated",
          }),
      );
    },
    { database, path: database.path, env },
  );
}
