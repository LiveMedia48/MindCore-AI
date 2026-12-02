import { createLazyRuntimeModule } from "mindcore/plugin-sdk/lazy-runtime";
import { resolveRuntimeWorkerUrl } from "mindcore/plugin-sdk/process-runtime";
import {
  openMindCoreAgentSqliteWorkerStoreV2,
  resolveMindCoreAgentSqlitePath,
  type MindCoreAgentDatabaseExecution,
  type SqliteWorkerStore,
} from "mindcore/plugin-sdk/sqlite-runtime";
import type {
  MemoryEntryOriginBinding,
  MemoryEntryOriginOperations,
} from "./memory-entry-origins-task.js";
import { withMemoryIndexGeneration } from "./memory/manager-index-generation-lease.js";

const loadEntrypoints = createLazyRuntimeModule(
  () => import("./memory/manager-cpu-entrypoints.js"),
);

/** Keep Forget's retained executor current across replans and every worker grant. */
export async function withMemoryForgetWorker<T>(
  options: Parameters<typeof openMindCoreAgentSqliteWorkerStoreV2>[0],
  execution: MindCoreAgentDatabaseExecution,
  input: Extract<MemoryEntryOriginBinding, { kind: "forget" }>,
  operation: (scope: Pick<SqliteWorkerStore<MemoryEntryOriginOperations>, "execute">) => Promise<T>,
): Promise<T> {
  const { memoryCpuProcessEntrypoints } = await loadEntrypoints();
  const assertCurrent = () => execution.assertCurrent();
  const worker = await openMindCoreAgentSqliteWorkerStoreV2<MemoryEntryOriginOperations>(
    options,
    { version: 2, assertCurrent },
    {
      moduleUrl: resolveRuntimeWorkerUrl(memoryCpuProcessEntrypoints.entryOrigins),
      input,
    },
  );
  try {
    await worker.prepare();
    return await withMemoryIndexGeneration(
      resolveMindCoreAgentSqlitePath(options),
      "mutation",
      () => worker.run(operation, assertCurrent),
    );
  } finally {
    await worker.close();
  }
}
