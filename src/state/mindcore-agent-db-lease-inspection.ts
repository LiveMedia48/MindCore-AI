import fs from "node:fs";
import path from "node:path";
import { withEngineStoreAdmission } from "../infra/database-engine/admission-scope.js";
import { hasErrnoCode } from "../infra/errno.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import { runWithSqliteBusyTimeout } from "../infra/sqlite-busy-timeout.js";
import { resolveSqliteInspectionSignal } from "../infra/sqlite-readonly-worker-context.js";
import { prepareSqliteReadOnlyLocation } from "../infra/sqlite-snapshot-source.js";
import { isLiveStateRead } from "./artifact-preserving-state-reads.js";
import { createAgentDatabaseLeaseStaleReasonReader } from "./mindcore-agent-db-lease-provenance.js";
import { readAgentDatabaseLeases } from "./mindcore-agent-db-lease-rows.js";
import { MindCoreAgentDatabaseLeaseActiveError } from "./mindcore-agent-db-lease.js";
import { openClawStateDatabaseCache } from "./mindcore-state-db-cache.js";
import type {
  MindCoreStateDatabaseOptions,
  MindCoreStateSchemaReadAdmission,
} from "./mindcore-state-db-contract.js";
import { isStatePostgres } from "./mindcore-state-db-engine.js";
import { withMindCoreStateReadOnlyLocation } from "./mindcore-state-db-read-connection.js";
import { tableExists } from "./mindcore-state-db-schema-helpers.js";
import { resolveMindCoreStateSqlitePath } from "./mindcore-state-db.paths.js";

/** Read-only diagnostic observation; an empty result never grants maintenance authority. */
export async function readActiveMindCoreAgentDatabaseLeasesReadOnly(
  options: MindCoreStateDatabaseOptions = {},
  admitSchema?: MindCoreStateSchemaReadAdmission,
  signal = resolveSqliteInspectionSignal(),
): Promise<ReturnType<typeof readAgentDatabaseLeases>> {
  signal?.throwIfAborted();
  const pathname = path.resolve(options.path ?? resolveMindCoreStateSqlitePath(options.env));
  try {
    await fs.promises.stat(pathname);
  } catch (error) {
    if (hasErrnoCode(error, "ENOENT")) {
      return [];
    }
    throw error;
  }
  // Doctor must inspect a restored database before clearing its quarantine receipt.
  const cached = openClawStateDatabaseCache.isMindCoreStateDatabaseOpen(pathname)
    ? openClawStateDatabaseCache.getMindCoreStateDatabaseIfOpenAtPath(pathname)
    : undefined;
  if (!cached) {
    const prepared =
      isStatePostgres() || isLiveStateRead()
        ? undefined
        : await prepareSqliteReadOnlyLocation(pathname, {
            signal,
            preserveSourceArtifacts: true,
            requireCleanup: true,
            reuse: true,
          });
    try {
      signal?.throwIfAborted();
      return withEngineStoreAdmission(() =>
        withMindCoreStateReadOnlyLocation(
          ({ db }) => readActiveMindCoreAgentDatabaseLeasesInDatabase(db),
          pathname,
          prepared?.location ?? pathname,
          admitSchema,
          undefined,
          prepared?.cleanupRoot,
        ),
      );
    } finally {
      await prepared?.cleanupAsync();
    }
  }
  signal?.throwIfAborted();
  return withEngineStoreAdmission(() => {
    const closeAdmission = isPostgresSqlConnection(cached.db)
      ? undefined
      : admitSchema?.(cached.db);
    try {
      return readActiveMindCoreAgentDatabaseLeasesInDatabase(cached.db);
    } finally {
      closeAdmission?.();
    }
  });
}

/** A held shared-state transaction can inspect its own leases without another reader. */
export function readActiveMindCoreAgentDatabaseLeasesInDatabase(database: EngineConnection) {
  const read = () => {
    if (!tableExists(database, "agent_database_leases")) {
      return [];
    }
    const staleReasonFor = createAgentDatabaseLeaseStaleReasonReader();
    return readAgentDatabaseLeases(database).filter((row) => !staleReasonFor(row));
  };
  return isPostgresSqlConnection(database) ? read() : runWithSqliteBusyTimeout(database, 250, read);
}

/** Doctor holds both lifecycle coordinators before checking writers, without schema repair. */
export async function assertNoMindCoreAgentDatabaseLeasesReadOnly(
  options: MindCoreStateDatabaseOptions = {},
  admitSchema?: MindCoreStateSchemaReadAdmission,
  signal?: AbortSignal,
): Promise<void> {
  const owners = await readActiveMindCoreAgentDatabaseLeasesReadOnly(options, admitSchema, signal);
  const [owner] = owners;
  if (owner) {
    throw new MindCoreAgentDatabaseLeaseActiveError(
      `Agent ${owner.agent_id} database is still open in process ${owner.owner_pid}; stop the Gateway and other MindCore processes, or reboot, then rerun mindcore doctor --fix.`,
      [...new Set(owners.map((row) => row.owner_pid))],
    );
  }
}
