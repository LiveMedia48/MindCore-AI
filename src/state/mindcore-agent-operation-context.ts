import type { Transferable } from "node:worker_threads";
import type { SqliteTransactionOptions } from "../infra/sqlite-transaction.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import type {
  MindCoreAgentDatabase,
  MindCoreAgentDatabaseOptions,
} from "./mindcore-agent-db-contract.js";
import type { MindCoreStateDatabase } from "./mindcore-state-db-contract.js";

export type AgentWorkerOperationContext = {
  open: () => MindCoreAgentDatabase;
  options: MindCoreAgentDatabaseOptions & { path: string };
  admit: (
    stage: "prepare" | "transaction" | "commit",
    publication?: unknown,
    transferList?: Transferable[],
  ) => void;
  writeTransaction: <T>(
    operationLabel: string,
    owner: string,
    write: (current: MindCoreAgentDatabase) => T,
    diagnosticContext?: SqliteTransactionOptions["diagnosticContext"],
    /** The owner prepared its receipt and final admission before one terminal statement. */
    singleStatement?: boolean,
  ) => T;
  /** Durable executors lend their exact admitted shared owner to native binding settlement. */
  writeSharedTransaction?: <T>(
    source: DatabasePathIdentity,
    write: (current: MindCoreStateDatabase) => T,
  ) => T;
};
