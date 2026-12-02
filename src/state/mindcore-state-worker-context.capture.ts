import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { cloneEnvWithPlatformSemantics } from "../config/config-env-vars.js";
import { resolveStateDir } from "../config/state-dir.js";
import { getDatabaseEngineSelection } from "../infra/database-engine/context.js";
import { getGatewayServiceInstallation } from "../infra/gateway-service-installation-context.js";
import { isGatewayExternallySupervised } from "../infra/gateway-supervision.js";
import { mergeProcessEnv } from "../infra/process-env.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import {
  isArtifactPreservingStateRead,
  isLiveStateRead,
} from "./artifact-preserving-state-reads.js";
import { getMindCoreDatabaseMaintenanceScope } from "./mindcore-state-db-async-lifecycle.js";
import { resolveLegacyCronDefaultStoreKey } from "./mindcore-state-db-cron-identity-migration.js";
import { captureMindCoreStateSchemaReadAdmission } from "./mindcore-state-db-schema-policy.js";
import { resolveMindCoreStateSqlitePath } from "./mindcore-state-db.paths.js";
import type { MindCoreStateWorkerContext } from "./mindcore-state-worker-context.types.js";

/** Capture read authority without constructing a worker environment. */
export function captureMindCoreStateReadContextWithAdmission(
  pathname: string,
  captureAdmission: (
    pathname: string,
    preparedIdentity?: DatabasePathIdentity,
  ) => MindCoreStateWorkerContext["admission"],
  knownIdentity: (pathname: string) => DatabasePathIdentity | undefined,
  preparedIdentity?: DatabasePathIdentity,
): Pick<
  MindCoreStateWorkerContext,
  | "admission"
  | "databaseEngineSelection"
  | "maintenanceScope"
  | "existingSchemaPath"
  | "gatewayServiceInstallation"
  | "runInCapturedSchemaScope"
  | "stateIntegrity"
  | "artifactPreservingReads"
  | "liveStateReads"
> & { assertPublicationCurrent: () => void } {
  const schema = captureMindCoreStateSchemaReadAdmission(pathname);
  const capturedAdmission = captureAdmission(pathname, preparedIdentity);
  const serviceInstallation = getGatewayServiceInstallation();
  const integrity = capturedAdmission.captureIntegrity?.();
  const assertPublicationCurrent = capturedAdmission.assertCurrent;
  let admission = capturedAdmission;
  let runInCapturedSchemaScope: MindCoreStateWorkerContext["runInCapturedSchemaScope"];
  if (schema) {
    const inCapturedScope = AsyncLocalStorage.snapshot();
    admission = {
      databasePath: capturedAdmission.databasePath,
      coordinationKey: capturedAdmission.coordinationKey,
      get identity() {
        return capturedAdmission.identity;
      },
      captureIntegrity: capturedAdmission.captureIntegrity,
      isCurrent: () => capturedAdmission.isCurrent() && schema.isCurrent(),
      assertCurrent() {
        capturedAdmission.assertCurrent();
        schema.assertCurrent();
      },
    };
    runInCapturedSchemaScope = (operation) =>
      inCapturedScope(() => {
        admission.assertCurrent();
        return operation();
      });
  }
  return {
    databaseEngineSelection: getDatabaseEngineSelection(),
    maintenanceScope: getMindCoreDatabaseMaintenanceScope(),
    admission,
    assertPublicationCurrent,
    existingSchemaPath: schema?.path,
    // An unrelated installed service cannot change this database's worker policy.
    // Admission already resolved its aliases; warm captures need no filesystem reads.
    gatewayServiceInstallation:
      serviceInstallation &&
      knownIdentity(serviceInstallation.databasePath)?.key === capturedAdmission.identity.key
        ? serviceInstallation
        : undefined,
    stateIntegrity: integrity,
    runInCapturedSchemaScope,
    artifactPreservingReads: isArtifactPreservingStateRead("agent", pathname) || undefined,
    liveStateReads: isLiveStateRead() || undefined,
  };
}

/** Read-only workers need resolved runtime facts, not the initialization environment. */
export function captureMindCoreStateReadWorkerContextWithAdmission(
  options: { path?: string; env?: NodeJS.ProcessEnv },
  captureAdmission: (pathname: string) => MindCoreStateWorkerContext["admission"],
  knownIdentity: (pathname: string) => DatabasePathIdentity | undefined,
): MindCoreStateWorkerContext {
  const source = options.env ?? process.env;
  const env = process.platform === "win32" ? cloneEnvWithPlatformSemantics(source) : source;
  const environment: MindCoreStateWorkerContext["environment"] = {
    MINDCORE_STATE_DIR: resolveStateDir(env),
    ...(isGatewayExternallySupervised(env) ? { MINDCORE_SUPERVISOR_MODE: "external" } : {}),
  };
  return {
    ...captureMindCoreStateReadContextWithAdmission(
      options.path ?? resolveMindCoreStateSqlitePath(environment),
      captureAdmission,
      knownIdentity,
    ),
    environment,
  };
}

/** Capture host facts before asynchronous work, without opening SQLite. */
export function captureMindCoreStateWorkerContextWithAdmission(
  options: {
    path?: string;
    env?: NodeJS.ProcessEnv;
    initializationAgentPaths?: readonly string[];
  },
  captureAdmission: (pathname: string) => MindCoreStateWorkerContext["admission"],
  knownIdentity: (pathname: string) => DatabasePathIdentity | undefined,
): MindCoreStateWorkerContext {
  const context = captureMindCoreStateReadWorkerContextWithAdmission(
    options,
    captureAdmission,
    knownIdentity,
  );
  return {
    ...context,
    initializationCronDefaultStoreKey: resolveLegacyCronDefaultStoreKey(options.env ?? process.env),
    initializationEnvironment: mergeProcessEnv([
      options.env ?? process.env,
      { MINDCORE_STATE_DIR: undefined, MINDCORE_SUPERVISOR_MODE: undefined },
      context.environment,
    ]),
    ...(options.initializationAgentPaths
      ? {
          initializationAgentPaths: options.initializationAgentPaths.map((agentPath) =>
            path.resolve(agentPath),
          ),
        }
      : {}),
  };
}
