import { createSqliteWorkerWriteAdmission } from "../infra/sqlite-worker-store.js";
import type { StateSchemaPublicationBlocker } from "./mindcore-state-schema-publication.js";
import { captureMindCoreStateWorkerContext } from "./mindcore-state-worker-context.js";
import { runMindCoreStateWorkerOperation } from "./mindcore-state-worker-store.js";

/** Publish deferred schema metadata through the existing shared-state writer. */
export function reconcileMindCoreStateSchemaPublicationAsync(
  options: { path?: string; env?: NodeJS.ProcessEnv; signal?: AbortSignal } = {},
): Promise<StateSchemaPublicationBlocker | undefined> {
  const context = captureMindCoreStateWorkerContext(options);
  return runMindCoreStateWorkerOperation(
    context,
    (scope) => scope.execute({ type: "database.publishSchema", input: undefined }),
    {
      existingOnly: true,
      signal: options.signal,
      createAdmission: createSqliteWorkerWriteAdmission(context.admission.assertCurrent, [
        context.admission.databasePath,
      ]),
    },
  );
}
