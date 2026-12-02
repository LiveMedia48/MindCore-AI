import { routeLogsToStderr } from "../logging/console.js";
import type { MindCoreStateOwnershipWorkerReply } from "./mindcore-state-ownership-worker.js";
import {
  inspectMindCoreStateOwnershipInProcess,
  type MindCoreExternalStateOwnership,
} from "./mindcore-state-ownership.js";
import { encodeMindCoreStateWorkerError } from "./mindcore-state-worker-error.js";

function inspect(databasePath: string | undefined): MindCoreStateOwnershipWorkerReply {
  try {
    if (!databasePath) {
      throw new Error("Shared-state ownership worker requires a database path");
    }
    const ownership: MindCoreExternalStateOwnership | null =
      inspectMindCoreStateOwnershipInProcess(databasePath);
    return { ok: true, ownershipJson: JSON.stringify(ownership) };
  } catch (error) {
    const workerError = encodeMindCoreStateWorkerError(error, { includeOrdinary: true });
    if (!workerError) {
      throw error;
    }
    return { ok: false, workerError };
  }
}

// Stdout carries only the JSON reply; raised console levels must not prefix it.
routeLogsToStderr();
process.stdout.write(JSON.stringify(inspect(process.argv[2])));
