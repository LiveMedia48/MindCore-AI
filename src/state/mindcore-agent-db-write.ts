import type { DatabaseSync } from "node:sqlite";
import { isPromiseLike } from "@openclaw/normalization-core/promise-like";
import { cloneEnvWithPlatformSemantics } from "../config/config-env-vars.js";
import { resolveStateDir } from "../config/state-dir.js";
import { assertExistingDatabaseIdentity } from "../infra/sqlite-worker-identity.js";
import { waitForAgentDatabaseWriteAdmission } from "./agent-database-preparation-context.js";
import { retainAgentDatabase } from "./mindcore-agent-db-borrower.js";
import type {
  MindCoreAgentDatabase,
  MindCoreAgentDatabaseOptions,
} from "./mindcore-agent-db-contract.js";
import { readMindCoreAgentDatabaseIdentity } from "./mindcore-agent-db-identity.js";
import {
  getMindCoreAgentDatabaseIfOpen,
  withMindCoreAgentDatabaseRuntime,
} from "./mindcore-agent-db.js";
import { resolveMindCoreAgentSqlitePath } from "./mindcore-agent-db.paths.js";
import { runMindCoreAgentWriteAdmission } from "./mindcore-agent-write-admission.js";

/** Admit a synchronous mutation without blocking a reclamation worker's parent callback. */
export async function withMindCoreAgentDatabaseWrite<T>(
  inputOptions: MindCoreAgentDatabaseOptions,
  operation: (database: MindCoreAgentDatabase) => T,
  expectedDatabase?: DatabaseSync,
  signal?: AbortSignal,
): Promise<T> {
  const options = {
    ...inputOptions,
    env: cloneEnvWithPlatformSemantics(inputOptions.env ?? process.env),
  };
  // Relative paths and legacy-root discovery must not retarget a queued operation.
  options.env.MINDCORE_STATE_DIR = resolveStateDir(options.env);
  const pathname = resolveMindCoreAgentSqlitePath(options);
  options.path = pathname;
  const preparation = waitForAgentDatabaseWriteAdmission(options.agentId, {
    env: options.env,
    signal,
  });
  if (preparation) {
    await preparation;
  }
  const run = async (database: MindCoreAgentDatabase): Promise<T> => {
    const { identity, birthtime } = readMindCoreAgentDatabaseIdentity(database);
    assertExistingDatabaseIdentity(pathname, `file:${identity}`, birthtime);
    const result = operation(database);
    if (isPromiseLike(result)) {
      // A malformed callback must not leave an admitted tail writing after the
      // queue is released, even though asynchronous mutations are unsupported.
      await result;
      throw new Error("Agent database write callbacks must remain synchronous");
    }
    return result;
  };
  return runMindCoreAgentWriteAdmission(
    options,
    async (_identity, assertCurrent) => {
      if (!expectedDatabase) {
        return await withMindCoreAgentDatabaseRuntime(options, run, assertCurrent);
      }
      const database = getMindCoreAgentDatabaseIfOpen(options);
      if (!database || database.db !== expectedDatabase || !expectedDatabase.isOpen) {
        throw new Error("Borrowed agent database closed or changed before write admission");
      }
      const release = retainAgentDatabase(expectedDatabase);
      try {
        // Handle identity is not permission: the caller checks its live manager
        // and run authority in operation, after this wait and before mutation.
        return await run(database);
      } finally {
        release();
      }
    },
    true,
    undefined,
    signal,
  );
}
