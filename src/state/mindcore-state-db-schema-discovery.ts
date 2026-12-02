import { existsSync } from "node:fs";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import { openSqliteReadOnlyDatabase } from "../infra/sqlite-snapshot-source.js";
import { hasUpdateDoctorMigrationCapture } from "../infra/update-doctor-migration-context.js";
import type {
  MindCoreStateDatabaseOptions,
  MindCoreStateDatabaseSchemaMigration,
} from "./mindcore-state-db-contract.js";
import { isStatePostgres } from "./mindcore-state-db-engine.js";
import {
  withExistingMindCoreStateDatabaseArtifactPreservingReadOnly,
  withExistingMindCoreStateDatabaseArtifactPreservingReadOnlyAsync,
} from "./mindcore-state-db-readonly.js";
import { detectMindCoreStateDatabaseSchemaMigrationsFromDatabase } from "./mindcore-state-db-schema-repair.js";
import { resolveDatabasePath } from "./mindcore-state-db.paths.js";

/** Doctor prepares its private source before entering synchronous schema inspection. */
export async function detectMindCoreStateDatabaseSchemaMigrationsAsync(
  options: MindCoreStateDatabaseOptions = {},
): Promise<MindCoreStateDatabaseSchemaMigration[]> {
  const pathname = resolveDatabasePath(options);
  return (
    (await withExistingMindCoreStateDatabaseArtifactPreservingReadOnlyAsync(
      ({ db }) =>
        isPostgresSqlConnection(db)
          ? []
          : detectMindCoreStateDatabaseSchemaMigrationsFromDatabase(db, pathname),
      { ...options, path: pathname },
    )) ?? []
  );
}

export function detectMindCoreStateDatabaseSchemaMigrations(
  options: MindCoreStateDatabaseOptions = {},
  behavior: { artifactPreservingReadOnly?: boolean } = {},
): MindCoreStateDatabaseSchemaMigration[] {
  const pathname = resolveDatabasePath(options);
  if (!existsSync(pathname)) {
    return [];
  }
  if (
    isStatePostgres() ||
    behavior.artifactPreservingReadOnly ||
    hasUpdateDoctorMigrationCapture()
  ) {
    return (
      withExistingMindCoreStateDatabaseArtifactPreservingReadOnly(
        ({ db }) => {
          if (isPostgresSqlConnection(db)) {
            // PostgreSQL's engine owner admits its migrations; these inspect legacy SQLite layouts.
            return [];
          }
          return detectMindCoreStateDatabaseSchemaMigrationsFromDatabase(db, pathname);
        },
        { ...options, path: pathname },
      ) ?? []
    );
  }
  const db = openSqliteReadOnlyDatabase(pathname, { readOnly: true });
  try {
    return detectMindCoreStateDatabaseSchemaMigrationsFromDatabase(db, pathname);
  } finally {
    db.close();
  }
}
