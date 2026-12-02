import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import { withMindCoreTestState } from "../test-utils/mindcore-test-state.js";
import type {
  MindCoreAgentDatabase,
  MindCoreAgentDatabaseOptions,
} from "./mindcore-agent-db-contract.js";
import {
  getMindCoreAgentDatabaseValidation,
  invalidateMindCoreAgentDatabaseValidation,
} from "./mindcore-agent-db-validation-cache.js";
import {
  closeMindCoreAgentDatabaseByPath,
  openMindCoreAgentDatabase,
} from "./mindcore-agent-db.js";

type NativeAgentDatabase = MindCoreAgentDatabase & { db: DatabaseSync };

function assertNativeAgentDatabase(
  database: MindCoreAgentDatabase,
): asserts database is NativeAgentDatabase {
  if (isPostgresSqlConnection(database.db)) {
    throw new Error("Native validation fixture requires SQLite");
  }
}

export async function withReceiptFixture(
  populated: boolean,
  run: (
    database: NativeAgentDatabase,
    options: MindCoreAgentDatabaseOptions,
  ) => void | Promise<void>,
) {
  await withMindCoreTestState({ scenario: "minimal" }, async ({ env }) => {
    const options = { agentId: "main", env };
    let database = openMindCoreAgentDatabase(options);
    assertNativeAgentDatabase(database);
    if (populated) {
      database.db.exec(`INSERT INTO session_nodes
        (session_key, current_session_id, entry_json, updated_at)
        VALUES ('agent:main:existing', 'existing', '{"sessionId":"existing","updatedAt":1}', 1);
        UPDATE session_nodes SET entry_valid = 1;
        DELETE FROM session_canonical_validation_pending;`);
      invalidateMindCoreAgentDatabaseValidation(database.path, "a maintenance write");
      closeMindCoreAgentDatabaseByPath(database.path);
      database = openMindCoreAgentDatabase(options);
      assertNativeAgentDatabase(database);
    }
    await run(database, options);
  });
}

export function independentWorkerReceipt(database: MindCoreAgentDatabase) {
  const receipt = getMindCoreAgentDatabaseValidation(database);
  if (!receipt) {
    throw new Error("Expected physical validation receipt");
  }
  // A native first opener can establish proof before the host has any receipt.
  return {
    ...receipt,
    receiptId: randomUUID(),
    valid: receipt.valid.slice(0),
    revokedBy: receipt.revokedBy.slice(0),
    canonicalReady: receipt.canonicalReady.slice(0),
  };
}
