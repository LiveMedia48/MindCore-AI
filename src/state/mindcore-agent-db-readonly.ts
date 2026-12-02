import { registerNodeSqliteDisposeCallback } from "../infra/kysely-sync-cache-state.js";
import { sqlPublicationAnchor, type EngineConnection } from "../infra/sql-connection.js";
import { runSqliteReadOperationSync } from "../infra/sqlite-schema-facts.js";
import { normalizeAgentId } from "../routing/session-key.js";
import { resolveGlobalSingleton } from "../shared/global-singleton.js";
import { isArtifactPreservingStateRead } from "./artifact-preserving-state-reads.js";
import {
  getMindCoreAgentDatabaseIfOpen,
  retainAgentDatabase,
} from "./mindcore-agent-db-borrower.js";
import type {
  MindCoreAgentDatabase,
  MindCoreAgentDatabaseOptions,
} from "./mindcore-agent-db-contract.js";
import {
  createMindCoreAgentDatabaseClaim,
  type MindCoreAgentDatabaseClaim,
} from "./mindcore-agent-db-identity.js";
import {
  openMindCoreAgentDatabaseReadOnly,
  readMindCoreAgentDatabase,
  readMindCoreAgentDatabaseSnapshot,
  withFreshMindCoreAgentDatabaseReadOnly,
  type MindCoreAgentDatabaseReadOnlyResult,
  type MindCoreAgentReadOnlyDatabase,
} from "./mindcore-agent-db-readonly-open.js";
import {
  retainCachedMindCoreAgentDatabaseReadOnly,
  withScopedMindCoreAgentDatabaseReadOnly,
  type MindCoreAgentDatabaseReadOnlyBehavior,
  MindCoreAgentDatabaseReadOnlyScope,
} from "./mindcore-agent-db-readonly-scope.js";
import {
  isIncognitoMindCoreAgentSqlitePath,
  resolveMindCoreAgentSqlitePath,
} from "./mindcore-agent-db.paths.js";

const companions = resolveGlobalSingleton(
  Symbol.for("mindcore.agentDatabaseReadOnlyCompanions"),
  () => new WeakMap<EngineConnection, MindCoreAgentDatabaseReadOnlyScope>(),
);

export {
  openMindCoreAgentDatabaseReadOnly,
  type MindCoreAgentReadOnlyDatabase,
} from "./mindcore-agent-db-readonly-open.js";

/**
 * Look up a process-held handle without adopting writer-side failures.
 *
 * Read-only reads are meant to survive a latched open failure or an ownership
 * mismatch that only the writable lifecycle cares about; those callers fall
 * back to a fresh connection, which reports the precise reason.
 */
function findOpenAgentDatabase(
  options: MindCoreAgentDatabaseOptions,
): MindCoreAgentDatabase | undefined {
  try {
    return getMindCoreAgentDatabaseIfOpen(options);
  } catch {
    return undefined;
  }
}

/** Retain an existing store across awaits without materializing a writable database. */
export function retainMindCoreAgentDatabaseReadOnly(
  options: MindCoreAgentDatabaseOptions,
):
  | { found: true; database: MindCoreAgentReadOnlyDatabase; claim: MindCoreAgentDatabaseClaim }
  | { found: false; reason: "database-missing" | "schema-missing" } {
  if (isArtifactPreservingStateRead("agent", resolveMindCoreAgentSqlitePath(options))) {
    const inspected = openMindCoreAgentDatabaseReadOnly(options);
    return inspected.found
      ? {
          found: true,
          database: inspected.database,
          claim: createMindCoreAgentDatabaseClaim(inspected.database, inspected.database.close),
        }
      : inspected;
  }
  const opened = findOpenAgentDatabase(options);
  if (opened && !opened.db.isTransaction) {
    return {
      found: true,
      database: opened,
      claim: createMindCoreAgentDatabaseClaim(opened, retainAgentDatabase(opened.db)),
    };
  }
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveMindCoreAgentSqlitePath({ ...options, agentId });
  return retainCachedMindCoreAgentDatabaseReadOnly({ ...options, agentId, path: pathname });
}

/** Read agent state without creating, registering, migrating, or joining its writable lifecycle. */
export function withMindCoreAgentDatabaseReadOnly<T>(
  operation: (database: MindCoreAgentReadOnlyDatabase) => T,
  options: MindCoreAgentDatabaseOptions,
  behavior: MindCoreAgentDatabaseReadOnlyBehavior = {},
): MindCoreAgentDatabaseReadOnlyResult<T> {
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveMindCoreAgentSqlitePath({ ...options, agentId });
  if (isArtifactPreservingStateRead("agent", pathname)) {
    return withFreshMindCoreAgentDatabaseReadOnly(operation, options, behavior);
  }
  if (isIncognitoMindCoreAgentSqlitePath(pathname, { agentId, env: options.env })) {
    return { found: false, reason: "database-missing" };
  }
  // Borrow only outside a transaction so readers see committed rows.
  // The writer owns reused handles; this call closes only fresh connections.
  const processOpened = behavior.allowExtension
    ? undefined
    : findOpenAgentDatabase({ ...options, agentId });
  if (processOpened?.db.isTransaction) {
    /** Keep committed reads separate from the writer using the ordinary reader lifecycle. */
    const companionOptions = { ...options, agentId };
    let scope = companions.get(processOpened.db);
    if (!scope) {
      scope = new MindCoreAgentDatabaseReadOnlyScope(true);
      const owned = scope;
      registerNodeSqliteDisposeCallback(sqlPublicationAnchor(processOpened.db), () =>
        owned.close(),
      );
      companions.set(processOpened.db, scope);
    }
    const owned = scope;
    return owned.run({ agentId: processOpened.agentId, path: processOpened.path }, () =>
      owned.read(operation, companionOptions, behavior),
    );
  }
  if (!processOpened) {
    return withScopedMindCoreAgentDatabaseReadOnly(
      operation,
      { ...options, agentId, path: pathname },
      behavior,
    );
  }
  if (behavior.snapshot) {
    return readMindCoreAgentDatabaseSnapshot(processOpened, operation);
  }
  // The migration owner publishes changes to the handle's shared schema admission.
  return runSqliteReadOperationSync(processOpened.db, () =>
    readMindCoreAgentDatabase(processOpened, operation),
  );
}
