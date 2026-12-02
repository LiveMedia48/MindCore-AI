import type { DatabaseSync } from "node:sqlite";
import type { SqliteIntegrityOperation } from "../infra/sqlite-integrity.js";
import { readSqliteUserVersion } from "../infra/sqlite-user-version.js";
import { configureSqlitePreSchemaPragmas } from "../infra/sqlite-wal.js";
import { normalizeAgentId } from "../routing/session-key.js";
import {
  AGENT_MEDIA_SCHEMA_VERSION,
  type MindCoreAgentDatabaseOptions,
} from "./mindcore-agent-db-contract.js";
import * as maintenanceAuthority from "./mindcore-agent-db-lease.js";
import { agentDatabaseIntegrityBeforeMutationSteps } from "./mindcore-agent-db-schema-admission.js";
import {
  assertExistingAgentSchemaOwner,
  readExistingAgentSchemaMeta,
} from "./mindcore-agent-db-schema-helpers.js";
import { ensureMindCoreAgentSchema } from "./mindcore-agent-db-schema.js";
import { assertSupportedAgentMigrationSchemas } from "./mindcore-agent-db-session-migrations.js";
import { resolveMindCoreAgentSqlitePath } from "./mindcore-agent-db.paths.js";
import { MINDCORE_SQLITE_BUSY_TIMEOUT_MS } from "./mindcore-state-db-contract.js";

/** Upgrade older owned databases to the structural schema required by the media cutover. */
export function* migrateMindCoreAgentDatabaseToMediaPrerequisiteSchemaSteps(
  db: DatabaseSync,
  options: MindCoreAgentDatabaseOptions & { integrityCheck?: "quick" | "full" },
): SqliteIntegrityOperation<void> {
  const targetVersion = AGENT_MEDIA_SCHEMA_VERSION - 1;
  const userVersion = readSqliteUserVersion(db);
  if (userVersion > targetVersion) {
    return;
  }
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveMindCoreAgentSqlitePath({ ...options, agentId });
  assertExistingAgentSchemaOwner(readExistingAgentSchemaMeta(db), agentId, pathname);
  assertSupportedAgentMigrationSchemas(db, pathname, userVersion);
  if (db.location()) {
    maintenanceAuthority.invalidateMindCoreAgentDatabaseIntegrityBeforeMutation(pathname);
  }
  yield* agentDatabaseIntegrityBeforeMutationSteps(db, agentId, pathname, {
    integrityCheck: options.integrityCheck,
  });
  configureSqlitePreSchemaPragmas(db, {
    busyTimeoutMs: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
  });
  ensureMindCoreAgentSchema(
    db,
    agentId,
    pathname,
    targetVersion,
    undefined,
    undefined,
    false,
    options.integrityCheck,
  );
}
