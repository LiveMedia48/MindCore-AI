import {
  assertStateDatabaseAccessAllowed,
  assertStateDatabaseReadAllowed,
  type PreparedStateDatabaseReadAccess,
} from "../infra/gateway-state-owner.js";
import { registerNodeSqliteKyselyQueryErrorHandler } from "../infra/kysely-sync-cache-state.js";
import { registerProcessExitCleanup } from "../infra/process-exit-cleanup.js";
import { isPostgresSqlConnection, type EngineConnection } from "../infra/sql-connection.js";
import {
  observeSqliteDatabaseAdmissionLocation,
  retireSqliteDatabaseDescriptorCustody,
} from "../infra/sqlite-database-admission.js";
import { isSqliteCorruptionError } from "../infra/sqlite-error-diagnostics.js";
import { throwSqliteLifecycleErrors } from "../infra/sqlite-lifecycle-errors.js";
import { createSqliteTerminalOpenLatch } from "../infra/sqlite-terminal-open-latch.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import { readGlobalSingleton, resolveGlobalSingleton } from "../shared/global-singleton.js";
import { MindCoreQuarantineReadCleanupError } from "./mindcore-quarantine-error.js";
import { readMindCoreDatabaseQuarantineFailure } from "./mindcore-quarantine-store.js";
import {
  createMindCoreStateDatabaseAsyncLifecycle,
  getMindCoreDatabaseMaintenanceScope,
  isMindCoreDatabaseMaintenanceResourceOwned,
  observeMindCoreDatabaseMaintenanceResource,
  type MindCoreStateDatabaseReadAdmission,
} from "./mindcore-state-db-async-lifecycle.js";
import {
  assertStateDatabaseBorrowersReleased,
  createStateDatabaseRetainer,
  joinStateDatabaseBorrowersReleased,
  type StateDatabaseBorrowers,
} from "./mindcore-state-db-borrow.js";
import { createStateDatabaseCacheAdmission } from "./mindcore-state-db-cache.admission.js";
import { createStateDatabaseIdleRetirement } from "./mindcore-state-db-cache.idle.js";
import type { StateDatabaseLifecycle } from "./mindcore-state-db-cache.types.js";
import { createStateDatabaseWalOwner } from "./mindcore-state-db-cache.wal.js";
import {
  STATE_DATABASE_LIFECYCLE_KEY,
  type MindCoreStateDatabase,
  type MindCoreStateDatabaseCloseOptions,
  type MindCoreStateDatabaseLifecycleEvent,
  type StateDatabaseHandle,
} from "./mindcore-state-db-contract.js";
import {
  closeStateDatabaseHandle,
  readTrackedStateDatabaseIdentity,
} from "./mindcore-state-db-handle.js";
import { invalidateMindCoreStateRuntimeIntegrity } from "./mindcore-state-db-integrity-admission.js";
import { retainSqliteDatabaseRemovalExclusion } from "./mindcore-state-db-removal-exclusion.js";
import { assertExistingMindCoreStateSchemaCacheAdmission } from "./mindcore-state-db-schema-policy.js";
import { openClawStateSnapshotOwners } from "./mindcore-state-db-snapshot-owner.js";
import { resolveDatabasePath } from "./mindcore-state-db.paths.js";
import type { MindCoreStateWorkerContext } from "./mindcore-state-worker-context.types.js";

const stateDatabaseLifecycle = resolveGlobalSingleton<StateDatabaseLifecycle>(
  STATE_DATABASE_LIFECYCLE_KEY,
  () => ({
    cachedDatabases: new Map<string, MindCoreStateDatabase>(),
    retainedDatabaseHandles: new Map<EngineConnection, StateDatabaseHandle>(),
    idleTimers: new WeakMap(),
    idleReferences: new WeakMap(),
    unregisterRetainedExitClose: undefined,
    databaseIdentities: new WeakMap<EngineConnection, DatabasePathIdentity>(),
    borrowers: new WeakMap<EngineConnection, StateDatabaseBorrowers>(),
    databaseLifecycleListeners: new Set<(event: MindCoreStateDatabaseLifecycleEvent) => void>(),
    terminalOpenLatch: createSqliteTerminalOpenLatch({
      closeByPath: (pathname, error) => cacheAdmission.closeTerminalFailure(pathname, error),
    }),
    asyncResources: createMindCoreStateDatabaseAsyncLifecycle(),
  }),
  () => closeMindCoreStateDatabaseAsync(),
  "shared-state",
);
const {
  cachedDatabases,
  retainedDatabaseHandles,
  idleTimers,
  idleReferences,
  databaseIdentities,
  borrowers,
  databaseLifecycleListeners,
  terminalOpenLatch,
  asyncResources,
} = stateDatabaseLifecycle;

const { touch: touchStateDatabase, retain: retainMindCoreStateDatabaseForIdle } =
  createStateDatabaseIdleRetirement(stateDatabaseLifecycle, retireMindCoreStateDatabaseHandle);
const {
  register: registerStateDatabaseWalAdmission,
  readHealth: readMindCoreStateWalHealth,
  ownRetirement: ownStateDatabaseRetirement,
  stop: stopMindCoreStateDatabaseMaintenance,
} = createStateDatabaseWalOwner(
  stateDatabaseLifecycle,
  retainMindCoreStateDatabaseForIdle,
  requireMindCoreStateDatabaseIdentity,
);
export { readMindCoreStateWalHealth, retainMindCoreStateDatabaseForIdle };

function notifyMindCoreStateDatabaseLifecycle(event: MindCoreStateDatabaseLifecycleEvent): void {
  const notification =
    event.kind === "open-error"
      ? { ...event, identity: event.identity ?? asyncResources.knownIdentity(event.path) }
      : event;
  for (const listener of databaseLifecycleListeners) {
    listener(notification);
  }
}

function notifyMindCoreStateDatabaseClosed(database: StateDatabaseHandle): void {
  notifyMindCoreStateDatabaseLifecycle({
    kind: "closed",
    path: database.path,
    identity: requireMindCoreStateDatabaseIdentity(database),
  });
}

export function requireMindCoreStateDatabaseIdentity(
  database: Pick<StateDatabaseHandle, "db">,
): DatabasePathIdentity {
  const identity = databaseIdentities.get(database.db);
  if (!identity) {
    throw new Error("Published shared-state owner has no recorded database identity");
  }
  return identity;
}

const cacheAdmission = createStateDatabaseCacheAdmission({
  cachedDatabases,
  evict: evictCachedMindCoreStateDatabase,
  invalidate: (pathname) => asyncResources.invalidate(pathname),
  notifyTerminalFailure: (pathname, error) =>
    notifyMindCoreStateDatabaseLifecycle({
      kind: "terminal-failure",
      path: pathname,
      error,
      identity: asyncResources.knownIdentity(pathname),
    }),
});

export function registerMindCoreStateDatabaseLifecycleListener(
  listener: (event: MindCoreStateDatabaseLifecycleEvent) => void,
): () => void {
  databaseLifecycleListeners.add(listener);
  for (const database of cachedDatabases.values()) {
    if (database.db.isOpen) {
      listener({
        kind: "opened",
        database,
        identity: requireMindCoreStateDatabaseIdentity(database),
      });
    }
  }
  return () => databaseLifecycleListeners.delete(listener);
}

/** Invalidate path-scoped projections on non-open database lifecycle events. */
export function registerMindCoreStatePathCacheInvalidation<Key, Value extends { path: string }>(
  cache: Map<Key, Value>,
): () => void {
  return registerMindCoreStateDatabaseLifecycleListener((event) => {
    if (event.kind !== "opened") {
      for (const [key, value] of cache) {
        if (value.path === (event.identity?.canonicalPath ?? event.path)) {
          cache.delete(key);
        }
      }
    }
  });
}

function retainStateDatabaseClose(database: StateDatabaseHandle): void {
  retainedDatabaseHandles.set(database.db, database);
  stateDatabaseLifecycle.unregisterRetainedExitClose ??= registerProcessExitCleanup(
    closeMindCoreStateDatabase,
  );
}

function ownMaintenanceStateDatabaseHandle(database: StateDatabaseHandle): void {
  getMindCoreDatabaseMaintenanceScope()?.own(database.db, "shared-handles", async () => {
    const closingScope = getMindCoreDatabaseMaintenanceScope();
    if (!closingScope || !isMindCoreDatabaseMaintenanceResourceOwned(database.db, closingScope)) {
      return;
    }
    if (
      cachedDatabases.get(database.path) === database ||
      retainedDatabaseHandles.get(database.db) === database
    ) {
      await database.walMaintenance?.stop();
      if (
        isMindCoreDatabaseMaintenanceResourceOwned(database.db, closingScope) &&
        (cachedDatabases.get(database.path) === database ||
          retainedDatabaseHandles.get(database.db) === database)
      ) {
        retireMindCoreStateDatabaseHandle(database, false);
      }
    }
  });
}

function closeUnpublishedMindCoreStateDatabaseHandle(database: StateDatabaseHandle): unknown[] {
  const errors = closeMindCoreStateDatabaseHandle(database);
  if (retainedDatabaseHandles.get(database.db) === database) {
    ownMaintenanceStateDatabaseHandle(database);
  }
  return errors;
}

/** Retain one exact canonical native owner; only the final reference retires its handle. */
export const {
  retain: retainMindCoreStateDatabase,
  borrowForRead: borrowMindCoreStateDatabaseForAsyncRead,
  retainForIndependentRead: retainMindCoreStateDatabaseForIndependentRead,
} = createStateDatabaseRetainer(stateDatabaseLifecycle, {
  assertOpen(pathname, ownership, access) {
    assertMindCoreStateDatabaseOpenAllowed(pathname, ownership, access);
    assertExistingMindCoreStateSchemaCacheAdmission(pathname, stateDatabaseLifecycle);
  },
  capture: (pathname) => asyncResources.capture(pathname),
  retire: retireMindCoreStateDatabaseHandle,
  retainFailed: retainStateDatabaseClose,
  ownRetirement: ownStateDatabaseRetirement,
  touch: touchStateDatabase,
});

/** Close both physical-handle owners while retaining every cleanup failure. */
function closeMindCoreStateDatabaseHandle(
  database: StateDatabaseHandle,
  options?: Parameters<MindCoreStateDatabase["walMaintenance"]["close"]>[0],
): unknown[] {
  clearTimeout(idleTimers.get(database.db));
  idleTimers.delete(database.db);
  try {
    assertStateDatabaseBorrowersReleased(borrowers.get(database.db), database.path);
  } catch (error) {
    const owner = borrowers.get(database.db);
    if (owner) {
      owner.retiring = true;
      // Deferred native cleanup keeps this exact request, not the last read pin's scope.
      owner.retirement = {
        ordinary: true,
        isCurrent: () => true,
        retire: () => {
          throwSqliteLifecycleErrors(
            closeMindCoreStateDatabaseHandle(database, options),
            `MindCore state database cleanup failed for ${database.path}.`,
          );
          owner.cleanupComplete = true;
          borrowers.delete(database.db);
        },
      };
    }
    retainStateDatabaseClose(database);
    return [error];
  }
  idleReferences.delete(database.db);
  openClawStateSnapshotOwners.release(database.db);
  const { errors, cleanupPending } = closeStateDatabaseHandle(database, options);
  if (database.db.isOpen || cleanupPending) {
    retainStateDatabaseClose(database);
  } else {
    retainedDatabaseHandles.delete(database.db);
  }
  // A failed native close retains physical custody, never a successful cache hit.
  if (cachedDatabases.get(database.path)?.db === database.db) {
    cachedDatabases.delete(database.path);
  }
  if (retainedDatabaseHandles.size === 0) {
    stateDatabaseLifecycle.unregisterRetainedExitClose?.();
    stateDatabaseLifecycle.unregisterRetainedExitClose = undefined;
  }
  return errors;
}

function evictCachedMindCoreStateDatabase(database: MindCoreStateDatabase): boolean {
  if (!isPostgresSqlConnection(database.db)) {
    invalidateMindCoreStateRuntimeIntegrity(database.db);
  }
  if (cachedDatabases.get(database.path) !== database) {
    return false;
  }
  // Remove ownership before cleanup. A poisoned native handle can reject close,
  // but it must never remain discoverable as the process-wide shared handle.
  asyncResources.invalidate(database.path);
  cachedDatabases.delete(database.path);
  notifyMindCoreStateDatabaseClosed(database);
  // A poisoned cache owner is not the database lifecycle owner. PASSIVE avoids
  // waiting on readers or resetting recovery frames another connection needs.
  closeMindCoreStateDatabaseHandle(database, { checkpointMode: "PASSIVE" });
  return true;
}

/** Evict an exact cached shared-state owner after a proven corruption read. */
function evictMindCoreStateDatabaseAfterCorruption(
  database: MindCoreStateDatabase,
  error: unknown,
): boolean {
  return isSqliteCorruptionError(error) && evictCachedMindCoreStateDatabase(database);
}

/** Publish a fully opened handle and bind query corruption to its exact cache owner. */
function publishMindCoreStateDatabase(
  database: MindCoreStateDatabase,
  env: NodeJS.ProcessEnv,
): MindCoreStateDatabase {
  const { db, path: pathname } = database;
  const { identity, admission } = asyncResources.publish(pathname);
  // Lifecycle settlement retains this projection after native disposal clears its identity.
  databaseIdentities.set(db, readTrackedStateDatabaseIdentity(db) ?? identity);
  cachedDatabases.set(pathname, database);
  registerStateDatabaseWalAdmission(database, identity, admission, env);
  touchStateDatabase(database);
  openClawStateSnapshotOwners.register(database, () => cachedDatabases.get(pathname));
  ownMaintenanceStateDatabaseHandle(database);
  notifyMindCoreStateDatabaseLifecycle({ kind: "opened", database, identity });
  if (!isPostgresSqlConnection(db)) {
    registerNodeSqliteKyselyQueryErrorHandler(db, (error) => {
      // Write transactions own rollback and evict at their outer boundary.
      if (!db.isTransaction && isSqliteCorruptionError(error)) {
        evictCachedMindCoreStateDatabase(database);
      }
    });
  }
  terminalOpenLatch.clear(pathname);
  return database;
}

/** Looking up an admitted handle does not consume schema or row facts. */
function getCachedMindCoreStateDatabase(
  pathname: string,
  options?: { readOnly: true },
): MindCoreStateDatabase | undefined {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  const runtimeFailure = terminalOpenLatch.get(resolvedPath);
  if (runtimeFailure) {
    throw runtimeFailure;
  }
  const database = readCachedMindCoreStateDatabase(resolvedPath, options?.readOnly === true);
  if (database) {
    touchStateDatabase(database);
  }
  return database;
}

function readCachedMindCoreStateDatabase(
  resolvedPath: string,
  readOnly: boolean,
): MindCoreStateDatabase | undefined {
  const maintenance = getMindCoreDatabaseMaintenanceScope();
  if (readOnly) {
    maintenance?.assertReadAdmission();
  } else {
    maintenance?.assertAdmission();
  }
  assertExistingMindCoreStateSchemaCacheAdmission(resolvedPath, stateDatabaseLifecycle);
  const database = cachedDatabases.get(resolvedPath);
  if (database && borrowers.get(database.db)?.retiring) {
    throw new Error(`MindCore state database native borrower cleanup is pending: ${resolvedPath}`);
  }
  return database;
}

/** Fact checks retain admission, not idle handles; native transactions expose staged facts. */
export function prepareMindCoreStateCachedRead(pathname: string) {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  getCachedMindCoreStateDatabase(resolvedPath, { readOnly: true });
  // Terminal failures invalidate this admission before closing the native owner.
  const admission = asyncResources.capture(resolvedPath);
  return () => {
    admission.assertCurrent();
    return readCachedMindCoreStateDatabase(resolvedPath, true);
  };
}

/** Keep the admitted revision live while a synchronous reader consumes its row facts. */
function withCachedMindCoreStateDatabase<T>(
  pathname: string,
  options: { readOnly: true } | undefined,
  operation: (database: MindCoreStateDatabase) => T,
): T | undefined {
  const database = getCachedMindCoreStateDatabase(pathname, options);
  return database && cacheAdmission.read(database, operation);
}

function getMindCoreStateDatabaseIfOpenAtPath(pathname: string): MindCoreStateDatabase | undefined {
  const cached = getCachedMindCoreStateDatabase(pathname);
  observeMindCoreDatabaseMaintenanceResource(cached?.db.isOpen ? cached.db : undefined);
  return cached?.db.isOpen ? cached : undefined;
}

/** Remove a closed cached owner while fresh-open access is held. */
function closeStaleCachedMindCoreStateDatabase(database: MindCoreStateDatabase): void {
  if (cachedDatabases.get(database.path) !== database) {
    return;
  }
  asyncResources.invalidate(database.path);
  const errors = closeMindCoreStateDatabaseHandle(database);
  notifyMindCoreStateDatabaseClosed(database);
  throwSqliteLifecycleErrors(
    errors,
    `Stale MindCore state database cleanup failed for ${database.path}.`,
  );
}

/** Latch integrity refusals so later opens fail without rescanning. */
export function recordMindCoreStateDatabaseOpenFailure(pathname: string, error: Error): void {
  terminalOpenLatch.record(resolveDatabasePath({ path: pathname }), error);
}

/** Clear a terminal open failure after doctor rewrites the database file. */
export function clearMindCoreStateDatabaseOpenFailure(pathname: string): void {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  terminalOpenLatch.clear(resolvedPath);
  asyncResources.invalidate(resolvedPath);
  notifyMindCoreStateDatabaseLifecycle({
    kind: "failure-cleared",
    path: resolvedPath,
    identity: asyncResources.knownIdentity(resolvedPath),
  });
}

/** Validate the canonical terminal fact before acquiring a domain-operation lease. */
export async function getMindCoreStateDatabaseTerminalFailureAsync(
  context: MindCoreStateWorkerContext,
  signal?: AbortSignal,
): Promise<Error | undefined> {
  context.admission.assertCurrent();
  signal?.throwIfAborted();
  return terminalOpenLatch.get(context.admission.databasePath);
}

/** Reject shared-state access after a process-local terminal failure. */
function assertMindCoreStateDatabaseOpenAllowed(
  pathname: string,
  ownership?: "cached-read",
  access?: PreparedStateDatabaseReadAccess,
): void {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  const assertAllowed =
    ownership === "cached-read" ? assertStateDatabaseReadAllowed : assertStateDatabaseAccessAllowed;
  if (ownership === "cached-read" && access) {
    access.assertReadAllowed();
  } else {
    assertAllowed(pathname);
  }
  const { identity } = asyncResources.capture(resolvedPath);
  const terminalFailure = terminalOpenLatch.get(resolvedPath);
  if (terminalFailure) {
    throw terminalFailure;
  }
  for (const database of retainedDatabaseHandles.values()) {
    if (
      borrowers.get(database.db)?.retiring &&
      (database.path === resolvedPath || databaseIdentities.get(database.db)?.key === identity.key)
    ) {
      throw new Error(`MindCore state database native borrower cleanup is pending: ${pathname}`);
    }
  }
}

function recordMindCoreStateDatabaseLifecycleOpenError(pathname: string, error: unknown): void {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  notifyMindCoreStateDatabaseLifecycle({ kind: "open-error", path: resolvedPath, error });
}

function assertMindCoreStateDatabaseFreshOpenAllowedAtPath(
  pathname: string,
  env: NodeJS.ProcessEnv,
  onNativeCleanupFailure?: (error: MindCoreQuarantineReadCleanupError) => void,
  refreshQuarantineIdentity?: true,
): void {
  assertMindCoreStateDatabaseOpenAllowed(pathname);
  let quarantineFailure: Error | undefined;
  try {
    const options = { env, refreshIdentity: refreshQuarantineIdentity };
    quarantineFailure = readMindCoreDatabaseQuarantineFailure("state", pathname, options);
  } catch (error) {
    if (!(error instanceof MindCoreQuarantineReadCleanupError)) {
      throw error;
    }
    onNativeCleanupFailure?.(error);
  }
  if (quarantineFailure?.cause instanceof MindCoreQuarantineReadCleanupError) {
    onNativeCleanupFailure?.(quarantineFailure.cause);
  }
  if (quarantineFailure) {
    // Revoke owners without a process-local latch that could outlive the durable decision.
    cacheAdmission.closeTerminalFailure(pathname, quarantineFailure);
    throw quarantineFailure;
  }
}

/** SQLite owns checkpoint exclusion; retirement joins the actual native handle. */
function retireMindCoreStateDatabaseHandle(
  database: StateDatabaseHandle,
  retireAdmission = true,
  options?: MindCoreStateDatabaseCloseOptions,
): void {
  // Retained native custody permits disposal after the caller loses admission.
  assertStateDatabaseBorrowersReleased(borrowers.get(database.db), database.path);
  const borrowedOwner = borrowers.get(database.db);
  try {
    const wasCached = cachedDatabases.get(database.path)?.db === database.db;
    if (retireAdmission) {
      asyncResources.invalidate(database.path);
    }
    const errors = closeMindCoreStateDatabaseHandle(database, options);
    if (wasCached && retireAdmission) {
      try {
        notifyMindCoreStateDatabaseClosed(database);
      } catch (error) {
        errors.push(error);
      }
    }
    throwSqliteLifecycleErrors(
      errors,
      `MindCore state database cleanup failed for ${database.path}.`,
    );
  } catch (error) {
    if (borrowedOwner) {
      retainStateDatabaseClose(database);
    }
    throw error;
  }
  if (borrowedOwner) {
    borrowedOwner.cleanupComplete = true;
    borrowers.delete(database.db);
  }
}

/** Cached and disposal-only handles at one path or physical identity; all handles without one. */
function stateDatabaseHandlesAt(pathname?: string, identity?: DatabasePathIdentity) {
  return [...new Set([...retainedDatabaseHandles.values(), ...cachedDatabases.values()])].filter(
    (database) =>
      pathname === undefined ||
      database.path === pathname ||
      (identity !== undefined && databaseIdentities.get(database.db)?.key === identity.key),
  );
}

/** Close cached and disposal-only handles, preserving independent cleanup failures. */
function retireMindCoreStateDatabaseHandles(
  pathname?: string,
  options?: MindCoreStateDatabaseCloseOptions,
  identity?: DatabasePathIdentity,
): boolean {
  const databases = stateDatabaseHandlesAt(pathname, identity);
  const errors: unknown[] = [];
  for (const database of databases) {
    try {
      retireMindCoreStateDatabaseHandle(database, true, options);
    } catch (error) {
      errors.push(error);
    }
  }
  throwSqliteLifecycleErrors(errors, "MindCore state database cleanup failed.");
  return databases.length > 0;
}

export function closeMindCoreStateDatabaseByPath(
  pathname: string,
  options?: MindCoreStateDatabaseCloseOptions,
): boolean {
  return retireMindCoreStateDatabaseHandles(
    resolveDatabasePath({ path: pathname }),
    options,
    asyncResources.identity(pathname),
  );
}

/** Seal after final release unless a read still borrows a handle; the next owner validates. */
export function sealMindCoreStateDatabaseByPath(pathname: string): boolean {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  const identity = asyncResources.identity(pathname);
  if (
    stateDatabaseHandlesAt(resolvedPath, identity).some(
      (database) => borrowers.get(database.db)?.references.size,
    )
  ) {
    return false;
  }
  return retireMindCoreStateDatabaseHandles(resolvedPath, undefined, identity);
}

export function closeMindCoreStateDatabase(options?: MindCoreStateDatabaseCloseOptions): void {
  retireMindCoreStateDatabaseHandles(undefined, options);
}

/** Register a resource owner before it can admit any shared-state worker opens. */
export const registerMindCoreStateDatabaseAsyncResource = asyncResources.register;

/** Close the admitted file or its canonical path, retaining first-creation identity getters. */
export function registerMindCoreStatePathAsyncResource(
  admission: Pick<MindCoreStateDatabaseReadAdmission, "identity">,
  close: () => Promise<void>,
): () => void {
  return registerMindCoreStateDatabaseAsyncResource({
    close(identity) {
      if (
        !identity ||
        identity.key === admission.identity.key ||
        identity.canonicalPath === admission.identity.canonicalPath
      ) {
        return close();
      }
      return Promise.resolve();
    },
  });
}

/** Capture the canonical read generation before any asynchronous worker admission. */
export const captureMindCoreStateDatabaseReadAdmission = asyncResources.capture;

export const captureMindCoreStateIntegrityAdmission = asyncResources.integrity;

/** Bind worker-created storage to its captured admission without publishing a native handle. */
export function publishMindCoreStateDatabaseWorkerAdmission(
  admission: MindCoreStateDatabaseReadAdmission,
  preparedIdentity?: DatabasePathIdentity,
): void {
  if (preparedIdentity) {
    admission.assertCurrent();
  }
  asyncResources.publish(admission.databasePath, preparedIdentity);
  admission.assertCurrent();
  observeSqliteDatabaseAdmissionLocation(admission.databasePath, admission.identity);
}

/** Drain worker resources before native checkpoint/close at one exact path. */
export function closeMindCoreStateDatabaseByPathAsync(
  pathname: string,
  options?: MindCoreStateDatabaseCloseOptions,
): Promise<boolean> {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  return asyncResources.close(resolvedPath, async (identity) => {
    await stopMindCoreStateDatabaseMaintenance(resolvedPath, identity);
    return retireMindCoreStateDatabaseHandles(resolvedPath, options, identity);
  });
}

/**
 * Drain worker-held connections at one path while its native owner stays open.
 * In WAL mode every idle connection holds a shared lock, so native exclusion needs this.
 */
export function closeMindCoreStateDatabaseWorkersByPathAsync(pathname: string): Promise<boolean> {
  return asyncResources.close(resolveDatabasePath({ path: pathname }), () => false);
}

/** Orderly lifecycle close; synchronous close remains native/exit cleanup only. */
export async function closeMindCoreStateDatabaseAsync(
  options?: MindCoreStateDatabaseCloseOptions,
): Promise<void> {
  await asyncResources.close(undefined, async () => {
    await stopMindCoreStateDatabaseMaintenance();
    return retireMindCoreStateDatabaseHandles(undefined, options);
  });
}

/** The Gateway stop owner joins admitted native reads before mandatory custody retirement. */
export async function joinMindCoreStateDatabaseBorrowers(): Promise<void> {
  await Promise.all(
    stateDatabaseHandlesAt().map((database) =>
      joinStateDatabaseBorrowersReleased(borrowers.get(database.db), database.path),
    ),
  );
}

/** Join native consumers and identity descriptors before transferring store custody. */
export async function releaseMindCoreStateDatabaseCustody(): Promise<void> {
  await closeMindCoreStateDatabaseAsync();
  retireSqliteDatabaseDescriptorCustody();
}

export function isMindCoreStateDatabaseOpen(pathname?: string): boolean {
  if (pathname !== undefined) {
    return cachedDatabases.get(resolveDatabasePath({ path: pathname }))?.db.isOpen === true;
  }
  return Array.from(cachedDatabases.values()).some((database) => database.db.isOpen);
}

/**
 * Close shared state handles and clear terminal failure latches for test isolation.
 * Worker retirement continues after return; await closeMindCoreStateDatabaseAsync()
 * before raw SQLite or file access to a database that workers have used.
 */
export function closeMindCoreStateDatabaseForTest(): void {
  closeMindCoreStateDatabase();
  terminalOpenLatch.clearAll();
}

/**
 * Owners that register with this cache must serve only the published lifecycle.
 * Every runtime chunk shares that lifecycle; only a retired module generation
 * (a re-evaluated test graph whose detached work outlived its file) can differ.
 */
export function assertPublishedMindCoreStateDatabaseLifecycle(): void {
  if (readGlobalSingleton(STATE_DATABASE_LIFECYCLE_KEY) !== stateDatabaseLifecycle) {
    throw new Error(
      "MindCore state database lifecycle is retired; its owners cannot serve the published lifecycle",
    );
  }
}

/** Process-wide owner for cached shared-state handles and terminal open failures. */
export const openClawStateDatabaseCache = {
  assertMindCoreStateDatabaseFreshOpenAllowedAtPath,
  assertMindCoreStateDatabaseOpenAllowed,
  clearMindCoreStateDatabaseOpenFailure,
  closeMindCoreStateDatabase,
  closeMindCoreStateDatabaseByPath,
  sealMindCoreStateDatabaseByPath,
  closeMindCoreStateDatabaseForTest,
  closeMindCoreStateDatabaseHandle,
  closeUnpublishedMindCoreStateDatabaseHandle,
  closeStaleCachedMindCoreStateDatabase,
  evictCachedMindCoreStateDatabase,
  evictMindCoreStateDatabaseAfterCorruption,
  getCachedMindCoreStateDatabase,
  // Identity only: re-enter retained transaction custody before ordinary access admission.
  peekMindCoreStateDatabaseConnection: (pathname: string): EngineConnection | undefined =>
    cachedDatabases.get(resolveDatabasePath({ path: pathname }))?.db,
  withCachedMindCoreStateDatabase,
  getMindCoreStateDatabaseRecordedFailure: terminalOpenLatch.peek,
  getMindCoreStateDatabaseIfOpenAtPath,
  getKnownMindCoreStateDatabaseIdentity: asyncResources.knownIdentity,
  isMindCoreStateDatabaseOpen,
  /** Only the exact published, open owner carries canonical schema readiness. */
  isMindCoreStateDatabaseSchemaReady: (database: MindCoreStateDatabase): boolean =>
    cachedDatabases.get(database.path) === database && database.db.isOpen,
  publishMindCoreStateDatabase,
  recordMindCoreStateDatabaseOpenFailure,
  recordMindCoreStateDatabaseLifecycleOpenError,
  async reconcileFailedWorkerAdmission(
    admission: MindCoreStateDatabaseReadAdmission,
  ): Promise<void> {
    await asyncResources.retireChangedAdmission(admission);
    admission.assertCurrent();
  },
  touchStateDatabase,
};

/** Offline removal drains local work and refuses an active native SQLite owner. */
export async function prepareMindCoreStateDatabaseRemoval(
  pathname: string,
  assertOwnerCurrent: () => void,
) {
  const databasePath = resolveDatabasePath({ path: pathname });
  const maintenance = getMindCoreDatabaseMaintenanceScope();
  if (!maintenance?.ownsSchemaMaintenance) {
    throw new Error("State removal requires the installation's maintenance owner");
  }
  maintenance.assertAdmission();
  const releaseAdmission = asyncResources.holdExclusion(databasePath);
  try {
    await closeMindCoreStateDatabaseByPathAsync(databasePath);
    maintenance.assertOwnerCurrent();
    retainSqliteDatabaseRemovalExclusion(databasePath, maintenance);
    maintenance.assertOwnerCurrent();
  } catch (error) {
    releaseAdmission();
    throw error;
  }
  let active = true;
  return {
    assertCurrent() {
      if (!active) {
        throw new Error("State removal admission has been released");
      }
      assertOwnerCurrent();
    },
    release() {
      if (active) {
        active = false;
        releaseAdmission();
      }
    },
  };
}
