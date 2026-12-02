import fs from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { isMainThread } from "node:worker_threads";
import { normalizeAgentId } from "@openclaw/normalization-core/agent-id";
import { isDeletedAgentDatabasePath } from "../infra/agent-database-readers.js";
import { assertEngineStoreExecutionAllowed } from "../infra/database-engine/admission-scope.js";
import { observeConnection } from "../infra/database-engine/observation.js";
import { enableNodeSqliteKyselyStatementCache } from "../infra/kysely-sync-cache-state.js";
import { openNodeSqliteDatabase, resolveExistingSqliteFileUri } from "../infra/node-sqlite.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { sqlitePrimaryResultCode } from "../infra/sqlite-error-diagnostics.js";
import {
  admitSqliteSchema,
  getAdmittedSqliteSchemaFacts,
  runSqliteReadOperationSync,
} from "../infra/sqlite-schema-facts.js";
import { SqliteSchemaMismatchError } from "../infra/sqlite-schema-issues.js";
import { openSqliteReadOnlyDatabase } from "../infra/sqlite-snapshot-source.js";
import { runSqliteReadSnapshotSync } from "../infra/sqlite-transaction.js";
import { resolveAgentCreationClaimAgentId } from "./agent-creation-claim.js";
import { prepareAgentDeletionJournalStatus } from "./agent-deletion-journal-status.js";
import { isArtifactPreservingStateRead } from "./artifact-preserving-state-reads.js";
import { loadMindCoreAgentCanonicalValidationReceipt } from "./mindcore-agent-canonical-validation-receipt.js";
import { assertCanonicalSessionValidationSchema } from "./mindcore-agent-canonical-validation-schema.js";
import { hasPendingAgentStartupColumns } from "./mindcore-agent-db-additive-columns.js";
import type { MindCoreAgentDatabaseOptions } from "./mindcore-agent-db-contract.js";
import { agentEngineInput, openAgentEngineStore } from "./mindcore-agent-db-engine.js";
import { registerMindCoreAgentDatabaseIdentity } from "./mindcore-agent-db-identity.js";
import {
  classifyMindCoreAgentDatabaseReadError,
  recordMindCoreAgentDatabaseReadOpenFailure,
} from "./mindcore-agent-db-read-error.js";
import { registerMindCoreAgentDatabaseSyncResource } from "./mindcore-agent-db-resources.js";
import {
  assertCanonicalAgentPersistenceVersion,
  assertExistingAgentSchemaOwner,
  assertSupportedAgentSchemaVersion,
  readExistingAgentSchemaMeta,
} from "./mindcore-agent-db-schema-read.js";
import { revalidateAgentDatabaseTerminalOpen } from "./mindcore-agent-db-terminal.js";
import {
  adoptMindCoreAgentDatabaseSchema,
  hasMindCoreAgentCanonicalValidation,
} from "./mindcore-agent-db-validation-cache.js";
import {
  isIncognitoMindCoreAgentSqlitePath,
  resolveMindCoreAgentSqlitePath,
} from "./mindcore-agent-db.paths.js";
import { readMindCoreDatabaseQuarantineFailure } from "./mindcore-quarantine-store.js";
import { MINDCORE_SQLITE_BUSY_TIMEOUT_MS } from "./mindcore-state-db-contract.js";
import { resolveMindCoreStateSqlitePath } from "./mindcore-state-db.paths.js";

export type MindCoreAgentReadOnlyDatabase = {
  agentId: string;
  db: EngineConnection;
  path: string;
};

export type MindCoreAgentReadOnlyDatabaseHandle = MindCoreAgentReadOnlyDatabase & {
  close: () => void;
};

export type MindCoreAgentDatabaseReadOnlyOpenResult =
  | { found: true; database: MindCoreAgentReadOnlyDatabaseHandle }
  | { found: false; reason: "database-missing" | "schema-missing" };

export type MindCoreAgentDatabaseReadOnlyResult<T> =
  | { found: true; value: T }
  | { found: false; reason: "database-missing" | "schema-missing" };

export function readMindCoreAgentDatabase<T>(
  database: MindCoreAgentReadOnlyDatabase,
  operation: (database: MindCoreAgentReadOnlyDatabase) => T,
): { found: true; value: T } | { found: false; reason: "schema-missing" } {
  try {
    return runSqliteReadOperationSync(database.db, () => {
      // DDL revokes schema admission independently of the retained physical handle.
      // These assertions reuse admitted facts until that schema lifetime changes.
      return hasAdmittedAgentReadOnlySchema(database)
        ? ({ found: true, value: operation(database) } as const)
        : ({ found: false, reason: "schema-missing" } as const);
    });
  } catch (error) {
    throw sqlitePrimaryResultCode(error) === 1
      ? classifyMindCoreAgentDatabaseReadError(database.db, error)
      : error;
  }
}

function hasAdmittedAgentReadOnlySchema(database: MindCoreAgentReadOnlyDatabase): boolean {
  const userVersion = assertSupportedAgentSchemaVersion(database.db, database.path);
  const schemaMeta = readExistingAgentSchemaMeta(database.db);
  assertCanonicalAgentPersistenceVersion(database.db, database.path, userVersion);
  if (!schemaMeta) {
    return false;
  }
  assertExistingAgentSchemaOwner(schemaMeta, database.agentId, database.path);
  assertCanonicalSessionValidationSchema(database.db);
  return true;
}

/** Recheck admission and consume retained rows in the same fresh synchronous scope. */
export function hasMindCoreAgentReadOnlySchema(
  database: MindCoreAgentReadOnlyDatabase,
  onAdmitted?: () => void,
): boolean {
  return runSqliteReadOperationSync(database.db, () => {
    if (!hasAdmittedAgentReadOnlySchema(database)) {
      return false;
    }
    onAdmitted?.();
    return true;
  });
}

/** Admit ownership and consume its rows in the same freshly pinned snapshot. */
export function readMindCoreAgentDatabaseSnapshot<T>(
  database: MindCoreAgentReadOnlyDatabase,
  operation: (database: MindCoreAgentReadOnlyDatabase) => T,
): MindCoreAgentDatabaseReadOnlyResult<T> {
  let result!: MindCoreAgentDatabaseReadOnlyResult<T>;
  runSqliteReadSnapshotSync(database.db, () => {
    result = readMindCoreAgentDatabase(database, operation);
    // Keep the kernel value unwrapped so the transaction owner still rejects Promises.
    return result.found ? result.value : undefined;
  });
  return result;
}

/** Fresh-only callers do not need the writable runtime's process-held connection cache. */
export function withFreshMindCoreAgentDatabaseReadOnly<T>(
  operation: (database: MindCoreAgentReadOnlyDatabase) => T,
  options: MindCoreAgentDatabaseOptions,
  behavior: { allowExtension?: boolean; snapshot?: boolean } = {},
): MindCoreAgentDatabaseReadOnlyResult<T> {
  const opened = openMindCoreAgentDatabaseReadOnly(options, behavior);
  if (!opened.found) {
    return opened;
  }
  try {
    return behavior.snapshot
      ? readMindCoreAgentDatabaseSnapshot(opened.database, operation)
      : readMindCoreAgentDatabase(opened.database, operation);
  } finally {
    opened.database.close();
  }
}

/** Open one existing agent database without creating, registering, migrating, or adopting it. */
export function openMindCoreAgentDatabaseReadOnly(
  options: MindCoreAgentDatabaseOptions,
  behavior: { allowExtension?: boolean; lifecycle?: "agent" } = {},
): MindCoreAgentDatabaseReadOnlyOpenResult {
  const engineInput = agentEngineInput();
  if (engineInput) {
    assertEngineStoreExecutionAllowed();
  }
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveMindCoreAgentSqlitePath({ ...options, agentId });
  if (isIncognitoMindCoreAgentSqlitePath(pathname, { agentId, env: options.env })) {
    return { found: false, reason: "database-missing" };
  }
  if (isDeletedAgentDatabasePath(pathname)) {
    const statePath = resolveMindCoreStateSqlitePath(options.env ?? process.env);
    const creationAgentId = resolveAgentCreationClaimAgentId(agentId, statePath);
    if (
      !creationAgentId ||
      !isDeletedAgentDatabasePath(pathname, creationAgentId) ||
      prepareAgentDeletionJournalStatus(statePath, agentId)() !== "complete"
    ) {
      return { found: false, reason: "database-missing" };
    }
  }
  if (!fs.existsSync(pathname)) {
    return { found: false, reason: "database-missing" };
  }
  // Verified-corrupt generations stay quarantined for reads as well as writes:
  // the process terminal latch and the persisted generation-aware quarantine
  // row must both clear before any fresh read-only physical open proceeds.
  revalidateAgentDatabaseTerminalOpen(pathname);
  const persistedQuarantine = readMindCoreDatabaseQuarantineFailure("agent", pathname, {
    env: options.env,
  });
  if (persistedQuarantine) {
    recordMindCoreAgentDatabaseReadOpenFailure(persistedQuarantine);
    throw persistedQuarantine;
  }
  // Lock policy belongs to the open: node:sqlite has no busy handler until one
  // is set, so a later PRAGMA leaves every earlier statement unprotected.
  let db: DatabaseSync;
  try {
    db = engineInput
      ? openNodeSqliteDatabase(resolveExistingSqliteFileUri(pathname), {
          timeout: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
        })
      : openSqliteReadOnlyDatabase(pathname, {
          timeout: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
          ...(behavior.allowExtension ? { allowExtension: true } : {}),
        });
  } catch (error) {
    recordMindCoreAgentDatabaseReadOpenFailure(error);
    throw error;
  }
  let closed = false;
  let selected: EngineConnection = db;
  let unregister: (() => void) | undefined;
  const close = () => {
    if (closed) {
      return;
    }
    if (selected !== db && selected.isOpen) {
      selected.close();
    }
    if (db.isOpen) {
      db.close();
    }
    closed = true;
    unregister?.();
    unregister = undefined;
  };
  try {
    let database: MindCoreAgentReadOnlyDatabaseHandle;
    if (engineInput) {
      selected = openAgentEngineStore(
        db,
        agentId,
        pathname,
        true,
        (connection, error) => {
          selected = connection;
          throw error;
        },
        true,
      );
      registerMindCoreAgentDatabaseIdentity(selected);
      database = { agentId, db: selected, path: pathname, close };
    } else {
      observeConnection(db);
      enableNodeSqliteKyselyStatementCache(db);
      registerMindCoreAgentDatabaseIdentity(db);
      const privatePath = isArtifactPreservingStateRead("agent", pathname)
        ? db.location()
        : undefined;
      database = { agentId, db, path: privatePath ?? pathname, close };
      // The physical owner already checked ownership and canonical definitions.
      const hasSchema =
        adoptMindCoreAgentDatabaseSchema(database) ||
        runSqliteReadOperationSync(db, () => {
          admitSqliteSchema(db);
          if (!hasAdmittedAgentReadOnlySchema(database)) {
            return false;
          }
          const schema = getAdmittedSqliteSchemaFacts(database.db);
          if (schema && hasPendingAgentStartupColumns(schema.tableSql)) {
            throw new SqliteSchemaMismatchError(
              `MindCore agent database ${database.path} requires writable startup admission before session reads; restart the Gateway or run mindcore doctor --fix.`,
            );
          }
          return true;
        });
      if (!hasSchema) {
        close();
        return { found: false, reason: "schema-missing" };
      }
      // Worker admission loads file-bound proof before a read transaction prevents it.
      if (!isMainThread) {
        loadMindCoreAgentCanonicalValidationReceipt(database);
        hasMindCoreAgentCanonicalValidation(database);
      }
    }
    if (behavior.lifecycle === "agent") {
      unregister = registerMindCoreAgentDatabaseSyncResource({
        agentId,
        path: pathname,
        revoke: close,
        close,
      });
    }
    return { found: true, database };
  } catch (error) {
    close();
    recordMindCoreAgentDatabaseReadOpenFailure(error);
    throw error;
  }
}
