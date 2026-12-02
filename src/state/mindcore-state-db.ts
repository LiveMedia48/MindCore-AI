import { existsSync } from "node:fs";
import { withEngineStoreAdmission } from "../infra/database-engine/admission-scope.js";
import { requireNativeDatabaseFile } from "../infra/database-engine/physical-facts.js";
import {
  assertStateDatabaseAccessAllowed,
  withStateDatabaseColdAdmission,
} from "../infra/gateway-state-owner.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import {
  normalizeSqliteNonNegativeInteger,
  runWithSqliteBusyTimeout,
  setSqliteBusyTimeout,
  type SqliteLockFailureReporting,
} from "../infra/sqlite-busy-timeout.js";
import { createSqliteLifecycleAggregateError } from "../infra/sqlite-lifecycle-errors.js";
import { captureSqliteReaderOwner } from "../infra/sqlite-reader-lifecycle.js";
import { resolveSqliteInspectionSignal } from "../infra/sqlite-readonly-worker-context.js";
import {
  getAdmittedSqliteSchemaFacts,
  invalidateSqliteSchemaFacts,
} from "../infra/sqlite-schema-facts.js";
import {
  openSqliteReadOnlyDatabase,
  prepareArtifactPreservingSqliteRead,
} from "../infra/sqlite-snapshot-source.js";
import { assertTransactionUsable } from "../infra/sqlite-transaction.js";
import {
  StateSchemaMutationConflictError,
  withStateDatabaseSchemaMaintenance,
  withStateDatabaseSchemaMaintenanceAsync,
} from "../infra/state-database-maintenance.js";
import { getAsyncWorkSignal } from "../shared/async-work-scope.js";
import { isArtifactPreservingStateRead } from "./artifact-preserving-state-reads.js";
import {
  getStateSchemaVersionAdmission,
  readPublishedStateSchemaVersion,
} from "./mindcore-state-db-admission.js";
import {
  getMindCoreDatabaseMaintenanceScope,
  observeMindCoreDatabaseMaintenanceResource,
} from "./mindcore-state-db-async-lifecycle.js";
import {
  closeMindCoreStateDatabaseByPathAsync,
  openClawStateDatabaseCache as stateDbCache,
  recordMindCoreStateDatabaseOpenFailure,
} from "./mindcore-state-db-cache.js";
import {
  MINDCORE_DATABASE_SCHEMA_DOCS_URL,
  MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
  MINDCORE_STATE_SCHEMA_VERSION,
  type MindCoreStateDatabase,
  type MindCoreStateDatabaseOptions,
  type StateWriteTransactionOptions,
} from "./mindcore-state-db-contract.js";
import {
  repairDoctorStateSchema,
  repairDoctorStateSchemaAsync,
} from "./mindcore-state-db-doctor-repair.js";
import { openDoctorStateSchemaReadAdmission } from "./mindcore-state-db-doctor-schema.js";
import { assertStateFileSnapshotAllowed, isStatePostgres } from "./mindcore-state-db-engine.js";
import { assertStateDatabaseSchemaAdmission } from "./mindcore-state-db-existing-schema.js";
import { needsMindCoreStateDatabaseSchemaRepair } from "./mindcore-state-db-fast-path.js";
import {
  assertMindCoreStateDatabaseForMaintenance,
  markCurrentStateSchemaVersion,
} from "./mindcore-state-db-maintenance.js";
import {
  openUnpublishedStateDatabase,
  openUnpublishedStateDatabaseAsync,
  runStateOpenSteps,
  runStateOpenStepsAsync,
} from "./mindcore-state-db-open.js";
import { ensureMindCoreStatePermissions } from "./mindcore-state-db-permissions.js";
import { readOnlyStateDatabase } from "./mindcore-state-db-read-connection.js";
import { withExistingMindCoreStateDatabaseReadOnly } from "./mindcore-state-db-readonly.js";
import { repairStateSchema, repairStateSchemaAsync } from "./mindcore-state-db-repair.js";
import {
  assertMindCoreStateSchemaRepairAllowed,
  isExistingMindCoreStateSchema,
  recordExistingMindCoreStateSchemaDatabase,
} from "./mindcore-state-db-schema-policy.js";
import { ensureMindCoreStateRuntimeSchema as ensureSchema } from "./mindcore-state-db-schema-runtime.js";
import {
  admitStateSchemaFacts,
  assertSupportedStateSchemaVersion,
  readStateSchemaContentVersion,
} from "./mindcore-state-db-schema-version.js";
import {
  initializeNativeMindCoreStateConnection,
  withMindCoreStateStartupCheckpointConnection,
} from "./mindcore-state-db-startup-checkpoint.js";
import { runManagedStateTransaction } from "./mindcore-state-db-transaction.js";
import { resolveDatabasePath } from "./mindcore-state-db.paths.js";
import { assertMindCoreStateWriteAllowedAtPath } from "./mindcore-state-ownership-preflight.js";
import {
  assertMindCoreStateWriteAllowed,
  isMindCoreStateWriteContentionError,
} from "./mindcore-state-ownership.js";
import { withPostgresSchemaAdmissionRetry } from "./mindcore-state-postgres-admission.js";
import {
  readStateSchemaPublicationBlocker,
  type StateSchemaPublicationBlocker,
} from "./mindcore-state-schema-publication.js";

export { registerMindCoreStateDatabaseLifecycleListener } from "./mindcore-state-db-cache.js";

export { MINDCORE_DATABASE_SCHEMA_DOCS_URL, MINDCORE_SQLITE_BUSY_TIMEOUT_MS };
export type {
  MindCoreStateDatabase,
  MindCoreStateDatabaseOptions,
  MindCoreStateDatabaseSchemaMigration,
} from "./mindcore-state-db-contract.js";
export { assertMindCoreStateDatabaseForMaintenance } from "./mindcore-state-db-maintenance.js";
export { ensureMindCoreStatePermissions } from "./mindcore-state-db-permissions.js";
export { detectMindCoreStateDatabaseSchemaMigrations } from "./mindcore-state-db-schema-discovery.js";

const deferredStateDatabases = new WeakSet<EngineConnection>();

type StateSchemaRepairResult = { changes: string[]; warnings: string[]; failure?: unknown };

export function repairMindCoreStateDatabaseSchema(
  options: MindCoreStateDatabaseOptions & {
    versionMigrationOnly?: boolean;
    integrityCheck?: "quick" | "full";
  } = {},
): StateSchemaRepairResult {
  if (isStatePostgres()) {
    openMindCoreStateDatabase(options);
    return { changes: [], warnings: [] };
  }
  return repairDoctorStateSchema(options, options.versionMigrationOnly ? "version" : "doctor");
}

/** Explicit Doctor maintenance before config readers encounter a quarantined index. */
export async function repairMindCoreStateDatabaseIndexesForDoctor(
  options: MindCoreStateDatabaseOptions & { integrityCheck?: "quick" | "full" } = {},
): Promise<StateSchemaRepairResult> {
  if (isStatePostgres()) {
    await openMindCoreStateDatabaseForDoctor(options);
    return { changes: [], warnings: [] };
  }
  return repairDoctorStateSchemaAsync(
    { ...options, integrityCheck: options.integrityCheck ?? "full" },
    "indexes",
  );
}

/** Repair known catalog damage and preserve orphan rows before Doctor backs up or loads state. */
export async function repairMindCoreStateDatabaseReadabilityForDoctor(
  options: MindCoreStateDatabaseOptions & { integrityCheck?: "quick" | "full" } = {},
): Promise<StateSchemaRepairResult> {
  if (isStatePostgres()) {
    await openMindCoreStateDatabaseForDoctor(options);
    return { changes: [], warnings: [] };
  }
  return repairDoctorStateSchemaAsync(options, "readability");
}

/** Prepare schema and retire resources only when the admitted operation actually repairs it. */
export async function prepareMindCoreStateDatabaseSchema(
  options: MindCoreStateDatabaseOptions & {
    integrityCheck?: "quick" | "full";
    legacyCronDefaultStoreKey?: string;
  } = {},
  mode: "automatic" | "doctor-preparation" | "doctor" = "automatic",
): Promise<StateSchemaRepairResult> {
  if (isStatePostgres()) {
    await openMindCoreStateDatabaseForDoctor(options);
    return { changes: [], warnings: [] };
  }
  const env = options.env ?? process.env;
  const pathname = resolveDatabasePath(options);
  assertMindCoreStateSchemaRepairAllowed(pathname);
  if (!existsSync(pathname)) {
    return { changes: [], warnings: [] };
  }

  const scope = mode === "automatic" ? "automatic" : "doctor";
  await assertMindCoreStateWriteAllowedAtPath({
    databasePath: pathname,
    env,
    recoverOrphanedSidecars: false,
    ...(scope === "doctor"
      ? { openStateSchemaReadAdmission: openDoctorStateSchemaReadAdmission }
      : {}),
  });
  let repairStarted = false;
  try {
    // Doctor repairs unless its read-only plan proves every condition the repair acts on
    // has nothing to do; an undecidable plan repairs, as before (#155446).
    // Only Doctor loads its plan; ordinary preparation keeps this module's import closure.
    let needsRepair =
      mode === "doctor" &&
      (
        await (
          await import("./mindcore-state-db-doctor-repair-plan.js")
        ).planMindCoreStateDatabaseDoctorRepair({ env, integrityCheck: options.integrityCheck })
      ).decision !== "none";
    if (mode === "doctor" && !needsRepair) {
      return { changes: [], warnings: [] };
    }
    if (mode === "doctor-preparation") {
      try {
        stateDbCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(pathname, env);
      } catch {
        // The full repair must clear quarantine before dependent readers can proceed.
        needsRepair = true;
      }
    }
    if (
      !needsRepair &&
      !(await needsMindCoreStateDatabaseSchemaRepair(pathname, scope, options.integrityCheck))
    ) {
      return { changes: [], warnings: [] };
    }
    repairStarted = true;
    // Retire prior writers and publish their native-close receipts before the
    // private repair handle validates its source and acquires exclusive custody.
    await closeMindCoreStateDatabaseByPathAsync(pathname);
    const repairArgs: Parameters<typeof repairStateSchema> = [
      pathname,
      env,
      scope,
      options.integrityCheck,
      options.legacyCronDefaultStoreKey,
    ];
    return scope === "automatic"
      ? withStateDatabaseSchemaMaintenance({ databasePath: pathname }, () =>
          repairStateSchema(...repairArgs),
        )
      : await withStateDatabaseSchemaMaintenanceAsync({ databasePath: pathname }, () =>
          repairStateSchemaAsync(...repairArgs),
        );
  } finally {
    // Readiness checks borrow the live generation; only admitted repair retires it.
    if (repairStarted) {
      await closeMindCoreStateDatabaseByPathAsync(pathname);
    }
  }
}

/** Bootstrap fresh/native-only state canonically before startup checkpoint access. */
export function withMindCoreStateStartupMigrationCheckpointDatabase<T>(
  callback: (db: EngineConnection) => T,
  options: MindCoreStateDatabaseOptions & {
    atomic?: boolean;
    sealOnClose?: boolean;
    singleStatement?: true;
  } = {},
): T {
  assertMindCoreStateSchemaRepairAllowed(resolveDatabasePath(options));
  if (isStatePostgres()) {
    return withEngineStoreAdmission(() => {
      const database = openMindCoreStateDatabase(options);
      try {
        return runMindCoreStateWriteTransaction(({ db }) => callback(db), { ...options, database });
      } finally {
        if (options.sealOnClose) {
          stateDbCache.sealMindCoreStateDatabaseByPath(database.path);
        }
      }
    });
  }
  const database = getMindCoreStateDatabaseIfOpen(options);
  if (database && isPostgresSqlConnection(database.db)) {
    requireNativeDatabaseFile("postgres", "repair");
  }
  if (
    database &&
    getAdmittedSqliteSchemaFacts(database.db)?.userVersion === MINDCORE_STATE_SCHEMA_VERSION
  ) {
    // Lease rows use the admitted owner; legacy/native bootstrap still needs its
    // separate integrity-proven connection before the full schema can be opened.
    const result = runMindCoreStateWriteTransaction(
      ({ db }) => {
        if (isPostgresSqlConnection(db)) {
          requireNativeDatabaseFile("postgres", "repair");
        }
        return callback(db);
      },
      { env: options.env, path: database.path },
      {
        operationLabel: "state.startup-checkpoint.write",
        singleStatement: options.singleStatement,
      },
    );
    if (options.sealOnClose) {
      stateDbCache.sealMindCoreStateDatabaseByPath(database.path);
    }
    return result;
  }
  return withMindCoreStateStartupCheckpointConnection(callback, options, ensureSchema);
}

/** Complete native bootstrap without migrating mature shared state. */
export function initializeNativeMindCoreStateDatabase(
  options: MindCoreStateDatabaseOptions = {},
): void {
  if (isStatePostgres()) {
    requireNativeDatabaseFile("postgres", "repair");
  }
  initializeNativeMindCoreStateConnection(options, (db, pathname, env, initialization) =>
    ensureSchema(db, pathname, env, initialization, MINDCORE_SQLITE_BUSY_TIMEOUT_MS, true),
  );
}

export { openExistingMindCoreStateDatabaseReadOnly } from "./mindcore-state-db-read-connection.js";

type StateDatabaseOpenStep = {
  run(): MindCoreStateDatabase;
  runAsync(): Promise<MindCoreStateDatabase>;
};

function openMindCoreStateDatabaseWithBusyTimeout(
  ...args: Parameters<typeof openStateDatabaseSteps>
): MindCoreStateDatabase {
  return runStateOpenSteps(openStateDatabaseSteps(...args));
}

type DoctorStateDatabaseOpenOptions = MindCoreStateDatabaseOptions & {
  clientCredentialMigrationFromVersion?: number;
};

/** Await initial capture before publishing the ordinary cached Doctor writer. */
export async function openMindCoreStateDatabaseForDoctor(
  options: DoctorStateDatabaseOpenOptions = {},
): Promise<MindCoreStateDatabase> {
  const signal = resolveSqliteInspectionSignal(getAsyncWorkSignal());
  await prepareArtifactPreservingSqliteRead(
    options.database?.path ?? resolveDatabasePath(options),
    signal,
  );
  return runStateOpenStepsAsync(openStateDatabaseSteps(options));
}

function* openStateDatabaseSteps(
  options: DoctorStateDatabaseOpenOptions = {},
  busyTimeoutMs = MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
  lockFailureReporting: SqliteLockFailureReporting = "report",
  remainingColdAdmissionTimeout?: () => number,
): Generator<StateDatabaseOpenStep, MindCoreStateDatabase, MindCoreStateDatabase> {
  getMindCoreDatabaseMaintenanceScope()?.assertAdmission();
  const env = options.env ?? process.env;
  const pathname = options.database?.path ?? resolveDatabasePath(options);
  if (isArtifactPreservingStateRead("agent", pathname)) {
    assertStateFileSnapshotAllowed();
    stateDbCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(pathname, env);
    const db = openSqliteReadOnlyDatabase(pathname, { timeout: busyTimeoutMs });
    assertSupportedStateSchemaVersion(db, pathname);
    return readOnlyStateDatabase({ db, path: pathname }, () => {
      db.close();
      return true;
    });
  }
  const existingSchema = !options.database && isExistingMindCoreStateSchema(pathname);
  const cached = options.database ?? stateDbCache.getCachedMindCoreStateDatabase(pathname);
  if (cached && (options.database || cached.db.isOpen)) {
    if (!options.database) {
      // A refused cache borrow did not open or damage the database. Failure owners
      // publish their own retirement events; caller admission must not retire it.
      stateDbCache.assertMindCoreStateDatabaseOpenAllowed(pathname);
    }
    assertStateDatabaseSchemaAdmission(cached);
    assertMindCoreStateWriteAllowed({
      database: cached.db,
      databasePath: pathname,
      env,
      schemaReady: stateDbCache.isMindCoreStateDatabaseSchemaReady(cached),
    });
    observeMindCoreDatabaseMaintenanceResource(cached.db);
    if (options.database) {
      stateDbCache.touchStateDatabase(cached);
    } else if (!existingSchema && deferredStateDatabases.has(cached.db)) {
      reconcileMindCoreStateSchemaPublication(options);
      if (
        getStateSchemaVersionAdmission(cached.db)?.userVersion === MINDCORE_STATE_SCHEMA_VERSION
      ) {
        deferredStateDatabases.delete(cached.db);
      }
    }
    return cached;
  }
  let unpublished: MindCoreStateDatabase | undefined;
  try {
    const open = <T>(
      remaining: () => number,
      acquire: (params: Parameters<typeof openUnpublishedStateDatabase>[0]) => T,
    ) => {
      getMindCoreDatabaseMaintenanceScope()?.assertAdmission();
      stateDbCache.assertMindCoreStateDatabaseOpenAllowed(pathname);
      stateDbCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(pathname, env);
      if (cached) {
        // A closed handle can leave Kysely and WAL helpers cached.
        stateDbCache.closeStaleCachedMindCoreStateDatabase(cached);
      }
      return acquire({
        pathname,
        env,
        busyTimeoutMs: remaining(),
        lockFailureReporting,
        existingSchema,
        initializationAgentPaths: options.initializationAgentPaths,
        clientCredentialMigrationFromVersion: options.clientCredentialMigrationFromVersion,
        ensureSchema: (database, initialization, credentialCustody) =>
          ensureSchema(
            database,
            pathname,
            env,
            initialization,
            remaining(),
            false,
            undefined,
            credentialCustody,
          ),
        recordOpenFailure: recordMindCoreStateDatabaseOpenFailure,
      });
    };
    const acquire = <T>(read: (params: Parameters<typeof openUnpublishedStateDatabase>[0]) => T) =>
      remainingColdAdmissionTimeout
        ? open(remainingColdAdmissionTimeout, read)
        : withStateDatabaseColdAdmission({ databasePath: pathname, busyTimeoutMs }, (remaining) =>
            open(remaining, read),
          );
    unpublished = yield {
      run() {
        return acquire(openUnpublishedStateDatabase);
      },
      runAsync() {
        return acquire(openUnpublishedStateDatabaseAsync);
      },
    };
    resolveSqliteInspectionSignal(getAsyncWorkSignal())?.throwIfAborted();
    getMindCoreDatabaseMaintenanceScope()?.assertAdmission();
    if (!isPostgresSqlConnection(unpublished.db)) {
      setSqliteBusyTimeout(unpublished.db, busyTimeoutMs);
    }
  } catch (error) {
    if (lockFailureReporting === "report" || !isMindCoreStateWriteContentionError(error)) {
      stateDbCache.recordMindCoreStateDatabaseLifecycleOpenError(pathname, error);
    }
    if (unpublished) {
      const errors = stateDbCache.closeUnpublishedMindCoreStateDatabaseHandle(unpublished);
      if (errors.length > 0) {
        throw createSqliteLifecycleAggregateError(
          [error, ...errors],
          `Fresh MindCore state database open failed releasing access and closing its unpublished handle for ${pathname}.`,
          error,
        );
      }
    }
    throw error;
  }
  if (existingSchema) {
    recordExistingMindCoreStateSchemaDatabase(unpublished.db, pathname);
  }
  const database = stateDbCache.publishMindCoreStateDatabase(unpublished, env);
  try {
    if (
      !existingSchema &&
      readPublishedStateSchemaVersion(database.db) < MINDCORE_STATE_SCHEMA_VERSION
    ) {
      deferredStateDatabases.add(database.db);
      reconcileMindCoreStateSchemaPublication(options);
    }
    return database;
  } catch (error) {
    // Failed publication can retain this cached handle before the caller can
    // restore its temporary busy timeout. Ordinary later writes keep their policy.
    if (database.db.isOpen && !isPostgresSqlConnection(database.db)) {
      setSqliteBusyTimeout(database.db, MINDCORE_SQLITE_BUSY_TIMEOUT_MS);
    }
    throw error;
  }
}

export function openMindCoreStateDatabase(
  options: MindCoreStateDatabaseOptions = {},
): MindCoreStateDatabase {
  return openMindCoreStateDatabaseWithBusyTimeout(options);
}

/** The Gateway watcher also publishes without requiring a new physical database open. */
export function reconcileMindCoreStateSchemaPublication(
  options: MindCoreStateDatabaseOptions = {},
): StateSchemaPublicationBlocker | undefined {
  if (isExistingMindCoreStateSchema(options.database?.path ?? resolveDatabasePath(options))) {
    return undefined;
  }
  const pending = withExistingMindCoreStateDatabaseReadOnly(({ db }) => {
    if (
      readPublishedStateSchemaVersion(db) >= MINDCORE_STATE_SCHEMA_VERSION ||
      readStateSchemaContentVersion(db) < MINDCORE_STATE_SCHEMA_VERSION
    ) {
      return undefined;
    }
    if (isPostgresSqlConnection(db)) {
      requireNativeDatabaseFile("postgres", "repair");
    }
    return { blocker: readStateSchemaPublicationBlocker(db) };
  }, options);
  if (!pending || pending.blocker) {
    return pending?.blocker;
  }
  const pathname = resolveDatabasePath(options);
  try {
    return withStateDatabaseSchemaMaintenance({ databasePath: pathname }, () =>
      runMindCoreStateWriteTransaction(
        ({ db }) => {
          if (isPostgresSqlConnection(db)) {
            requireNativeDatabaseFile("postgres", "repair");
          }
          // The advisory read may race a new update. Re-read every driver under the write lock.
          const blocker = readStateSchemaPublicationBlocker(db);
          if (blocker) {
            return blocker;
          }
          assertMindCoreStateDatabaseForMaintenance(db, { pathname });
          markCurrentStateSchemaVersion(db);
          return undefined;
        },
        options,
        { operationLabel: "state.schema.publish" },
      ),
    );
  } catch (error) {
    // Current content is ready for readers; a live Gateway owns optional publication.
    if (error instanceof StateSchemaMutationConflictError) {
      return undefined;
    }
    throw error;
  }
}

/** Run one operation through the shared owner without waiting synchronously on SQLite locks. */
export function runWithMindCoreStateBusyTimeout<T>(
  operation: (database: MindCoreStateDatabase) => T,
  options: MindCoreStateDatabaseOptions,
  busyTimeoutMs: number,
): T {
  if (
    isArtifactPreservingStateRead("agent", options.database?.path ?? resolveDatabasePath(options))
  ) {
    return operation(openMindCoreStateDatabaseWithBusyTimeout(options, busyTimeoutMs));
  }
  getMindCoreDatabaseMaintenanceScope()?.assertAdmission();
  const normalizedTimeoutMs = normalizeSqliteNonNegativeInteger(busyTimeoutMs, "busyTimeoutMs");
  const existing = options.database ?? getMindCoreStateDatabaseIfOpen(options);
  if (existing) {
    assertStateDatabaseSchemaAdmission(existing);
    const execute = () => {
      observeMindCoreDatabaseMaintenanceResource(existing.db);
      stateDbCache.touchStateDatabase(existing);
      return operation(existing);
    };
    if (isPostgresSqlConnection(existing.db)) {
      return execute();
    }
    return runWithSqliteBusyTimeout(existing.db, normalizedTimeoutMs, execute, {
      lockFailureReporting: "suppress",
    });
  }
  const opened = openMindCoreStateDatabaseWithBusyTimeout(options, normalizedTimeoutMs, "suppress");
  try {
    if (isPostgresSqlConnection(opened.db)) {
      return operation(opened);
    }
    return runWithSqliteBusyTimeout(opened.db, normalizedTimeoutMs, () => operation(opened), {
      lockFailureReporting: "suppress",
    });
  } finally {
    if (opened.db.isOpen && !isPostgresSqlConnection(opened.db)) {
      setSqliteBusyTimeout(opened.db, MINDCORE_SQLITE_BUSY_TIMEOUT_MS);
    }
  }
}

/** Run an admitted shared-state write; complete single statements may use autocommit. */
export function runMindCoreStateWriteTransaction<T>(
  operation: (database: MindCoreStateDatabase) => T,
  options: MindCoreStateDatabaseOptions = {},
  transactionOptions: StateWriteTransactionOptions = {},
): T {
  if (
    isArtifactPreservingStateRead("agent", options.database?.path ?? resolveDatabasePath(options))
  ) {
    throw new Error("Programming error: shared-state write during artifact-preserving inspection.");
  }
  getMindCoreDatabaseMaintenanceScope()?.assertAdmission();
  const existing = options.database ?? getMindCoreStateDatabaseIfOpen(options);
  if (existing) {
    isExistingMindCoreStateSchema(existing.path, existing.db);
    if (options.database) {
      assertStateDatabaseAccessAllowed(existing.path);
    }
  }
  let database = existing;
  let callbackEntered = false;
  let committed: { database: MindCoreStateDatabase; value: T };
  const execute = (remaining?: () => number) => {
    // A supplied writer is already selected; its authoritative rows are read after BEGIN.
    const acquired =
      database ??
      openMindCoreStateDatabaseWithBusyTimeout(
        options,
        MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
        "report",
        remaining,
      );
    database = acquired;
    const write = () =>
      runManagedStateTransaction(
        acquired.db,
        () => {
          if (isPostgresSqlConnection(acquired.db)) {
            admitStateSchemaFacts(acquired.db, acquired.path);
          }
          assertStateDatabaseSchemaAdmission(acquired);
          // Recheck cached-path admission after a cold-open contention retry.
          if (!options.database) {
            getMindCoreStateDatabaseIfOpen(options);
          }
          assertMindCoreStateWriteAllowed({
            database: acquired.db,
            databasePath: acquired.path,
            env: options.env ?? process.env,
            schemaReady: stateDbCache.isMindCoreStateDatabaseSchemaReady(acquired),
          });
          observeMindCoreDatabaseMaintenanceResource(acquired.db);
          if (options.database) {
            stateDbCache.touchStateDatabase(acquired);
          }
          callbackEntered = true;
          return operation(acquired);
        },
        {
          databaseLabel: acquired.path,
          ...transactionOptions,
          ...(remaining ? { busyTimeoutMs: remaining() } : {}),
          operationLabel:
            transactionOptions.operationLabel ??
            captureSqliteReaderOwner()?.operation ??
            "state.write",
        },
      );
    // Replay only admission failures before caller work, after a completed rollback.
    const value = isPostgresSqlConnection(acquired.db)
      ? withPostgresSchemaAdmissionRetry(acquired.db, write, () => !callbackEntered)
      : write();
    return { database: acquired, value };
  };
  try {
    committed = existing
      ? execute()
      : withStateDatabaseColdAdmission(
          {
            databasePath: resolveDatabasePath(options),
            busyTimeoutMs: transactionOptions.busyTimeoutMs ?? MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
            canRetry() {
              if (
                callbackEntered ||
                (database && (!database.db.isOpen || database.db.isTransaction))
              ) {
                return false;
              }
              if (database) {
                assertTransactionUsable(database.db);
                // A schema owner interrupted first admission. Reopen after it settles;
                // the schema admitted before the wait no longer describes that handoff.
                if (!isPostgresSqlConnection(database.db)) {
                  invalidateSqliteSchemaFacts(database.db);
                }
                stateDbCache.closeMindCoreStateDatabaseByPath(database.path);
                database = undefined;
              }
              return true;
            },
          },
          execute,
        );
  } catch (error) {
    if (database) {
      stateDbCache.evictMindCoreStateDatabaseAfterCorruption(database, error);
    }
    throw error;
  }
  try {
    if (!isExistingMindCoreStateSchema(committed.database.path, committed.database.db)) {
      ensureMindCoreStatePermissions(committed.database.path, options.env ?? process.env);
    }
  } catch {
    // The write already committed; permission hardening is best-effort here so
    // callers never retry an operation that is durable in SQLite.
  }
  return committed.value;
}

/**
 * Return a shared state handle this process already holds open, if any.
 *
 * Read-only callers use this to avoid opening a connection per call; it never
 * creates, repairs, or registers a handle.
 */
function getMindCoreStateDatabaseIfOpen(
  options: MindCoreStateDatabaseOptions = {},
): MindCoreStateDatabase | undefined {
  const pathname = resolveDatabasePath(options);
  isExistingMindCoreStateSchema(pathname);
  const cached = stateDbCache.getCachedMindCoreStateDatabase(pathname);
  if (cached?.db.isOpen) {
    isExistingMindCoreStateSchema(cached.path, cached.db);
  }
  return cached?.db.isOpen ? cached : undefined;
}

export {
  clearMindCoreStateDatabaseOpenFailure,
  closeMindCoreStateDatabaseByPathAsync,
  closeMindCoreStateDatabase,
  closeMindCoreStateDatabaseAsync,
  isMindCoreStateDatabaseOpen,
  closeMindCoreStateDatabaseForTest,
} from "./mindcore-state-db-cache.js";
