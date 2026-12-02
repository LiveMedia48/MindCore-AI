import { createDeferredCore } from "../../shared/deferred.js";
import { assertAgentDatabaseAdmitted } from "../../state/agent-database-admission.js";
import { retainAgentDatabase } from "../../state/mindcore-agent-db-borrower.js";
import { isMindCoreAgentDatabasePathCurrent } from "../../state/mindcore-agent-db-identity.js";
import { agentDatabaseLifecycle } from "../../state/mindcore-agent-db-lifecycle.js";
import { registerMindCoreAgentDatabaseAsyncResource } from "../../state/mindcore-agent-db-resources.js";
import type { MindCoreAgentDatabase } from "../../state/mindcore-agent-db.js";
import { getMindCoreDatabaseMaintenanceScope } from "../../state/mindcore-state-db-async-lifecycle.js";
import {
  captureMindCoreStateDatabaseReadAdmission,
  registerMindCoreStateDatabaseAsyncResource,
} from "../../state/mindcore-state-db-cache.js";
import { resolveMindCoreStateSqlitePath } from "../../state/mindcore-state-db.paths.js";
import type { SessionEntryCommitContext } from "./session-accessor.types.js";

/** Native-only scopes retain their original handle, not a pathname reopened after commit. */
export async function withNativeSessionCommitContext<T>(
  database: MindCoreAgentDatabase,
  env: NodeJS.ProcessEnv,
  commit: (source?: SessionEntryCommitContext) => T,
  afterCommitted?: (context: SessionEntryCommitContext) => Promise<void>,
): Promise<T> {
  if (!afterCommitted) {
    return commit();
  }
  if (database.db.isTransaction) {
    throw new Error("Session commit follow-up requires an outer transaction");
  }
  const capturedEnv = Object.freeze({ ...env });
  const state = captureMindCoreStateDatabaseReadAdmission(
    resolveMindCoreStateSqlitePath(capturedEnv),
  );
  const maintenance = getMindCoreDatabaseMaintenanceScope();
  const completion = createDeferredCore();
  let active = true;
  const revoke = () => {
    active = false;
  };
  const context: SessionEntryCommitContext = {
    env: capturedEnv,
    assertCurrent() {
      if (
        !active ||
        agentDatabaseLifecycle.databases.get(database.path) !== database ||
        !isMindCoreAgentDatabasePathCurrent(database)
      ) {
        throw new Error("Session commit owner is no longer current");
      }
      if (agentDatabaseLifecycle.failures.has(database.path)) {
        throw agentDatabaseLifecycle.failures.get(database.path);
      }
      state.assertCurrent();
      maintenance?.assertAdmission();
      assertAgentDatabaseAdmitted(database.agentId, { env: capturedEnv });
    },
  };
  context.assertCurrent();
  const release = retainAgentDatabase(database.db);
  let unregisterAgent: (() => void) | undefined;
  let unregisterState: (() => void) | undefined;
  try {
    unregisterAgent = registerMindCoreAgentDatabaseAsyncResource({
      agentId: database.agentId,
      path: database.path,
      revoke,
      close: () => completion.promise,
    });
    unregisterState = registerMindCoreStateDatabaseAsyncResource({
      admission: state,
      close: async () => {
        revoke();
        await completion.promise;
      },
    });
    const result = commit(context);
    await afterCommitted(context);
    return result;
  } finally {
    revoke();
    release();
    completion.resolve();
    unregisterAgent?.();
    unregisterState?.();
  }
}
