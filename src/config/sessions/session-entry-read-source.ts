import {
  assertExistingDatabaseIdentity,
  readDatabasePathIdentity,
  type DatabasePathIdentity,
} from "../../infra/sqlite-worker-identity.js";
import type { MindCoreAgentDatabase } from "../../state/mindcore-agent-db-contract.js";
import {
  assertMindCoreAgentDatabaseIdentity,
  isMindCoreAgentDatabasePathCurrent,
  readMindCoreAgentDatabaseIdentity,
} from "../../state/mindcore-agent-db-identity.js";
import { captureMindCoreAgentDatabaseReadValidation } from "../../state/mindcore-agent-db-validation-cache.js";
import type {
  PreparedSessionEntryWorkerRead,
  SessionEntryReadSourcePreparation,
} from "./session-entry-read-runtime.types.js";
import type { CapturedSessionEntryReadSource } from "./session-entry-read-source.types.js";
import type { SessionStoreReadCustody } from "./session-store-read-candidates.js";

/** Qualify once; the retained reader carries its physical witness to native read admission. */
export async function prepareSessionEntryReadSource(
  database: PreparedSessionEntryWorkerRead["database"],
  readCustody: SessionStoreReadCustody,
  options: {
    inspection: boolean;
    capturePhysicalSource: boolean;
    prepareSource?: SessionEntryReadSourcePreparation;
  },
) {
  const capture = options.prepareSource || options.capturePhysicalSource;
  let validation =
    !options.inspection && capture
      ? await captureMindCoreAgentDatabaseReadValidation(database)
      : undefined;
  const validationIdentity = (current: NonNullable<typeof validation>): DatabasePathIdentity => ({
    key: `file:${current.validation.identity}`,
    canonicalPath: current.canonicalPath,
    birthtime: current.validation.birthtime,
  });
  let identity =
    readCustody.candidates.find(
      (candidate) => candidate.identity && candidate.physicalPath === database.path,
    )?.identity ??
    (validation
      ? validationIdentity(validation)
      : capture
        ? await readDatabasePathIdentity(database.path)
        : undefined);
  const selected = identity && { path: database.path, physicalPath: database.path, identity };
  const custody = selected
    ? [readCustody, { sourcePath: database.path, candidates: [selected] }]
    : [readCustody];
  let prepared = false;
  return {
    get identity() {
      return identity;
    },
    readCustody: custody,
    assertCurrent: () => validation?.assertCurrent(),
    async prepareRead(this: void, current: typeof validation) {
      if (
        current &&
        identity?.key.startsWith("file:") &&
        (`file:${current.validation.identity}` !== identity.key ||
          current.validation.birthtime !== identity.birthtime)
      ) {
        throw new Error("Session entry read changed its captured physical owner");
      }
      validation ??= current;
      if (prepared || !identity) {
        return;
      }
      // An absent source binds the file created by the writer ahead of its FIFO turn.
      if (!options.inspection && identity.birthtime === undefined) {
        identity = validation
          ? validationIdentity(validation)
          : await readDatabasePathIdentity(database.path);
        if (selected) {
          selected.identity = identity;
        }
      }
      options.prepareSource?.(database, identity);
      prepared = true;
    },
  };
}

export function captureSessionEntryReadSource(
  database: Pick<MindCoreAgentDatabase, "agentId" | "db" | "path">,
  expectedIdentity: DatabasePathIdentity | undefined,
  unavailableMessage = "Session entry read requires its current durable owner",
) {
  if (expectedIdentity) {
    assertMindCoreAgentDatabaseIdentity(database, expectedIdentity);
  }
  const identity = readMindCoreAgentDatabaseIdentity(database);
  if (typeof identity.identity !== "string" || !isMindCoreAgentDatabasePathCurrent(database)) {
    throw new Error(unavailableMessage);
  }
  return {
    agentId: database.agentId,
    path: database.path,
    databaseIdentity: identity.identity,
    databaseBirthtime: identity.birthtime,
  };
}

export function assertCapturedSessionEntryReadSource(
  source: CapturedSessionEntryReadSource,
  database?: Pick<MindCoreAgentDatabase, "agentId" | "path" | "db">,
): void {
  if (typeof source.databaseIdentity === "string" && (!database || database.path !== source.path)) {
    assertExistingDatabaseIdentity(
      source.path,
      `file:${source.databaseIdentity}`,
      source.databaseBirthtime,
    );
  }
  if (!database) {
    if (typeof source.databaseIdentity === "symbol") {
      throw new Error("Captured session database is no longer open");
    }
    return;
  }
  const physical = readMindCoreAgentDatabaseIdentity(database);
  if (
    database.agentId !== source.agentId ||
    physical.identity !== source.databaseIdentity ||
    physical.birthtime !== source.databaseBirthtime ||
    !isMindCoreAgentDatabasePathCurrent(database)
  ) {
    throw new Error("Captured session database changed before read");
  }
}
