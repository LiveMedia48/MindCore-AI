import { isPromiseLike } from "@openclaw/normalization-core/promise-like";
import { SqliteCoordinatorError } from "../infra/sqlite-lifecycle-errors.js";
import { runSqliteReadOperationSync } from "../infra/sqlite-schema-facts.js";
import { assertExistingDatabaseIdentity } from "../infra/sqlite-worker-identity.js";
import {
  getMindCoreDatabaseMaintenanceScope,
  observeMindCoreDatabaseMaintenanceResource,
  type MindCoreDatabaseMaintenanceScope,
} from "./mindcore-state-db-async-lifecycle.js";
import {
  captureMindCoreStateDatabaseReadAdmission,
  openClawStateDatabaseCache,
  registerMindCoreStatePathAsyncResource,
  requireMindCoreStateDatabaseIdentity,
} from "./mindcore-state-db-cache.js";
import type { MindCoreStateDatabase } from "./mindcore-state-db-contract.js";
import {
  assertStateReadSchema,
  openMindCoreStateReadOnlyLocation,
} from "./mindcore-state-db-read-connection.js";
import { isManagedStateTransaction } from "./mindcore-state-db-transaction.js";
import { allowsMaintenanceLiveAuthorityReads } from "./mindcore-state-maintenance-context.js";
import type { MindCoreStateReadOnlyDatabase } from "./mindcore-state-read.types.js";

export type ReusedMindCoreStateReadOnlyDatabase<T> = { reused: false } | { reused: true; value: T };

const maintenanceReaders = new WeakMap<
  MindCoreDatabaseMaintenanceScope,
  Map<string, { read: <T>(operation: (db: MindCoreStateReadOnlyDatabase) => T) => T }>
>();

/** Mutable maintenance owns this live reader until drainage; each guard queries current rows. */
export function withMaintenanceMindCoreStateDatabaseReadOnly<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  pathname: string,
): ReusedMindCoreStateReadOnlyDatabase<T> {
  const scope = getMindCoreDatabaseMaintenanceScope();
  if (!scope || !allowsMaintenanceLiveAuthorityReads(scope, pathname)) {
    return { reused: false };
  }
  scope.assertReadAdmission();
  let readers = maintenanceReaders.get(scope);
  if (!readers) {
    readers = new Map();
    maintenanceReaders.set(scope, readers);
  }
  let reader = readers.get(pathname);
  if (!reader) {
    const admission = captureMindCoreStateDatabaseReadAdmission(pathname);
    assertExistingDatabaseIdentity(pathname, admission.identity.key, admission.identity.birthtime);
    const connection = openMindCoreStateReadOnlyLocation(pathname, pathname);
    let closed = false;
    const close = () => {
      if (closed) {
        return;
      }
      if (!connection.close()) {
        throw new Error("Maintenance authority reader cleanup is incomplete");
      }
      closed = true;
      readers.delete(pathname);
      unregister();
    };
    const unregister = registerMindCoreStatePathAsyncResource(admission, async () => {
      close();
    });
    scope.own(connection, "shared-handles", close);
    reader = {
      read(readOperation) {
        admission.assertCurrent();
        assertExistingDatabaseIdentity(
          pathname,
          admission.identity.key,
          admission.identity.birthtime,
        );
        const value = runSqliteReadOperationSync(connection.database.db, () => {
          assertStateReadSchema(connection.database.db, pathname);
          return readOperation(connection.database);
        });
        if (isPromiseLike(value)) {
          throw new SqliteCoordinatorError(
            "SQLite maintenance authority read must remain synchronous",
          );
        }
        return value;
      },
    };
    readers.set(pathname, reader);
  }
  return { reused: true, value: reader.read(operation) };
}

/** Current-authority guards can borrow their writer; discovery sees committed rows. */
export function withCachedMindCoreStateDatabaseReadOnly<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  pathname: string,
  currentAuthority: boolean,
): ReusedMindCoreStateReadOnlyDatabase<T> {
  return (
    openClawStateDatabaseCache.withCachedMindCoreStateDatabase(
      pathname,
      { readOnly: true },
      (opened): ReusedMindCoreStateReadOnlyDatabase<T> => {
        if (!opened.db.isOpen) {
          return { reused: false };
        }
        const ownedTransaction = currentAuthority && isManagedStateTransaction(opened.db);
        if (opened.db.isTransaction && !ownedTransaction) {
          return { reused: false };
        }
        try {
          // Cache admission and the consuming read share this operation's fresh revision.
          assertStateReadSchema(opened.db, pathname);
          observeMindCoreDatabaseMaintenanceResource(opened.db);
          const value = operation(opened);
          if (ownedTransaction && isPromiseLike(value)) {
            throw new SqliteCoordinatorError(
              "SQLite current-authority read must remain synchronous",
            );
          }
          return { reused: true, value };
        } catch (error) {
          openClawStateDatabaseCache.evictMindCoreStateDatabaseAfterCorruption(opened, error);
          throw error;
        }
      },
    ) ?? { reused: false }
  );
}

/** A native read borrow can avoid copying only while its original physical path still matches. */
export function canReadWarmNativeSourceIndependently(
  database: MindCoreStateDatabase,
  pathname: string,
  admittedIdentity: string,
): boolean {
  const identity = requireMindCoreStateDatabaseIdentity(database);
  if (identity.key !== admittedIdentity) {
    return false;
  }
  try {
    assertExistingDatabaseIdentity(pathname, identity.key);
    return true;
  } catch {
    // An unavailable or replaced path keeps the original native snapshot source.
    return false;
  }
}
