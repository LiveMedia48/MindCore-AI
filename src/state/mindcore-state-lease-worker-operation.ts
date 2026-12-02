import type { MindCoreStateWorkerLeaseContext } from "./mindcore-state-lease-context.js";
import {
  withMindCoreStateLeaseWorkerAdmission,
  withMindCoreStateLeasesWorkerAdmission,
  type MindCoreStateLeaseWorkerAuthority,
} from "./mindcore-state-lease-worker-owner.js";
import { loadMindCoreStateLeaseWorkerStore } from "./mindcore-state-lease-worker-storage.js";
import type { MindCoreStateLeaseIdentity } from "./mindcore-state-lease.types.js";
import type { MindCoreStateWorkerContext } from "./mindcore-state-worker-context.types.js";
import type { DomainScope } from "./mindcore-state-worker-store.types.js";

export { prepareMindCoreStateLeaseStorageRuntime as prepareMindCoreStateLeaseWorkerRuntime } from "./mindcore-state-lease-worker-storage.js";

/** Retain the actual lease until every admitted worker transaction has settled. */
export function runWithMindCoreStateLeaseWorker<T>(
  lease: MindCoreStateWorkerLeaseContext,
  context: MindCoreStateWorkerContext,
  operation: (scope: DomainScope, identity: MindCoreStateLeaseIdentity) => Promise<T>,
  authority?: MindCoreStateLeaseWorkerAuthority,
): Promise<T> {
  return withMindCoreStateLeaseWorkerAdmission(
    lease,
    context.admission.databasePath,
    async (admission) => {
      const { runMindCoreStateWorkerOperation } = await loadMindCoreStateLeaseWorkerStore();
      return runMindCoreStateWorkerOperation(
        context,
        (scope) => operation(scope, admission.identity),
        {
          assertCurrent: admission.assertCurrent,
          createAdmission: admission.createAdmission,
          signal: authority?.signal,
        },
      );
    },
    authority,
  );
}

/** Share one actor operation while every original lease retains its native settlement. */
export function runWithMindCoreStateLeasesWorker<T>(
  leases: readonly MindCoreStateWorkerLeaseContext[],
  context: MindCoreStateWorkerContext,
  operation: (scope: DomainScope, identities: readonly MindCoreStateLeaseIdentity[]) => Promise<T>,
  authority?: MindCoreStateLeaseWorkerAuthority,
): Promise<T> {
  return withMindCoreStateLeasesWorkerAdmission(
    leases,
    context,
    async (admission) => {
      const { runMindCoreStateWorkerOperation } = await loadMindCoreStateLeaseWorkerStore();
      admission.assertCurrent();
      return runMindCoreStateWorkerOperation(
        context,
        (scope) => operation(scope, admission.identities),
        {
          assertCurrent: admission.assertCurrent,
          createAdmission: admission.createAdmission,
          signal: authority?.signal,
        },
      );
    },
    authority,
  );
}
