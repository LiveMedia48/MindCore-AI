import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { createSqliteSchemaEnsurer } from "../infra/sqlite-schema-ensure.js";
import { ensureStatePostgresFragment } from "./mindcore-state-db-engine.js";
import {
  openMindCoreStateDatabase,
  runMindCoreStateWriteTransaction,
  type MindCoreStateDatabaseOptions,
} from "./mindcore-state-db.js";
import { getMindCoreStateFeatureSchemaSql } from "./mindcore-state-feature-schema.js";
import { withPostgresSchemaAdmissionRetry } from "./mindcore-state-postgres-admission.js";

/** Prepare canonical DDL without opening a database; admission owns schema presence. */
export function createMindCoreStateSchemaEnsurer(params: {
  table: string;
  additionalTables?: readonly string[];
  indexes?: readonly string[];
  endMarker?: string;
  operationLabel: string;
}): (options?: MindCoreStateDatabaseOptions) => void {
  const schema = getMindCoreStateFeatureSchemaSql(params.table, {
    endMarker: params.endMarker ?? "\n) STRICT;\n",
    errorMessage: `Canonical state schema markers are missing for ${params.table}`,
  });
  const ensure = createSqliteSchemaEnsurer(() => schema, {
    tables: [params.table, ...(params.additionalTables ?? [])],
    indexes: params.indexes,
  });
  return (options = {}) => {
    const { db } = openMindCoreStateDatabase(options);
    const runWrite = (install: (database: EngineConnection) => void) =>
      runMindCoreStateWriteTransaction(
        ({ db: txDb }) => {
          if (isPostgresSqlConnection(txDb)) {
            ensureStatePostgresFragment(txDb, params.table);
          } else {
            install(txDb);
          }
        },
        options,
        { operationLabel: params.operationLabel },
      );
    if (isPostgresSqlConnection(db)) {
      // This transaction owns only schema installation, so rollback makes replay safe.
      withPostgresSchemaAdmissionRetry(db, () => runWrite(ensure));
    } else {
      ensure(db, runWrite);
    }
  };
}
