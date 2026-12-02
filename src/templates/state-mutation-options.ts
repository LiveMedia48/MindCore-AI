import type { MindCoreStateDatabaseOptions } from "../state/mindcore-state-db-contract.js";
import type { MindCoreStateWorkerLeaseContext } from "../state/mindcore-state-lease-context.js";
import type { MindCoreStateWorkerContext } from "../state/mindcore-state-worker-context.types.js";

export type TemplateMutationStateOptions = MindCoreStateDatabaseOptions & {
  stateMode?: "worker";
  assertCurrent?: () => void;
  prepareEffect?: () => Promise<void>;
  leaseSet?: {
    context: MindCoreStateWorkerContext;
    leases: readonly MindCoreStateWorkerLeaseContext[];
  };
};
