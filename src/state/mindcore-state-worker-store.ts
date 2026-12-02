import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import type { SqliteWorkerStateContext } from "../infra/sqlite-worker-state-context.js";
import { runPluginSharedStateWork } from "../plugins/plugin-shared-state-admission.js";
import {
  getMindCoreStateDatabaseTerminalFailureAsync,
  recordMindCoreStateDatabaseOpenFailure,
  openClawStateDatabaseCache,
} from "./mindcore-state-db-cache.js";
import { findMindCoreStateDatabaseFailure } from "./mindcore-state-db-failure.js";
import type { MindCoreDatabaseMaintenanceScope } from "./mindcore-state-maintenance-context.js";
import type { MindCoreStateWorkerContext } from "./mindcore-state-worker-context.types.js";
import type {
  MindCoreStateWorkerOperations,
  MindCoreStateWorkerOperationOptions as OperationOptions,
} from "./mindcore-state-worker-contract.js";
import { hydrateMindCoreStateWorkerError } from "./mindcore-state-worker-error.js";
import {
  retainMindCoreStateWorkerLease,
  type MindCoreStateWorkerLease,
} from "./mindcore-state-worker-lease.js";
import {
  runWithCapturedWorkerContext,
  runWithMindCoreStateWorkerStore,
} from "./mindcore-state-worker-operation.js";
import { getMindCoreStateWorkerOwner as owner } from "./mindcore-state-worker-owner.js";
import type { DomainScope } from "./mindcore-state-worker-store.types.js";

export type { MindCoreStateWorkerLease } from "./mindcore-state-worker-lease.js";

/** Retired cleanup uses the retained owner's backend without renewing read admission. */
export function openMindCoreStateWorkerCleanupStore(
  databasePath: string,
  context: SqliteWorkerStateContext,
  assertOwned: () => void,
  identity: DatabasePathIdentity,
  maintenanceScope?: MindCoreDatabaseMaintenanceScope,
) {
  return owner().openCleanup(databasePath, context, assertOwned, identity, maintenanceScope);
}

export async function executeMindCoreStateWorker<Key extends keyof MindCoreStateWorkerOperations>(
  context: MindCoreStateWorkerContext,
  command: { type: Key; input: MindCoreStateWorkerOperations[Key]["input"] },
): Promise<MindCoreStateWorkerOperations[Key]["output"]> {
  const result = await runMindCoreStateWorkerOperation(context, (scope) => scope.execute(command));
  context.admission.assertCurrent();
  return result;
}

/** Retain the canonical actor for capture callbacks and their terminal writes. */
export function createMindCoreStateWorkerLease(
  context: MindCoreStateWorkerContext,
  finalize?: (scope: DomainScope) => Promise<void>,
  onNativeLost?: () => void,
): MindCoreStateWorkerLease {
  return retainMindCoreStateWorkerLease(
    context,
    {
      open: (captured) => owner().open(captured),
      retainOperation: (store, listener) => owner().retainOperation(store, listener),
    },
    finalize,
    onNativeLost,
  );
}

/** Retain the actor through its durable result and main-process reconciliation. */
export function runMindCoreStateWorkerOperation<T>(
  context: MindCoreStateWorkerContext,
  operation: (scope: DomainScope) => Promise<T>,
  options?: OperationOptions & { existingOnly?: false },
): Promise<T>;
export function runMindCoreStateWorkerOperation<T>(
  context: MindCoreStateWorkerContext,
  operation: (scope: DomainScope) => Promise<T>,
  options: OperationOptions & { existingOnly: boolean },
): Promise<T | undefined>;
export async function runMindCoreStateWorkerOperation<T>(
  context: MindCoreStateWorkerContext,
  operation: (scope: DomainScope) => Promise<T>,
  options?: OperationOptions,
): Promise<T | undefined> {
  return runPluginSharedStateWork(() =>
    runWithCapturedWorkerContext(context, async () => {
      try {
        options?.signal?.throwIfAborted();
        context.admission.assertCurrent();
        options?.assertCurrent?.();
        const failure = await getMindCoreStateDatabaseTerminalFailureAsync(
          context,
          options?.signal,
        );
        if (failure) {
          throw failure;
        }
        context.admission.assertCurrent();
        options?.assertCurrent?.();
        const store = await owner().open(context, options);
        if (!store) {
          options?.signal?.throwIfAborted();
          context.admission.assertCurrent();
          if (options?.existingOnly) {
            return undefined;
          }
          throw new Error("Canonical shared-state worker did not open its database");
        }
        const releaseOperation = owner().retainOperation(store);
        try {
          options?.signal?.throwIfAborted();
          context.admission.assertCurrent();
          options?.assertCurrent?.();
          return await runWithMindCoreStateWorkerStore(
            store,
            context,
            operation,
            options?.assertCurrent,
            options?.createAdmission,
            options?.signal,
          );
        } finally {
          // The owner observes retirement; other clients may await this operation's result.
          void releaseOperation();
        }
      } catch (error) {
        const hydrated = hydrateMindCoreStateWorkerError(error);
        const failure = findMindCoreStateDatabaseFailure(hydrated, context.admission.databasePath);
        if (
          failure &&
          !openClawStateDatabaseCache.getMindCoreStateDatabaseRecordedFailure(
            context.admission.databasePath,
          )
        ) {
          try {
            context.admission.assertCurrent();
          } catch {
            // A retired generation cannot publish a refusal against its replacement.
            throw hydrated;
          }
          recordMindCoreStateDatabaseOpenFailure(context.admission.databasePath, failure);
        }
        throw hydrated;
      }
    }),
  );
}
