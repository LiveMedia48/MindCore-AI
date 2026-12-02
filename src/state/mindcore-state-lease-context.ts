import type { EngineConnection } from "../infra/sql-connection.js";
import type {
  MindCoreStateLeaseAcquisition,
  MindCoreStateLeaseIdentity,
} from "./mindcore-state-lease.types.js";

export type MindCoreStateLeaseContext = {
  signal: AbortSignal;
  /** Check cancellation and, for native process-bound runtime scopes, confirmed expiry. */
  assertCurrent(this: void): void;
  /** Renew before a blocking phase, carrying this caller's authority into timer renewal.
   * Renew again after a temporary authority scope ends to restore the caller's context. */
  renew?(this: void): void;
  /** Verify that this exact owner holds a non-expired lease at this instant. */
  assertOwned(this: void): void;
  /** Worker-heartbeat leases can verify durable ownership without blocking the caller. */
  assertOwnedAsync?(this: void): Promise<void>;
  /** Verify ownership using the caller's active write transaction. */
  assertOwnedInTransaction(database: EngineConnection): void;
  /** SQLite maintenance retains authority until its managed write transaction settles. */
  holdWriteFence?(
    this: void,
    database: EngineConnection,
  ): { renew(): string | undefined } | undefined;
};

/** Ordinary runtime leases whose durable checks and renewal are awaited. */
export type MindCoreStateAsyncLeaseContext = {
  signal: AbortSignal;
  /** Final live-owner guard after awaiting durable ownership at an effect boundary. */
  assertCurrent(this: void): void;
  assertOwned(): Promise<void>;
  renew(): Promise<void>;
};

export type MindCoreStateWorkerLeaseContext =
  | MindCoreStateLeaseContext
  | MindCoreStateAsyncLeaseContext;

/** Worker code a lease holder needs to settle work across package replacement. */
export type MindCoreStateLeasePreparedCommand = "plugins.metadata.index.refresh";

export type MindCoreStateLeaseLifecycleOperations = {
  "stateLease.acquire": {
    input: {
      identity: MindCoreStateLeaseIdentity;
      leaseMs: number;
      operationLabel: string;
      prepareCommand?: MindCoreStateLeasePreparedCommand;
      observeExpiry?: true;
      schemaPolicy?: "existing";
      processBound?: boolean;
    };
    output: MindCoreStateLeaseAcquisition;
  };
  "stateLease.verify": {
    input: { identity: MindCoreStateLeaseIdentity };
    output: number;
  };
  "stateLease.renew": {
    input: {
      identity: MindCoreStateLeaseIdentity;
      leaseMs: number;
      operationLabel: string;
    };
    output: number;
  };
  "stateLease.release": {
    input: {
      identity: MindCoreStateLeaseIdentity;
      operationLabel: string;
      databaseIdentity: string;
    };
    output: void;
  };
};
