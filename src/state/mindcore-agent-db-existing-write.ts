import type { EngineConnection } from "../infra/sql-connection.js";
import { extractSqliteTableSchema } from "../infra/sqlite-schema-sql.js";
import type { MindCoreStateDatabaseOptions } from "./mindcore-state-db-contract.js";
import { runExistingMindCoreStateWriteTransaction } from "./mindcore-state-db-existing-write.js";
import type { MindCoreStateLeaseContext } from "./mindcore-state-lease-context.js";
import { getMindCoreDatabaseMaintenanceScope } from "./mindcore-state-maintenance-context.js";
import { MINDCORE_STATE_SCHEMA_SQL } from "./mindcore-state-schema.js";

const existingAgentLeaseSchema = ["schema_meta", "state_leases", "agent_database_leases"]
  .map((table) =>
    extractSqliteTableSchema(MINDCORE_STATE_SCHEMA_SQL, table, {
      endMarker: ") STRICT;",
      errorMessage: "Existing agent lease schema is unavailable.",
    }),
  )
  .join("\n");

export function withExistingAgentLeaseWrite<T>(
  maintenance: MindCoreStateLeaseContext,
  options: MindCoreStateDatabaseOptions,
  operation: (db: EngineConnection) => T,
): T {
  return runExistingMindCoreStateWriteTransaction(
    ({ db }) => {
      maintenance.assertOwnedInTransaction(db);
      const result = operation(db);
      maintenance.assertOwnedInTransaction(db);
      return result;
    },
    options,
    {
      operationLabel: "agent.database.maintenance.admission",
      schemaSql: existingAgentLeaseSchema,
      integrityCheck: getMindCoreDatabaseMaintenanceScope()?.sqliteIntegrityCheck,
      // Maintenance must drain published lease schemas before first-use provenance is added.
      schemaCompatibility: { allowedMissingColumns: ["agent_database_leases.provenance"] },
    },
  );
}
