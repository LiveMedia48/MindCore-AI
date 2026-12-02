import { getMindCoreDatabaseMaintenanceScope } from "./mindcore-state-db-async-lifecycle.js";
import {
  executeExistingMindCoreStateRead,
  getActiveMindCoreStateDatabaseReadSnapshot,
} from "./mindcore-state-db-readonly.js";
import { getExistingMindCoreStateSchemaPath } from "./mindcore-state-db-schema-policy.js";
import type { MindCoreStateDatabaseOptions } from "./mindcore-state-db.js";

const pendingReads = new Map<
  string,
  ReturnType<typeof executeExistingMindCoreStateRead<{ type: "userProfiles.catalog" }>>
>();

/** Share only hydration; catalog consumers keep independent admission, authority, and leases. */
export function readUserProfileCatalogSnapshot(
  options: MindCoreStateDatabaseOptions,
  revision: { identityKey: string; profileRevision: number; bindingRevision: number },
) {
  const key =
    options.env ||
    options.database ||
    getMindCoreDatabaseMaintenanceScope() ||
    getExistingMindCoreStateSchemaPath() ||
    getActiveMindCoreStateDatabaseReadSnapshot(options)
      ? undefined
      : JSON.stringify([revision.identityKey, revision.profileRevision, revision.bindingRevision]);
  let pending = key && pendingReads.get(key);
  if (!pending) {
    pending = executeExistingMindCoreStateRead(
      options,
      { type: "userProfiles.catalog" },
      { current: true },
    ).finally(() => {
      if (key) {
        pendingReads.delete(key);
      }
    });
    if (key) {
      pendingReads.set(key, pending);
    }
  }
  return pending;
}
