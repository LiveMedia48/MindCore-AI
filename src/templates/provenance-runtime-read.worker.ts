import { assertMindCoreStateDatabaseOwner } from "../state/mindcore-state-db-maintenance.js";
import {
  withExistingMindCoreStateDatabaseArtifactPreservingReadOnly,
  withExistingMindCoreStateDatabaseReadOnly,
} from "../state/mindcore-state-db-readonly.js";
import type { WorkerOperationContext } from "../state/worker-operation-registry.js";
import { readTemplateInstallSchemaVersionRows } from "./provenance-runtime-read.kernel.js";

export const templateInstallSchemaOperations = {
  "templates.install-schema-versions": (
    input: { artifactPreservingReadOnly: boolean },
    context: WorkerOperationContext,
  ) => {
    const read = input.artifactPreservingReadOnly
      ? withExistingMindCoreStateDatabaseArtifactPreservingReadOnly
      : withExistingMindCoreStateDatabaseReadOnly;
    return read(({ db, path: pathname }) => {
      assertMindCoreStateDatabaseOwner(db, { pathname });
      return readTemplateInstallSchemaVersionRows(db);
    }, context.stateOptions());
  },
};
