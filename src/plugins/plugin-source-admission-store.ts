import { isArtifactPreservingStateRead } from "../state/artifact-preserving-state-reads.js";
import { captureMindCoreStateWorkerContext } from "../state/mindcore-state-worker-context.js";
import { resolveInstalledPluginIndexStateDatabaseOptions } from "./installed-plugin-index-store-path.js";
import { getPluginSourceAdmissionPublisher } from "./plugin-source-admission-context.js";
import type { PluginSourceAdmissionPublication } from "./plugin-source-admission.types.js";

/** Deferred publication retains its original store and authority through settlement. */
export function createPluginSourceAdmissionPublisher(
  options: { env?: NodeJS.ProcessEnv; stateDir?: string } = {},
): ((publication: PluginSourceAdmissionPublication) => Promise<boolean>) | undefined {
  if (isArtifactPreservingStateRead()) {
    return undefined;
  }
  const delegated = getPluginSourceAdmissionPublisher();
  if (delegated) {
    return delegated;
  }
  let context: ReturnType<typeof captureMindCoreStateWorkerContext>;
  try {
    context = captureMindCoreStateWorkerContext(
      resolveInstalledPluginIndexStateDatabaseOptions(options),
    );
  } catch (error) {
    // Persistence remains advisory; a later retry cannot acquire replacement authority.
    return async () => {
      throw error;
    };
  }
  return async (publication) => {
    if (isArtifactPreservingStateRead()) {
      return false;
    }
    const { runMindCoreStateWorkerOperation } =
      await import("../state/mindcore-state-worker-store.js");
    return (
      (await runMindCoreStateWorkerOperation(
        context,
        (scope) =>
          scope.execute({ type: "plugins.metadata.sourceAdmission.publish", input: publication }),
        { existingOnly: true },
      )) ?? false
    );
  };
}
