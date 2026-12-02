import { vi } from "vitest";
import * as stateWorker from "../../state/mindcore-state-worker-store.js";
import type { DomainScope } from "../../state/mindcore-state-worker-store.types.js";

type OperationOptions = Parameters<typeof stateWorker.runMindCoreStateWorkerOperation>[2];

export function interceptWorktreeWorkerOperation(
  intercept: (execute: DomainScope["execute"]) => DomainScope["execute"],
  configure?: (options: OperationOptions) => OperationOptions,
) {
  const run = stateWorker.runMindCoreStateWorkerOperation;
  return vi
    .spyOn(stateWorker, "runMindCoreStateWorkerOperation")
    .mockImplementation((context, operation, options) =>
      run(
        context,
        (scope) => operation({ execute: intercept(scope.execute.bind(scope)) }),
        configure ? configure(options) : options,
      ),
    );
}
