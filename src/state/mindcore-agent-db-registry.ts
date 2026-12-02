import { statSync } from "node:fs";
import path from "node:path";
import { executeSqliteQuerySync, getNodeSqliteKysely } from "../infra/kysely-sync.js";
import { resolveIdentityPathViaExistingAncestorSync } from "../infra/path-existence.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { stageSqliteTransactionState } from "../infra/sqlite-post-commit.js";
import {
  assertAgentDeletionPathFence,
  prepareAgentDeletionPathFence,
} from "./agent-deletion-journal.js";
import {
  MINDCORE_AGENT_SCHEMA_VERSION,
  type MindCoreAgentDatabaseRegistrationObserver,
} from "./mindcore-agent-db-contract.js";
import {
  emitMindCoreAgentDatabaseRegistryChange,
  recordMindCoreAgentDatabaseRegistryMutation,
} from "./mindcore-agent-db-registry-listing.js";
import {
  adoptMindCoreAgentDatabaseSchema,
  invalidateMindCoreAgentDatabaseValidation,
  invalidateMindCoreAgentDatabaseValidationsForAgent,
  setMindCoreAgentDatabaseValidation,
} from "./mindcore-agent-db-validation-cache.js";
import {
  isPersistentMindCoreAgentDatabasePath,
  isSameMindCoreAgentDatabasePath,
} from "./mindcore-agent-db.paths.js";
import { requireMindCoreStateDatabaseIdentity } from "./mindcore-state-db-cache.js";
import type { MindCoreStateDatabase } from "./mindcore-state-db-contract.js";
import type { DB as MindCoreStateKyselyDatabase } from "./mindcore-state-db.generated.js";
import { runMindCoreStateWriteTransaction } from "./mindcore-state-db.js";
import {
  resolveMindCoreAgentDatabaseStoredPath,
  resolveMindCoreRegisteredAgentDatabasePath,
} from "./mindcore-state-db.paths.js";

export {
  inspectMindCoreRegisteredAgentDatabases,
  listMindCoreRegisteredAgentDatabases,
  readMindCoreAgentDatabaseRegistryToken,
} from "./mindcore-agent-db-registry-listing.js";

type MindCoreAgentRegistryDatabase = Pick<MindCoreStateKyselyDatabase, "agent_databases">;

function resolveRegisteredAgentDatabaseStoredPath(
  database: MindCoreStateDatabase,
  params: { agentId: string; path: string },
): string {
  const storedPath = resolveMindCoreAgentDatabaseStoredPath(database.path, params.path);
  if (params.path !== resolveIdentityPathViaExistingAncestorSync(params.path)) {
    return storedPath;
  }
  const db = getNodeSqliteKysely<MindCoreAgentRegistryDatabase>(database.db);
  const { rows } = executeSqliteQuerySync(
    database.db,
    db.selectFrom("agent_databases").select("path").where("agent_id", "=", params.agentId),
  );
  // A canonical native open must update the existing configured locator, including external aliases.
  return rows.some((row) => row.path === storedPath)
    ? storedPath
    : (rows.find((row) =>
        isSameMindCoreAgentDatabasePath(
          resolveMindCoreRegisteredAgentDatabasePath(database.path, row.path),
          params.path,
        ),
      )?.path ?? storedPath);
}

export function registerMindCoreAgentDatabase(
  params: {
    agentId: string;
    path: string;
    env?: NodeJS.ProcessEnv;
    schemaVersion?: number;
    /** Supplied only by the opener after integrity and canonical schema admission. */
    admittedDb?: EngineConnection;
  },
  observer?: MindCoreAgentDatabaseRegistrationObserver,
): void {
  if (!isPersistentMindCoreAgentDatabasePath(params.path, params.env)) {
    if (params.admittedDb) {
      setMindCoreAgentDatabaseValidation({ ...params, db: params.admittedDb });
    }
    return;
  }
  const deletionFence = prepareAgentDeletionPathFence(
    { agentId: params.agentId, path: params.path },
    { env: params.env },
  );
  let sizeBytes: number | null = null;
  try {
    sizeBytes = statSync(params.path).size;
  } catch {
    sizeBytes = null;
  }
  const lastSeenAt = Date.now();
  observer?.starting?.();
  runMindCoreStateWriteTransaction(
    (database) => {
      assertAgentDeletionPathFence(database, deletionFence);
      const storedPath = resolveRegisteredAgentDatabaseStoredPath(database, params);
      const db = getNodeSqliteKysely<MindCoreAgentRegistryDatabase>(database.db);
      executeSqliteQuerySync(
        database.db,
        db
          .insertInto("agent_databases")
          .values({
            agent_id: params.agentId,
            path: storedPath,
            schema_version: params.schemaVersion ?? MINDCORE_AGENT_SCHEMA_VERSION,
            last_seen_at: lastSeenAt,
            size_bytes: sizeBytes,
          })
          .onConflict((conflict) =>
            conflict.columns(["agent_id", "path"]).doUpdateSet({
              schema_version: params.schemaVersion ?? MINDCORE_AGENT_SCHEMA_VERSION,
              last_seen_at: lastSeenAt,
              size_bytes: sizeBytes,
            }),
          ),
      );
      recordMindCoreAgentDatabaseRegistryMutation(database, "upsert", [params]);
      const onCommitted = observer?.committed;
      if (onCommitted) {
        const receipt = Object.freeze({
          agentId: params.agentId,
          agentPath: params.path,
          stateDatabasePath: database.path,
          stateDatabaseIdentity: requireMindCoreStateDatabaseIdentity(database).key,
        });
        // Record the native fact before fallible observers; the recorder never performs work.
        if (
          !stageSqliteTransactionState(database.db, {
            stage() {},
            rollback() {},
            commit: () => onCommitted(receipt),
          })
        ) {
          throw new Error(
            "Agent registration requires its canonical transaction publication scope",
          );
        }
      }
      emitMindCoreAgentDatabaseRegistryChange(params.agentId, database.db);
    },
    { env: params.env, initializationAgentPaths: [params.path] },
  );
  if (params.admittedDb) {
    const database = { ...params, db: params.admittedDb };
    if (!adoptMindCoreAgentDatabaseSchema(database)) {
      setMindCoreAgentDatabaseValidation(database);
    }
  } else {
    invalidateMindCoreAgentDatabaseValidation(
      params.path,
      "registration without an admitted connection",
    );
  }
}

export function unregisterMindCoreAgentDatabase(params: {
  agentId: string;
  path: string;
  env?: NodeJS.ProcessEnv;
}): void {
  runMindCoreStateWriteTransaction(
    (database) => {
      const storedPath = resolveRegisteredAgentDatabaseStoredPath(database, params);
      const matchingPaths = [...new Set([storedPath, params.path, path.resolve(params.path)])];
      const db = getNodeSqliteKysely<MindCoreAgentRegistryDatabase>(database.db);
      executeSqliteQuerySync(
        database.db,
        db
          .deleteFrom("agent_databases")
          .where("agent_id", "=", params.agentId)
          .where("path", "in", matchingPaths),
      );
      recordMindCoreAgentDatabaseRegistryMutation(database, "remove", [params]);
      emitMindCoreAgentDatabaseRegistryChange(params.agentId, database.db);
    },
    { env: params.env, initializationAgentPaths: [params.path] },
  );
  invalidateMindCoreAgentDatabaseValidation(params.path, "agent database unregistration");
}

/** Remove every durable database registration owned by a deleted agent. */
export function unregisterMindCoreAgentDatabases(params: {
  agentId: string;
  env?: NodeJS.ProcessEnv;
  database?: MindCoreStateDatabase;
}): void {
  const options = {
    env: params.env,
    ...(params.database ? { database: params.database, path: params.database.path } : {}),
  };
  const removedPaths = runMindCoreStateWriteTransaction((database) => {
    const db = getNodeSqliteKysely<MindCoreAgentRegistryDatabase>(database.db);
    const removed = executeSqliteQuerySync(
      database.db,
      db.deleteFrom("agent_databases").where("agent_id", "=", params.agentId).returning("path"),
    );
    recordMindCoreAgentDatabaseRegistryMutation(
      database,
      "remove",
      removed.rows.map((row) => ({
        agentId: params.agentId,
        path: resolveMindCoreRegisteredAgentDatabasePath(database.path, row.path),
      })),
    );
    emitMindCoreAgentDatabaseRegistryChange(params.agentId, database.db);
    return removed.rows.map((row) =>
      resolveMindCoreRegisteredAgentDatabasePath(database.path, row.path),
    );
  }, options);
  invalidateMindCoreAgentDatabaseValidationsForAgent(params.agentId, removedPaths);
}
