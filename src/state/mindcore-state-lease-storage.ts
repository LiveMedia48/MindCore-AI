import { setTimeout as sleep } from "node:timers/promises";
import { computeBackoff } from "../infra/backoff.js";
import { withEngineStoreAdmission } from "../infra/database-engine/admission-scope.js";
import { isStateDatabaseMaintenanceContention } from "../infra/gateway-state-owner-record.js";
import { captureStateDatabaseAccess } from "../infra/gateway-state-owner.js";
import { isPostgresSqlConnection, type EngineConnection } from "../infra/sql-connection.js";
import { prepareSqliteDatabaseScopedWriteRevisionForPath } from "../infra/sqlite-database-admission.js";
import { isSqliteLockError } from "../infra/sqlite-error-diagnostics.js";
import { extractSqliteTableSchema } from "../infra/sqlite-schema-sql.js";
import type { SqliteTransactionOptions } from "../infra/sqlite-transaction.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import { retainMindCoreStateDatabaseForIdle } from "./mindcore-state-db-cache.js";
import {
  MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
  type MindCoreStateDatabase,
} from "./mindcore-state-db-contract.js";
import { isStatePostgres } from "./mindcore-state-db-engine.js";
import { runExistingMindCoreStateWriteTransaction } from "./mindcore-state-db-existing-write.js";
import { withMindCoreStateDatabaseReadOnly } from "./mindcore-state-db-readonly.js";
import {
  openMindCoreStateDatabase,
  runMindCoreStateWriteTransaction,
  runWithMindCoreStateBusyTimeout,
  type MindCoreStateDatabaseOptions,
} from "./mindcore-state-db.js";
import { resolveDatabasePath } from "./mindcore-state-db.paths.js";
import {
  createMindCoreStateLeaseLostError,
  toMindCoreStateLeaseVerificationError,
} from "./mindcore-state-lease-error.js";
import {
  LEASE_CONTENTION_RETRY_MS,
  LEASE_CONTENTION_RETRY_TIMEOUT_MS,
} from "./mindcore-state-lease-heartbeat-shared.js";
import {
  readMindCoreStateLeaseExpiry,
  readMindCoreStateLeaseLoss,
  releaseMindCoreStateLeaseInTransaction,
  renewMindCoreStateLeaseInTransaction,
  stateLeaseWriteScope,
} from "./mindcore-state-lease-store.js";
import type { MindCoreStateLeaseIdentity } from "./mindcore-state-lease.types.js";
import { getMindCoreDatabaseMaintenanceScope } from "./mindcore-state-maintenance-context.js";
import { MINDCORE_STATE_SCHEMA_SQL } from "./mindcore-state-schema.js";
import type { MindCoreStateWorkerContext } from "./mindcore-state-worker-context.types.js";

export type MindCoreStateLeaseNativeSource = {
  context: MindCoreStateWorkerContext;
  identity: DatabasePathIdentity;
  database?: MindCoreStateDatabase;
};

export type MindCoreStateLeaseDatabase = {
  scope: "shared";
  options?: MindCoreStateDatabaseOptions;
  /** Storage compatibility only, never authority. Acquisition still claims the real lease. */
  schemaPolicy?: "existing";
};
const leaseSchema = ["schema_meta", "state_leases"]
  .map((table) =>
    extractSqliteTableSchema(MINDCORE_STATE_SCHEMA_SQL, table, {
      endMarker: ") STRICT;",
      errorMessage: "Existing lease schema is unavailable.",
    }),
  )
  .join("\n");

export function prepareLeaseDatabase(database: MindCoreStateLeaseDatabase): void {
  if (database.schemaPolicy !== "existing") {
    runWithMindCoreStateBusyTimeout(() => undefined, database.options ?? {}, 0);
  }
}

export function resolveLeaseDatabasePath(database: MindCoreStateLeaseDatabase): string {
  return database.schemaPolicy === "existing"
    ? resolveDatabasePath(database.options)
    : openMindCoreStateDatabase(database.options).path;
}
function readLeaseDatabase<T>(
  database: MindCoreStateLeaseDatabase,
  operation: (db: EngineConnection) => T,
): T {
  return database.schemaPolicy === "existing"
    ? withMindCoreStateDatabaseReadOnly(({ db }) => operation(db), database.options)
    : operation(openMindCoreStateDatabase(database.options).db);
}

export function withLeaseWriteTransaction<T>(
  database: MindCoreStateLeaseDatabase,
  operationLabel: string,
  operation: (db: EngineConnection) => T,
  busyTimeoutMs = 0,
  singleStatement?: true,
): T {
  const transactionOptions = {
    operationLabel,
    busyTimeoutMs,
    beginLockFailureReporting: busyTimeoutMs === 0 ? "suppress" : undefined,
  } satisfies SqliteTransactionOptions;
  if (database.schemaPolicy === "existing") {
    return runExistingMindCoreStateWriteTransaction(
      ({ db }) => operation(db),
      database.options ?? {},
      { ...transactionOptions, schemaSql: leaseSchema },
    );
  }
  // Native renewal and release are lock primitives; their callers remain outside admission.
  return withEngineStoreAdmission(() => {
    const stateDatabase = database.options?.database ?? openMindCoreStateDatabase(database.options);
    return runMindCoreStateWriteTransaction(
      ({ db }) => operation(db),
      { ...database.options, database: stateDatabase },
      {
        ...transactionOptions,
        singleStatement:
          singleStatement && !isPostgresSqlConnection(stateDatabase.db) ? true : undefined,
      },
    );
  });
}

export const STATE_LEASE_WRITE_BACKOFF = {
  initialMs: LEASE_CONTENTION_RETRY_MS,
  maxMs: 250,
  factor: 1.5,
  jitter: 0.25,
} as const;

export type MindCoreStateLeaseOwnerIdentity = MindCoreStateLeaseIdentity &
  Parameters<typeof createMindCoreStateLeaseLostError>[0] & { leaseLabel: string };

export function createMindCoreStateLeaseLostErrorFromDatabase(
  identity: MindCoreStateLeaseOwnerIdentity,
  database: MindCoreStateLeaseDatabase,
  cause?: unknown,
) {
  let loss;
  try {
    loss = readLeaseDatabase(database, (db) => readMindCoreStateLeaseLoss(db, identity));
  } catch {
    // Expiry still fences the owner if storage or admission is unavailable.
  }
  return createMindCoreStateLeaseLostError(identity, cause, loss);
}

export function renewMindCoreStateLease(
  params: MindCoreStateLeaseOwnerIdentity & {
    database: MindCoreStateLeaseDatabase;
    operationLabel: string;
    leaseMs: number;
  },
): number {
  return withLeaseWriteTransaction(
    params.database,
    params.operationLabel === "state.lease" ? "state.lease.renew" : params.operationLabel,
    (db) => {
      const expiresAt = renewMindCoreStateLeaseInTransaction(db, params, params.leaseMs);
      if (expiresAt === undefined) {
        throw createMindCoreStateLeaseLostError(
          params,
          undefined,
          readMindCoreStateLeaseLoss(db, params),
        );
      }
      return expiresAt;
    },
  );
}

export function renewMindCoreStateLeaseForHandoff(
  params: Parameters<typeof renewMindCoreStateLease>[0],
): number {
  try {
    return renewMindCoreStateLease(params);
  } catch (error) {
    if (!isSqliteLockError(error)) {
      throw error;
    }
    return verifyMindCoreStateLeaseOwnership(params);
  }
}

function assertMindCoreStateLeaseOwnedInDatabase(
  database: EngineConnection,
  params: MindCoreStateLeaseOwnerIdentity,
): number {
  const expiresAt = readMindCoreStateLeaseExpiry(database, params);
  if (expiresAt === undefined) {
    throw createMindCoreStateLeaseLostError(
      params,
      undefined,
      readMindCoreStateLeaseLoss(database, params),
    );
  }
  return expiresAt;
}

export function verifyMindCoreStateLeaseOwnership(
  params: MindCoreStateLeaseOwnerIdentity & {
    database?: MindCoreStateLeaseDatabase;
    transaction?: EngineConnection;
  },
): number {
  try {
    if (params.transaction) {
      return assertMindCoreStateLeaseOwnedInDatabase(params.transaction, params);
    }
    const database = params.database;
    if (!database) {
      throw new Error("state lease ownership check requires a database");
    }
    const read = () =>
      readLeaseDatabase(database, (db) => assertMindCoreStateLeaseOwnedInDatabase(db, params));
    const maintenance = getMindCoreDatabaseMaintenanceScope();
    if (isStatePostgres() && maintenance?.ownsSchemaMaintenance) {
      // Doctor's synchronous lease check remains inside its admitted maintenance lifetime.
      maintenance.assertAdmission();
    }
    // Admit only the synchronous lease check; protected operations retain their own SQL boundary.
    return withEngineStoreAdmission(read);
  } catch (error) {
    throw toMindCoreStateLeaseVerificationError(params, error);
  }
}

/** Only a live Gateway's retained handle can reuse its complete in-process writer epochs. */
export async function prepareMindCoreStateLeaseVerification(
  native: MindCoreStateLeaseNativeSource | undefined,
  identity: MindCoreStateLeaseOwnerIdentity,
) {
  const opened = native?.database;
  // Existing-schema acquisition has no retained handle; maintenance keeps durable checks.
  if (!native || !opened || native.context.maintenanceScope || isPostgresSqlConnection(opened.db)) {
    return undefined;
  }
  const database = opened.db;
  const releaseIdle = retainMindCoreStateDatabaseForIdle(opened);
  let retained = false;
  try {
    const source = native.context;
    const access = await captureStateDatabaseAccess(source.admission.databasePath);
    const owner = access.processOwner;
    if (owner?.role !== "gateway") {
      return undefined;
    }
    const assertAccess = await access.prepareAccess();
    const revision = prepareSqliteDatabaseScopedWriteRevisionForPath(
      source.admission.databasePath,
      [stateLeaseWriteScope(identity)],
    );
    if (!revision) {
      return undefined;
    }
    let epoch: number | undefined;
    let expiresAt = 0;
    retained = true;
    return {
      verify() {
        source.admission.assertCurrent();
        owner.assertCurrent();
        assertAccess();
        const before = !database.isOpen || database.isTransaction ? undefined : revision.read();
        // Read the epoch before expiry: a settled renewal can extend this same grant.
        if (before !== undefined && before === epoch && Date.now() < expiresAt) {
          return;
        }
        epoch = undefined;
        const verifiedExpiry = verifyMindCoreStateLeaseOwnership({
          ...identity,
          transaction: database,
        });
        if (before !== undefined && before === revision.read()) {
          epoch = before;
          expiresAt = verifiedExpiry;
        }
      },
      release() {
        try {
          revision.release();
        } finally {
          releaseIdle();
        }
      },
    };
  } finally {
    if (!retained) {
      releaseIdle();
    }
  }
}

export function releaseMindCoreStateLease(
  params: MindCoreStateLeaseOwnerIdentity & {
    database: MindCoreStateLeaseDatabase;
    operationLabel: string;
  },
): void {
  withLeaseWriteTransaction(
    params.database,
    params.operationLabel === "state.lease" ? "state.lease.release" : params.operationLabel,
    (db) => releaseMindCoreStateLeaseInTransaction(db, params),
    0,
    true,
  );
}

export async function releaseMindCoreStateLeaseBestEffort(
  params: Parameters<typeof releaseMindCoreStateLease>[0],
  execute?: () => Promise<void>,
): Promise<void> {
  const startedAt = performance.now();
  let attempt = 0;
  while (true) {
    try {
      if (execute) {
        await execute();
      } else {
        releaseMindCoreStateLease(params);
      }
      return;
    } catch (error) {
      const now = performance.now();
      const lockContention = isSqliteLockError(error);
      // A writer's transaction settles within the busy timeout every shared-state writer
      // waits for; giving up sooner reports finished work as failed (#197083).
      const deadline =
        startedAt +
        (lockContention ? MINDCORE_SQLITE_BUSY_TIMEOUT_MS : LEASE_CONTENTION_RETRY_TIMEOUT_MS);
      if ((!lockContention && !isStateDatabaseMaintenanceContention(error)) || now >= deadline) {
        if (execute || isStateDatabaseMaintenanceContention(error)) {
          // Startup can fail before worker cleanup is available. Preserve maintenance
          // refusal so the resource owner retries this exact lease after custody ends.
          throw error;
        }
        return;
      }
      attempt += 1;
      // Cleanup outlives caller scheduling; native timers let competing writers settle.
      await sleep(Math.min(deadline - now, computeBackoff(STATE_LEASE_WRITE_BACKOFF, attempt)));
    }
  }
}
