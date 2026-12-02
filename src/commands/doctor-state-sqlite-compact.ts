import fs from "node:fs";
import { resolveSqliteDatabaseFilePaths } from "../infra/sqlite-files.js";
import { clearMindCoreDatabaseQuarantine } from "../state/mindcore-quarantine-store.js";
import {
  assertMindCoreStateDatabaseForMaintenance,
  clearMindCoreStateDatabaseOpenFailure,
  ensureMindCoreStatePermissions,
  isMindCoreStateDatabaseOpen,
} from "../state/mindcore-state-db.js";
import { resolveMindCoreStateSqlitePath } from "../state/mindcore-state-db.paths.js";
import { assertMindCoreStateWriteAllowed } from "../state/mindcore-state-ownership.js";
import { compactDoctorSqliteFile } from "./doctor-sqlite-compact.js";
import { withDoctorSqliteMaintenanceLock } from "./doctor-sqlite-maintenance-lock.js";

/** Compact only the canonical shared state database resolved for this invocation. */
export async function runDoctorStateSqliteCompact(options: { env?: NodeJS.ProcessEnv } = {}) {
  const env = options.env ?? process.env;
  const sqlitePath = resolveMindCoreStateSqlitePath(env);
  const stat = fs.lstatSync(sqlitePath, { throwIfNoEntry: false });
  if (!stat) {
    return {
      mode: "compact" as const,
      path: sqlitePath,
      reason: "missing" as const,
      skipped: true as const,
    };
  }
  if (!stat.isFile()) {
    throw new Error(`MindCore state database is not a regular file: ${sqlitePath}`);
  }
  return await withDoctorSqliteMaintenanceLock({
    env,
    operation: "state SQLite compaction",
    protectedPaths: resolveSqliteDatabaseFilePaths(sqlitePath),
    run: (authority) => {
      authority.assertCurrent();
      if (isMindCoreStateDatabaseOpen()) {
        throw new Error(
          "The shared MindCore state database is already open in this process. Stop MindCore and retry.",
        );
      }

      const compact = compactDoctorSqliteFile({
        afterSuccess: () => {
          if (!clearMindCoreDatabaseQuarantine(sqlitePath, { env })) {
            throw new Error(
              `MindCore state database ${sqlitePath} was compacted, but its persisted quarantine record could not be cleared. Rerun mindcore doctor --fix so the database is not refused again.`,
            );
          }
          clearMindCoreStateDatabaseOpenFailure(sqlitePath);
          ensureMindCoreStatePermissions(sqlitePath, env);
        },
        sqlitePath,
        validateBeforeMutation: (database) => {
          authority.assertCurrent();
          assertMindCoreStateWriteAllowed({ database, databasePath: sqlitePath, env });
          assertMindCoreStateDatabaseForMaintenance(database, { pathname: sqlitePath });
        },
      });
      return {
        ...compact,
        mode: "compact" as const,
        path: sqlitePath,
        skipped: false as const,
      };
    },
  });
}
