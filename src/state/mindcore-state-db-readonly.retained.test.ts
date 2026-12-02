import { createRetainedOperation } from "@openclaw/worker-runtime/lifecycle";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../test/helpers/temp-dir.js";
import type { RetainedPreparedSqliteReadOnlyLocation } from "../infra/sqlite-readonly-location.types.js";
import { createOwnedWorkerTaskPoolMock } from "../infra/worker-task-pool.mock.test-support.js";
import type { WorkerTaskInput } from "../infra/worker-task-pool.types.js";
import { createDeferredCore } from "../shared/deferred.js";
import { expectCalls, makeReadSource } from "./mindcore-state-db-fixtures.test-support.js";
import type {
  MindCoreStateReadReply,
  MindCoreStateReadRequest,
} from "./mindcore-state-read.types.js";

vi.hoisted(() => vi.resetModules());
const prepareFresh = vi.hoisted(() => vi.fn());
let taskCount = 0;
beforeEach(() => {
  taskCount = 0;
  prepareFresh.mockReset();
});
vi.mock("../infra/worker-task-pool.js", async (original) => ({
  ...(await original<typeof import("../infra/worker-task-pool.js")>()),
  createOwnedWorkerTaskPool: () =>
    createOwnedWorkerTaskPoolMock<MindCoreStateReadRequest, MindCoreStateReadReply>({
      runTask(input: WorkerTaskInput<MindCoreStateReadRequest>) {
        taskCount++;
        return {
          result: (async (): Promise<MindCoreStateReadReply> => {
            const request = typeof input === "function" ? await input() : input;
            expect(request.command.type).toBe("admit");
            return { ok: true, type: "admit" };
          })(),
          close: async () => {},
        };
      },
    }),
}));
vi.mock("./mindcore-state-db-cache.js", async (original) => ({
  ...(await original<typeof import("./mindcore-state-db-cache.js")>()),
  borrowMindCoreStateDatabaseForAsyncRead: vi.fn(),
}));
vi.mock("../infra/sqlite-readonly-location.js", async (original) => ({
  ...(await original<typeof import("../infra/sqlite-readonly-location.js")>()),
  prepareSqliteReadOnlyLocationFromOwnedDatabase: vi.fn(),
}));
vi.mock("../infra/sqlite-snapshot-source.js", async (original) => ({
  ...(await original<typeof import("../infra/sqlite-snapshot-source.js")>()),
  startSqliteReadOnlyLocationAsync: prepareFresh,
  prepareSqliteReadOnlyLocation: vi.fn(),
}));

import { createMindCoreDatabaseMaintenanceScope as createMaintenance } from "./mindcore-state-db-async-lifecycle.js";
import { closeMindCoreStateDatabaseByPathAsync as closePath } from "./mindcore-state-db-cache.js";
import {
  executeExistingMindCoreStateRead as readExisting,
  withArtifactPreservingStateReads as preserveArtifacts,
} from "./mindcore-state-db-readonly.js";
import {
  closeMindCoreStateDatabaseAsync as closeState,
  closeMindCoreStateDatabaseForTest as resetState,
} from "./mindcore-state-db.js";
import * as readWorker from "./mindcore-state-read-worker.js";

const tempDirs = useAutoCleanupTempDirTracker((cleanup) =>
  afterEach(async () => {
    await closeState();
    resetState();
    vi.restoreAllMocks();
    cleanup();
  }),
);

function observeReaderRelease() {
  const captureSource = readWorker.captureMindCoreStateReadSource;
  const released = vi.fn();
  vi.spyOn(readWorker, "captureMindCoreStateReadSource").mockImplementation(() => {
    const capturedSource = captureSource();
    return {
      createTransport: (...args) => capturedSource.createTransport(...args),
      own(close) {
        const unregister = capturedSource.own(close);
        return () => {
          unregister();
          released();
        };
      },
    };
  });
  return released;
}

it("retains failed preparation custody through a pending close and canonical retry", async () => {
  const released = observeReaderRelease();
  const options = makeReadSource(tempDirs, "mindcore-retained-read-");
  const preparationFailure = new Error("snapshot preparation failed after admission");
  const closeFailure = new Error("snapshot producer has not joined");
  const mapped = new Error("mapped preparation failure");
  const mapError = vi.fn(() => mapped);
  const preparation = createRetainedOperation<RetainedPreparedSqliteReadOnlyLocation>(() => {});
  const firstClose = createRetainedOperation<void>(() => {});
  const retryClose = createRetainedOperation<void>(() => {});
  const firstStarted = createDeferredCore();
  const retryStarted = createDeferredCore();
  const startClose = vi
    .fn()
    .mockImplementationOnce(() => {
      firstStarted.resolve();
      return firstClose.operation;
    })
    .mockImplementation(() => {
      retryStarted.resolve();
      return retryClose.operation;
    });
  prepareFresh.mockReturnValueOnce({ ...preparation.operation, startClose });
  const maintenance = createMaintenance();
  const handleClosed = vi.fn();
  maintenance.own({}, "shared-handles", handleClosed);
  let maintenanceClose: Promise<void> | undefined;
  let canonicalClose: Promise<unknown> | undefined;
  let completion: ReturnType<typeof readExisting> | undefined;
  const settled = vi.fn();
  try {
    completion = maintenance.run(() =>
      preserveArtifacts(() => readExisting(options, { type: "backup.runs" }, { mapError })),
    );
    void completion.then(settled, settled);
    preparation.reject(preparationFailure);
    await firstStarted.promise;
    expectCalls(0, settled, mapError, released);
    expect(startClose).toHaveBeenCalledOnce();
    expect(taskCount).toBe(1); // Admission only; preparation never yielded a query location.
    maintenanceClose = maintenance.close();
    expect(handleClosed).not.toHaveBeenCalled();

    firstClose.reject(closeFailure);
    await expect(completion).rejects.toBe(mapped);
    expect(mapError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        cause: preparationFailure,
        errors: [preparationFailure, closeFailure],
      }),
      "before-read",
    );
    expect(released).not.toHaveBeenCalled();
    canonicalClose = closePath(options.path);
    await retryStarted.promise;
    expect(startClose).toHaveBeenCalledTimes(2);
    expect(prepareFresh).toHaveBeenCalledOnce();
    expectCalls(0, released, handleClosed);

    retryClose.resolve(undefined);
    await canonicalClose;
    await maintenanceClose;
    expectCalls(1, released, handleClosed);
    await expect(completion).rejects.toBe(mapped);
    expect(mapError).toHaveBeenCalledOnce();
  } finally {
    preparation.reject(preparationFailure);
    firstClose.resolve(undefined);
    retryClose.resolve(undefined);
    await Promise.allSettled([canonicalClose, maintenanceClose, maintenance.close(), completion]);
  }
});
