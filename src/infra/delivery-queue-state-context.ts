import { resolveStateDir } from "../config/state-dir.js";
import { captureMindCoreStateWorkerContext } from "../state/mindcore-state-worker-context.js";
import type { MindCoreStateWorkerContext } from "../state/mindcore-state-worker-context.types.js";
import { isGatewayExternallySupervised } from "./gateway-supervision.js";

export type DeliveryQueueStateContext = {
  stateDir: string;
  workerContext: MindCoreStateWorkerContext;
  supervisorMode?: "external";
};

export function captureDeliveryQueueStateContext(stateDir?: string): DeliveryQueueStateContext {
  const env = resolveDeliveryQueueStateEnv(stateDir);
  return {
    workerContext: captureMindCoreStateWorkerContext({ env }),
    stateDir: resolveStateDir(env),
    ...(isGatewayExternallySupervised(process.env) ? { supervisorMode: "external" as const } : {}),
  };
}

export function resolveDeliveryQueueStateEnv(
  stateDir?: string,
  context?: DeliveryQueueStateContext,
): NodeJS.ProcessEnv {
  return context
    ? {
        ...process.env,
        MINDCORE_STATE_DIR: context.stateDir,
        // Captured absence must not inherit a later ambient supervisor mode.
        MINDCORE_SUPERVISOR_MODE: context.supervisorMode,
      }
    : stateDir
      ? { ...process.env, MINDCORE_STATE_DIR: stateDir }
      : process.env;
}
