import { isPostgresSqlConnection } from "../../infra/sql-connection.js";
import { runWithSqliteBusyTimeout } from "../../infra/sqlite-busy-timeout.js";
import { runSqliteReadSnapshotSync } from "../../infra/sqlite-transaction.js";
import { readMindCoreAgentDatabaseIdentity } from "../../state/mindcore-agent-db-identity.js";
import { retainMindCoreAgentDatabaseReadOnly } from "../../state/mindcore-agent-db-readonly.js";
import {
  openMindCoreAgentDatabase,
  runMindCoreAgentWriteTransaction,
  type MindCoreAgentDatabase,
} from "../../state/mindcore-agent-db.js";
import { isInternalSessionEffectsKey } from "./internal-session-key.js";
import { runSqliteSessionDeletionTransaction } from "./session-accessor.sqlite-deletion.js";
import { sqliteSessionEntriesEqual } from "./session-accessor.sqlite-entry-equality.js";
import { readExactSessionEntryRow } from "./session-accessor.sqlite-entry-read.js";
import { readSelectedSessionEntriesInDatabase } from "./session-accessor.sqlite-entry-selected.read.js";
import {
  deleteMaterializedSessionStatePlans,
  deletePlannedLifecycleArtifactEntries,
} from "./session-accessor.sqlite-lifecycle-state.js";
import type {
  ReclamationDatabaseOptions,
  SessionEntryMaintenancePlan,
  SessionMaintenanceMcpRelease,
  SessionMaintenanceMetadataCommand,
  SessionMaintenanceMetadataResult,
  SqliteSessionReclamationCallbacks,
  SqliteSessionReclamationPlan,
  SqliteSessionReclamationResult,
} from "./session-accessor.sqlite-lifecycle-types.js";
import {
  applySessionEntryMaintenanceAgeChange,
  readSessionEntryMaintenanceNextAgeAt,
  readSessionEntryMaintenanceAgeFact,
} from "./session-accessor.sqlite-maintenance-age.js";
import {
  applySessionEntryMaintenanceInDatabase,
  prepareSessionEntryMaintenanceInDatabase,
  refreshSessionPlannerStatisticsInDatabase,
} from "./session-accessor.sqlite-maintenance-store.js";
import { SqliteReclamationInputsChangedError } from "./session-accessor.sqlite-reclamation-worker-diagnostics.js";

type MaintenancePlan = Extract<
  SqliteSessionReclamationPlan,
  {
    kind:
      | "maintenance-plan"
      | "maintenance-finalize"
      | "maintenance-statistics"
      | "maintenance-age";
  }
>;

function prepareWorkerAgeFact(
  database: Pick<MindCoreAgentDatabase, "db">,
  plan: Extract<SessionMaintenanceMetadataCommand, { kind: "maintenance-plan" }>,
) {
  for (const change of plan.ageChanges ?? []) {
    applySessionEntryMaintenanceAgeChange(database.db, change);
  }
}

/** Retain the planning connection until selected rows are checked by the writer. */
export function prepareSessionMaintenanceInWorker(
  plan: Extract<SessionMaintenanceMetadataCommand, { kind: "maintenance-plan" }> & {
    databaseOptions: ReclamationDatabaseOptions;
  },
) {
  const reader = retainMindCoreAgentDatabaseReadOnly(plan.databaseOptions);
  if (!reader.found) {
    throw new Error(`Cannot plan SQLite maintenance: ${reader.reason}`);
  }
  const { database, claim } = reader;
  try {
    claim.assertCurrent();
    prepareWorkerAgeFact(database, plan);
    const prepared = runSqliteReadSnapshotSync(
      database.db,
      () =>
        prepareSessionEntryMaintenanceInDatabase(
          database,
          plan.input,
          () => plan.input.preservation,
        ),
      { databaseLabel: database.path, operationLabel: "session.maintenance.plan.read" },
    );
    return {
      requiresWrite: prepared.requiresWrite,
      apply(
        current: MindCoreAgentDatabase,
        onArchived?: Parameters<typeof applySessionEntryMaintenanceInDatabase>[3],
      ) {
        claim.assertCurrent();
        return prepared.apply(current, onArchived);
      },
      release: claim.release,
    };
  } catch (error) {
    claim.release();
    throw error;
  }
}

export function reclaimSessionMaintenanceInTransaction(
  plan: MaintenancePlan,
  callbacks: SqliteSessionReclamationCallbacks,
  prepared?: ReturnType<typeof prepareSessionMaintenanceInWorker>,
): SqliteSessionReclamationResult {
  if (plan.kind !== "maintenance-finalize") {
    return runSessionMaintenanceMetadataInTransaction(plan, callbacks, prepared);
  }
  return runSqliteSessionDeletionTransaction(
    (database) => {
      callbacks.beforeMutation?.();
      const result = finalizeSessionMaintenanceInDatabase(database, plan);
      callbacks.onCommit?.(database, result);
      return result;
    },
    plan.databaseOptions,
    { operationLabel: "session.maintenance.finalize" },
  );
}

/** The native adapter and canonical executor share the same optimistic removal partition. */
export function finalizeSessionMaintenanceInDatabase(
  database: MindCoreAgentDatabase,
  plan: Extract<SqliteSessionReclamationPlan, { kind: "maintenance-finalize" }>,
): Extract<SqliteSessionReclamationResult, { kind: "maintenance-finalize" }> {
  const committedEntryIndices: number[] = [];
  const unchanged = plan.entries.filter((planned, index) => {
    const current = readExactSessionEntryRow(database, planned.sessionKey)?.entry;
    if (!sqliteSessionEntriesEqual(current, planned.expectedEntry)) {
      return false;
    }
    committedEntryIndices.push(index);
    return true;
  });
  const archivedTranscripts = deleteMaterializedSessionStatePlans(
    database,
    plan.materializedPlans,
    undefined,
    new Set(unchanged.map((entry) => entry.sessionKey)),
  );
  deletePlannedLifecycleArtifactEntries(database, unchanged);
  let mcpRelease: SessionMaintenanceMcpRelease | undefined;
  if (plan.retainedMcpSessionIds?.length) {
    const removed = new Set(
      unchanged
        .filter(({ sessionKey }) => !isInternalSessionEffectsKey(sessionKey))
        .map(({ expectedEntry }) => expectedEntry?.sessionId.trim()),
    );
    const sessionIds = plan.retainedMcpSessionIds.filter((id) => removed.has(id));
    if (sessionIds.length) {
      // Retained transcript windows, including their placeholder nodes, are not live entries.
      const remaining = readSelectedSessionEntriesInDatabase(database, [], {
        transcriptSessionIds: sessionIds,
      });
      const current = new Set(remaining.map(({ entry }) => entry.sessionId.trim()));
      const retired = sessionIds.filter((id) => !current.has(id));
      if (retired.length) {
        const source = readMindCoreAgentDatabaseIdentity(database);
        mcpRelease = {
          sessionIds: retired,
          source: {
            agentId: database.agentId,
            databaseIdentity: source.identity,
            databaseBirthtime: source.birthtime,
          },
        };
      }
    }
  }
  return {
    kind: plan.kind,
    value: {
      archivedTranscripts,
      committedEntryIndices,
      ...(mcpRelease && { mcpRelease }),
    },
  };
}

export function runSessionMaintenanceMetadataInTransaction(
  plan: SessionMaintenanceMetadataCommand & { databaseOptions: ReclamationDatabaseOptions },
  callbacks: {
    beforeMutation?: (database: MindCoreAgentDatabase) => void;
    onCommit?: SqliteSessionReclamationCallbacks["onCommit"];
    beforeCommit?: (
      database: MindCoreAgentDatabase,
      maintenance?: SessionEntryMaintenancePlan,
    ) => void;
    onArchived?: Parameters<typeof applySessionEntryMaintenanceInDatabase>[3];
  },
  prepared?: ReturnType<typeof prepareSessionMaintenanceInWorker>,
): SessionMaintenanceMetadataResult {
  if (plan.kind === "maintenance-statistics") {
    const database = openMindCoreAgentDatabase(plan.databaseOptions);
    const run = () =>
      runMindCoreAgentWriteTransaction(
        (current) => {
          callbacks.beforeMutation?.(current);
          refreshSessionPlannerStatisticsInDatabase(current);
          callbacks.onCommit?.(current);
          callbacks.beforeCommit?.(current);
        },
        plan.databaseOptions,
        { busyTimeoutMs: 0, operationLabel: "session.maintenance.statistics" },
      );
    if (isPostgresSqlConnection(database.db)) {
      run();
    } else {
      runWithSqliteBusyTimeout(database.db, 0, run);
    }
    return { kind: plan.kind, value: true };
  }
  try {
    if (plan.kind === "maintenance-plan" && prepared?.requiresWrite === false) {
      const database = openMindCoreAgentDatabase(plan.databaseOptions);
      return {
        kind: plan.kind,
        value: prepared.apply(database),
        nextAt: readSessionEntryMaintenanceNextAgeAt(database, plan.input.maintenance),
        ageFact: readSessionEntryMaintenanceAgeFact(database.db, plan.input.maintenance),
      };
    }
    return runMindCoreAgentWriteTransaction(
      (database) => {
        callbacks.beforeMutation?.(database);
        if (plan.kind === "maintenance-age") {
          for (const change of plan.ageChanges ?? []) {
            applySessionEntryMaintenanceAgeChange(database.db, change);
          }
          callbacks.beforeCommit?.(database);
          return {
            kind: "maintenance-age",
            nextAt: readSessionEntryMaintenanceNextAgeAt(database, plan.maintenance),
            ageFact: readSessionEntryMaintenanceAgeFact(database.db, plan.maintenance),
          };
        }
        if (!prepared) {
          prepareWorkerAgeFact(database, plan);
        }
        const maintenance = prepared
          ? prepared.apply(database, callbacks.onArchived)
          : applySessionEntryMaintenanceInDatabase(
              database,
              plan.input,
              () => plan.input.preservation,
              callbacks.onArchived,
            );
        if (maintenance.archived > 0 || maintenance.entryRemovals.length > 0) {
          callbacks.onCommit?.(database);
        }
        callbacks.beforeCommit?.(database, maintenance);
        return {
          kind: plan.kind,
          value: maintenance,
          nextAt: readSessionEntryMaintenanceNextAgeAt(database, plan.input.maintenance),
          ageFact: readSessionEntryMaintenanceAgeFact(database.db, plan.input.maintenance),
        };
      },
      plan.databaseOptions,
      { operationLabel: "session.maintenance.plan.write" },
    );
  } catch (error) {
    if (error instanceof SqliteReclamationInputsChangedError) {
      return { kind: "maintenance-plan-stale" };
    }
    throw error;
  }
}
