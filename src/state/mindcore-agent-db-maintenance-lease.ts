import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { materializeErrorStack } from "../infra/error-graph-internal.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { withSqliteIntegrityWorkerScope } from "../infra/sqlite-integrity-worker.js";
import { throwSqliteLifecycleErrors } from "../infra/sqlite-lifecycle-errors.js";
import {
  AGENT_DATABASE_MAINTENANCE_LEASE,
  assertNoMindCoreAgentDatabaseLeases,
  runWithAgentDatabaseMaintenanceAuthority,
} from "./mindcore-agent-db-lease.js";
import { closeMindCoreAgentDatabasesAsync } from "./mindcore-agent-db-lifecycle.js";
import { clearMindCoreAgentDatabaseValidationCache } from "./mindcore-agent-db-validation-cache.js";
import type { MindCoreStateDatabaseOptions } from "./mindcore-state-db-contract.js";
import { resolveMindCoreStateSqlitePath } from "./mindcore-state-db.paths.js";
import { withMindCoreStateLease, type MindCoreStateLeaseContext } from "./mindcore-state-lease.js";

type MaintenanceScope = {
  databasePath: string;
  owner: MindCoreStateLeaseContext;
  ancestors: readonly MaintenanceScope[];
  active: boolean;
  accepting: boolean;
  pending: Promise<unknown>[];
  ownership: { failure?: { error: unknown } };
};
const activeMaintenance = new AsyncLocalStorage<MaintenanceScope>();

async function runMaintenanceScope<T>(
  databasePath: string,
  owner: MindCoreStateLeaseContext,
  run: (lease: MindCoreStateLeaseContext) => Promise<T>,
  ancestors: readonly MaintenanceScope[] = [],
): Promise<T> {
  const scope: MaintenanceScope = {
    databasePath,
    owner,
    ancestors,
    active: true,
    accepting: true,
    pending: [],
    ownership: ancestors[0]?.ownership ?? {},
  };
  const assertCurrent = (database?: EngineConnection) => {
    if (!scope.active || ancestors.some((parent) => !parent.active)) {
      throw new Error("Agent database maintenance scope is closed");
    }
    if (scope.ownership.failure) {
      throw scope.ownership.failure.error;
    }
    try {
      if (database) {
        owner.assertOwnedInTransaction(database);
      } else {
        owner.assertOwned();
      }
    } catch (error) {
      // One failed ownership observation retires every scope under the same owner.
      materializeErrorStack(error);
      scope.ownership.failure = { error };
      throw error;
    }
  };
  const lease: MindCoreStateLeaseContext = {
    signal: owner.signal,
    assertCurrent,
    assertOwned: assertCurrent,
    assertOwnedInTransaction: assertCurrent,
    holdWriteFence: owner.holdWriteFence,
    ...(owner.renew
      ? {
          renew() {
            assertCurrent();
            if (!scope.accepting) {
              throw new Error("Agent database maintenance admission is closed");
            }
            owner.renew!();
          },
        }
      : {}),
  };
  try {
    return await withSqliteIntegrityWorkerScope(assertCurrent, () =>
      activeMaintenance.run(scope, () =>
        runWithAgentDatabaseMaintenanceAuthority(lease, databasePath, async () => {
          let outcome: { value: T } | { error: unknown };
          try {
            assertCurrent();
            outcome = { value: await run(lease) };
          } catch (error) {
            outcome = { error };
          }
          scope.accepting = false;
          const errors: unknown[] = "error" in outcome ? [outcome.error] : [];
          let joined = 0;
          while (joined < scope.pending.length) {
            const admitted = scope.pending.slice(joined);
            joined += admitted.length;
            for (const result of await Promise.allSettled(admitted)) {
              if (result.status === "rejected" && !errors.includes(result.reason)) {
                errors.push(result.reason);
              }
            }
          }
          try {
            assertCurrent();
          } catch (error) {
            if (!errors.includes(error)) {
              errors.push(error);
            }
          }
          throwSqliteLifecycleErrors(errors, "Agent maintenance and nested work failed");
          if ("error" in outcome) {
            throw outcome.error;
          }
          return outcome.value;
        }),
      ),
    );
  } finally {
    scope.active = false;
  }
}

/** Retain one real lease through nested Doctor work; serialized selectors grant no authority. */
export function withAgentDatabaseMaintenanceLease<T>(
  options: Pick<MindCoreStateDatabaseOptions, "env"> & {
    schemaPolicy?: "existing";
    leaseMs?: number;
    processBound?: boolean;
  },
  run: (maintenance: MindCoreStateLeaseContext) => Promise<T>,
): Promise<T> {
  const databasePath = path.resolve(resolveMindCoreStateSqlitePath(options.env));
  const active = activeMaintenance.getStore();
  if (active) {
    if (!active.active || !active.accepting) {
      return Promise.reject(new Error("Agent database maintenance admission is closed"));
    }
    if (active.databasePath !== databasePath) {
      return Promise.reject(new Error("Nested agent maintenance cannot switch its state database"));
    }
    const admitted = runMaintenanceScope(databasePath, active.owner, run, [
      ...active.ancestors,
      active,
    ]);
    active.pending.push(admitted);
    void admitted.catch(() => undefined);
    return admitted;
  }
  return withMindCoreStateLease(
    {
      ...AGENT_DATABASE_MAINTENANCE_LEASE,
      database: { scope: "shared", options, schemaPolicy: options.schemaPolicy },
      leaseMs: options.leaseMs ?? 60_000,
      waitMs: 5_000,
      prepareDatabase: true,
      heartbeat: "worker",
      processBound: options.processBound,
      leaseLabel: "agent database maintenance lease",
      operationLabel: "agent.database.maintenance.lease",
    },
    (maintenance) =>
      runMaintenanceScope(databasePath, maintenance, async (lease) => {
        await closeMindCoreAgentDatabasesAsync();
        assertNoMindCoreAgentDatabaseLeases(lease, options);
        clearMindCoreAgentDatabaseValidationCache();
        return run(lease);
      }),
  );
}
