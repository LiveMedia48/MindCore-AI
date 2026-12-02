import {
  MEDIA_ROWS_MIGRATION_META_KEY,
  MINDCORE_AGENT_SCHEMA_VERSION,
} from "../state/mindcore-agent-db-contract.js";
import { retainMindCoreAgentDatabaseReadOnly } from "../state/mindcore-agent-db-readonly.js";
import type { DB as MindCoreAgentKyselyDatabase } from "../state/mindcore-agent-db.generated.js";
import type { MindCoreStateLeaseContext } from "../state/mindcore-state-lease.js";
import { requireNativeDatabaseFile } from "./database-engine/physical-facts.js";
import { executeSqliteQueryTakeFirstSync, getNodeSqliteKysely } from "./kysely-sync.js";
import type { EngineConnection } from "./sql-connection.js";
import { resolveSqliteInspectionSignal } from "./sqlite-readonly-worker-context.js";
import { mediaRowsNeedMigration } from "./state-migrations.media-persistence-database.js";
import { transformMediaArchiveContent } from "./state-migrations.media-persistence-transform.js";
import { transcriptDirectiveArchivesNeedMigration } from "./state-migrations.transcript-directives-archives.js";

export function hasMediaRowsMigrationReceipt(database: EngineConnection): boolean {
  const db = getNodeSqliteKysely<Pick<MindCoreAgentKyselyDatabase, "schema_meta">>(database);
  return Boolean(
    executeSqliteQueryTakeFirstSync(
      database,
      db
        .selectFrom("schema_meta")
        .select("schema_version")
        .where("meta_key", "=", MEDIA_ROWS_MIGRATION_META_KEY),
    ),
  );
}

export async function inspectPostgresMediaPersistence(params: {
  agentId: string;
  env: NodeJS.ProcessEnv;
  pathname: string;
  migratedFromVersion?: number;
  maintenance: Pick<MindCoreStateLeaseContext, "signal">;
}) {
  const retained = retainMindCoreAgentDatabaseReadOnly({
    agentId: params.agentId,
    path: params.pathname,
    env: params.env,
  });
  if (!retained.found) {
    throw new Error(`Agent database is unavailable for media inspection: ${params.pathname}`);
  }
  try {
    const database = retained.database.db;
    const initialVersion = params.migratedFromVersion ?? MINDCORE_AGENT_SCHEMA_VERSION;
    const deferred = initialVersion < MINDCORE_AGENT_SCHEMA_VERSION;
    if (
      !deferred &&
      ((!hasMediaRowsMigrationReceipt(database) &&
        (await mediaRowsNeedMigration(database, params.pathname, {
          signal: resolveSqliteInspectionSignal(params.maintenance.signal),
        }))) ||
        (await transcriptDirectiveArchivesNeedMigration(
          database,
          { generation: "", sessionId: "" },
          transformMediaArchiveContent,
        )))
    ) {
      // Healthy PostgreSQL history needs no native schema or backup work.
      requireNativeDatabaseFile("postgres", "repair");
    }
    return {
      deferred,
      rewrittenSessions: 0,
      rewrittenTrajectoryRows: 0,
      rewrittenArchives: 0,
      warnings: [],
      initialVersion,
      finalVersion: MINDCORE_AGENT_SCHEMA_VERSION,
    };
  } finally {
    retained.claim.release();
  }
}
