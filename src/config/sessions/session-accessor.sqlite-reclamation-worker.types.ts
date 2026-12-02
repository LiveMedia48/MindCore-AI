import type { SqliteWalCheckpointSnapshot } from "../../infra/sqlite-wal-checkpoint.js";
import type { DatabasePathIdentity } from "../../infra/sqlite-worker-identity.js";
import type {
  MindCoreAgentDatabaseClaim,
  readMindCoreAgentDatabaseIdentity,
} from "../../state/mindcore-agent-db-identity.js";
import type { MindCoreAgentDatabaseWorkerLeaseReceipt } from "../../state/mindcore-agent-db-lease.js";
import type { MindCoreAgentDatabaseValidation } from "../../state/mindcore-agent-db-validation-cache.js";
import type {
  SqliteArchiveReclamationPlan,
  SqliteSessionReclamationPlan,
  SqliteSessionReclamationResult,
} from "./session-accessor.sqlite-lifecycle-types.js";
import type { SqliteMutationWorkerCoordination } from "./session-accessor.sqlite-worker-coordination.js";
import type { SqliteMutationWorkerMessage } from "./session-accessor.sqlite-worker-request.js";
import type { WorkerCleanup } from "./session-accessor.sqlite-worker-transport.js";

export type SqliteReclamationClaim = Pick<MindCoreAgentDatabaseClaim, "identity" | "assertCurrent">;

/** A captured existing-file expectation is not an admitted native claim. */
export type SqliteReclamationExistingSource = Pick<
  DatabasePathIdentity,
  "key" | "canonicalPath"
> & {
  birthtime?: string;
};
type SqliteReclamationPreparedSource = Omit<
  ReturnType<typeof readMindCoreAgentDatabaseIdentity>,
  "identity"
> & { identity: string };
export type SqliteReclamationPreparation = {
  source: SqliteReclamationPreparedSource;
  validation: MindCoreAgentDatabaseValidation | undefined;
};
export type SqliteReclamationPrepareRequest = {
  type: "prepare";
  operationId: number;
  databaseOptions: SqliteSessionReclamationPlan["databaseOptions"];
  expectedSource: SqliteReclamationExistingSource;
  coordination: SqliteMutationWorkerCoordination;
};

export type SqliteReclamationWorkerRequest = {
  type: "reclaim";
  operationId: number;
  plan: SqliteArchiveReclamationPlan;
  coordination: SqliteMutationWorkerCoordination;
};
export type SqliteReclamationWorkerCloseRequest = {
  type: "close";
  operationId: number;
  coordination: SqliteMutationWorkerCoordination;
};
export type SqliteCanonicalValidationWorkerRequest = {
  type: "canonical-validation";
  operationId: number;
  databaseOptions: SqliteSessionReclamationPlan["databaseOptions"];
  maxRows: number;
  maxBytes: number;
  initializeCanonicalValidation: boolean;
  coordination: SqliteMutationWorkerCoordination;
};
export type SqliteReclamationWorkerMessage =
  | SqliteMutationWorkerMessage<SqliteSessionReclamationResult | SqliteReclamationPreparation>
  | { type: "lease"; receipt: MindCoreAgentDatabaseWorkerLeaseReceipt }
  | { type: "checkpoint"; operationId: number; snapshot: SqliteWalCheckpointSnapshot }
  | ({ type: "closed" } & WorkerCleanup);
