import {
  hydrateMindCoreStateWorkerError,
  retainMindCoreStateWorkerErrorPayload,
  type MindCoreStateWorkerErrorPayload,
} from "../state/mindcore-state-worker-error.js";
import { SqliteSnapshotDirectoryBusyError } from "./sqlite-lifecycle-errors.js";

export function decodeSqliteSnapshotStagingError(
  payload: MindCoreStateWorkerErrorPayload | undefined,
): Error {
  const remote = new Error("SQLite snapshot staging failed");
  // SAFETY: The bundled staging worker encodes this private native-resource failure.
  retainMindCoreStateWorkerErrorPayload(remote, payload as MindCoreStateWorkerErrorPayload);
  const error = hydrateMindCoreStateWorkerError(remote, { includeOrdinary: true });
  return error.name === "SqliteSnapshotDirectoryBusyError"
    ? new SqliteSnapshotDirectoryBusyError(error.message, { cause: error.cause })
    : error;
}
