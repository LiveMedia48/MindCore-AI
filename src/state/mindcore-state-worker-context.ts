import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { cloneEnvWithPlatformSemantics } from "../config/config-env-vars.js";
import { resolveStateDir } from "../config/state-dir.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import { isStateDatabaseReadAdmissionInvalidatedError } from "./mindcore-state-db-async-lifecycle.js";
import {
  captureMindCoreStateDatabaseReadAdmission,
  openClawStateDatabaseCache,
} from "./mindcore-state-db-cache.js";
import { resolveMindCoreStateSqlitePath } from "./mindcore-state-db.paths.js";
import {
  captureMindCoreStateReadContextWithAdmission,
  captureMindCoreStateReadWorkerContextWithAdmission,
  captureMindCoreStateWorkerContextWithAdmission,
} from "./mindcore-state-worker-context.capture.js";
import type { MindCoreStateWorkerContext } from "./mindcore-state-worker-context.types.js";

export type MindCoreStateReadContext = ReturnType<
  typeof captureMindCoreStateReadContextWithAdmission
>;

/** Capture read authority without constructing a worker environment. */
export function captureMindCoreStateReadContext(
  pathname = resolveMindCoreStateSqlitePath(),
  preparedIdentity?: DatabasePathIdentity,
): MindCoreStateReadContext {
  return captureMindCoreStateReadContextWithAdmission(
    pathname,
    captureMindCoreStateDatabaseReadAdmission,
    openClawStateDatabaseCache.getKnownMindCoreStateDatabaseIdentity,
    preparedIdentity,
  );
}

/** Read-only workers need resolved runtime facts, not the initialization environment. */
export function captureMindCoreStateReadWorkerContext(
  options: { path?: string; env?: NodeJS.ProcessEnv } = {},
): MindCoreStateWorkerContext {
  return captureMindCoreStateReadWorkerContextWithAdmission(
    options,
    captureMindCoreStateDatabaseReadAdmission,
    openClawStateDatabaseCache.getKnownMindCoreStateDatabaseIdentity,
  );
}

/** Resident readers retain their source and schema policy without re-admitting each publication. */
export function prepareMindCoreStateReadSource(input: { path: string; env?: NodeJS.ProcessEnv }) {
  const env = cloneEnvWithPlatformSemantics(input.env ?? process.env);
  env.MINDCORE_STATE_DIR = resolveStateDir(env);
  const options = { path: path.resolve(input.path), env };
  const inSourceContext = AsyncLocalStorage.snapshot();
  const original = captureMindCoreStateReadContext(options.path);
  let context = original;
  let worker: MindCoreStateWorkerContext | undefined;

  const refresh = () => {
    original.maintenanceScope?.assertAdmission();
    if (!original.admission.identity.key.startsWith("file:")) {
      original.admission.assertCurrent();
    }
    const next = captureMindCoreStateReadContext(options.path);
    const source = original.admission.identity;
    if (
      next.admission.identity.key !== source.key ||
      next.admission.identity.birthtime !== source.birthtime ||
      next.maintenanceScope !== original.maintenanceScope ||
      next.existingSchemaPath !== original.existingSchemaPath ||
      next.gatewayServiceInstallation !== original.gatewayServiceInstallation
    ) {
      throw new Error("Prepared state read source changed before read admission");
    }
    return (context = next);
  };
  const current = () => {
    context.maintenanceScope?.assertAdmission();
    try {
      context.admission.assertCurrent();
      if (context.admission.identity.key.startsWith("file:")) {
        return context;
      }
    } catch (error) {
      if (!isStateDatabaseReadAdmissionInvalidatedError(error)) {
        throw error;
      }
    }
    return inSourceContext(refresh);
  };
  const prepareWorker = () => {
    const next = refresh();
    worker ??= captureMindCoreStateWorkerContext(options);
    if (worker.admission !== next.admission) {
      worker = { ...worker, ...next };
    }
    return worker;
  };
  return {
    current,
    workerContext: () => inSourceContext(prepareWorker),
    withCurrent<T>(consume: (context: MindCoreStateWorkerContext) => T): T {
      return inSourceContext(() => consume(prepareWorker()));
    },
  };
}

export function captureMindCoreStateWorkerContext(
  options: Parameters<typeof captureMindCoreStateWorkerContextWithAdmission>[0] = {},
): MindCoreStateWorkerContext {
  return captureMindCoreStateWorkerContextWithAdmission(
    options,
    captureMindCoreStateDatabaseReadAdmission,
    openClawStateDatabaseCache.getKnownMindCoreStateDatabaseIdentity,
  );
}
