import { isPromiseLike } from "@openclaw/normalization-core/promise-like";
import { requireNativeDatabaseFile } from "../infra/database-engine/physical-facts.js";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import {
  SqliteCoordinatorError,
  throwSqliteLifecycleErrors,
} from "../infra/sqlite-lifecycle-errors.js";
import { runSqliteReadOperationSync } from "../infra/sqlite-schema-facts.js";
import { assertTransactionUsable, runSqliteReadSnapshotSync } from "../infra/sqlite-transaction.js";
import { assertExistingDatabaseIdentity } from "../infra/sqlite-worker-identity.js";
import { hasUpdateDoctorMigrationCapture } from "../infra/update-doctor-migration-context.js";
import {
  getMindCoreDatabaseMaintenanceResourceScope,
  getMindCoreDatabaseMaintenanceScope,
  isStateDatabaseReadAdmissionInvalidatedError,
} from "./mindcore-state-db-async-lifecycle.js";
import {
  captureMindCoreStateDatabaseReadAdmission,
  openClawStateDatabaseCache,
  registerMindCoreStateDatabaseAsyncResource,
  requireMindCoreStateDatabaseIdentity,
  retainMindCoreStateDatabaseForIndependentRead,
} from "./mindcore-state-db-cache.js";
import type {
  MindCoreStateDatabaseOptions,
  MindCoreStateSchemaReadAdmission,
} from "./mindcore-state-db-contract.js";
import { isStatePostgres } from "./mindcore-state-db-engine.js";
import {
  assertStateReadSchema,
  openMindCoreStateReadConnection,
  type MindCoreStateReadConnection,
} from "./mindcore-state-db-read-connection.js";
import { canReadWarmNativeSourceIndependently } from "./mindcore-state-db-readonly-reuse.js";
import { withCurrentMindCoreStateReadScope } from "./mindcore-state-db-readonly.js";
import { admitStateSchemaFacts } from "./mindcore-state-db-schema-version.js";
import { allowsMaintenanceLiveAuthorityReads } from "./mindcore-state-maintenance-context.js";
import type { MindCoreStateReadOnlyDatabase } from "./mindcore-state-read.types.js";

type CurrentWarmReadResult<T> = { available: false } | { available: true; value: T };

/** Mutating maintenance can retain an independent current reader under its exact source lifetime. */
export function createMindCoreStateCurrentWarmReader<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions,
  openStateSchemaReadAdmission?: MindCoreStateSchemaReadAdmission,
): () => CurrentWarmReadResult<T> {
  let bound:
    | {
        path: string;
        scope: ReturnType<typeof getMindCoreDatabaseMaintenanceScope>;
        read(): CurrentWarmReadResult<T>;
      }
    | undefined;
  return () => {
    return withCurrentMindCoreStateReadScope(options, (pathname) => {
      const scope = getMindCoreDatabaseMaintenanceScope();
      if (!scope?.ownsSchemaMaintenance || (bound && bound.scope !== scope)) {
        return { available: false };
      }
      // Captured SQLite migrations retain native exclusion across commits. An idle
      // independent WAL reader would block that exclusion; use fresh private reads.
      if (!isStatePostgres() && hasUpdateDoctorMigrationCapture()) {
        return { available: false };
      }
      if (isStatePostgres()) {
        requireNativeDatabaseFile("postgres", "repair");
      }
      if (bound && bound.path !== pathname) {
        throw new Error("Current shared-state reader cannot change its database before cleanup");
      }
      if (!bound) {
        const native = openClawStateDatabaseCache.getCachedMindCoreStateDatabase(pathname, {
          readOnly: true,
        });
        const liveSource = allowsMaintenanceLiveAuthorityReads(scope, pathname);
        if (!native?.db.isOpen && !liveSource) {
          return { available: false };
        }
        const sourceScope = native && getMindCoreDatabaseMaintenanceResourceScope(native.db);
        if (sourceScope && sourceScope !== scope) {
          return { available: false };
        }
        const admission = captureMindCoreStateDatabaseReadAdmission(pathname);
        const identity = native ? requireMindCoreStateDatabaseIdentity(native) : admission.identity;
        if (
          !identity.key.startsWith("file:") ||
          (native && !canReadWarmNativeSourceIndependently(native, pathname, identity.key))
        ) {
          return { available: false };
        }
        // Doctor's post-backup live source belongs to this scope even without a
        // cached writer; private pre-backup inspection still needs source retention.
        const retained = native
          ? retainMindCoreStateDatabaseForIndependentRead(pathname, "cached-read")
          : undefined;
        if (native && !retained) {
          return { available: false };
        }
        let connection: ReturnType<typeof openMindCoreStateReadConnection>;
        try {
          connection = openMindCoreStateReadConnection(pathname, pathname, identity.key);
        } catch (error) {
          try {
            retained?.release();
          } catch (cleanupError) {
            throwSqliteLifecycleErrors(
              [error, cleanupError],
              "Current shared-state reader open and cleanup failed.",
            );
          }
          throw error;
        }
        let active = true;
        let unregister = () => {};
        const assertCurrent = () => {
          if (!active) {
            throw new Error("Current shared-state reader is closed");
          }
          scope?.assertReadAdmission();
          try {
            admission.assertCurrent();
          } catch (error) {
            if (!isStateDatabaseReadAdmissionInvalidatedError(error)) {
              throw error;
            }
            // Maintenance revoked this generation; the fallback owns fresh admission.
            close();
            return false;
          }
          retained?.assertCurrent();
          assertExistingDatabaseIdentity(pathname, identity.key);
          openClawStateDatabaseCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(
            pathname,
            options.env ?? process.env,
          );
          return true;
        };
        const close = () => {
          if (!active) {
            return;
          }
          if (!connection.close()) {
            throw new Error("Current shared-state reader cleanup is incomplete");
          }
          retained?.release();
          active = false;
          if (bound === reader) {
            bound = undefined;
          }
          unregister();
        };
        const reader = {
          path: pathname,
          scope,
          read(): CurrentWarmReadResult<T> {
            if (!assertCurrent()) {
              return { available: false };
            }
            const result = runMindCoreStateCurrentReadConnection(
              connection,
              operation,
              openStateSchemaReadAdmission,
            );
            retained?.observe();
            return { available: true, value: result };
          },
        };
        const resource = {
          async close(closingIdentity?: { key: string; canonicalPath: string }) {
            if (
              !active ||
              (closingIdentity &&
                closingIdentity.key !== identity.key &&
                closingIdentity.canonicalPath !== identity.canonicalPath)
            ) {
              return;
            }
            close();
          },
        };
        unregister = registerMindCoreStateDatabaseAsyncResource(resource);
        scope?.own(resource, "shared-resources", () => resource.close());
        bound = reader;
      }
      return bound.read();
    });
  };
}

/** An independent current reader keeps composite policy rows in one bounded snapshot. */
function runMindCoreStateCurrentReadConnection<T>(
  connection: MindCoreStateReadConnection,
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  openStateSchemaReadAdmission?: MindCoreStateSchemaReadAdmission,
): T {
  const { db, path: pathname } = connection.database;
  let closeAdmission: (() => void) | undefined;
  const errors: unknown[] = [];
  let result!: T;
  try {
    if (isPostgresSqlConnection(db)) {
      requireNativeDatabaseFile("postgres", "repair");
    }
    // Explicit Doctor inspection retains its checks; ordinary runtime reads have no callback.
    closeAdmission = openStateSchemaReadAdmission?.(db);
    const context = openStateSchemaReadAdmission ? "doctor-maintenance" : "runtime";
    runSqliteReadOperationSync(db, () => {
      // The schema owner already retains validation for this physical database.
      admitStateSchemaFacts(db, pathname, context);
      assertStateReadSchema(db, pathname, undefined, context);
    });
    result = runSqliteReadSnapshotSync(db, () => {
      const value = operation(connection.database);
      if (isPromiseLike(value)) {
        throw new SqliteCoordinatorError("SQLite current-authority read must remain synchronous");
      }
      return value;
    });
  } catch (error) {
    errors.push(error);
  }
  try {
    closeAdmission?.();
  } catch (error) {
    errors.push(error);
  }
  try {
    assertTransactionUsable(db);
  } catch (error) {
    errors.push(error);
  }
  throwSqliteLifecycleErrors(errors, "Current shared-state read and schema cleanup failed.");
  return result;
}
