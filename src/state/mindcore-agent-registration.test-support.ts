import { afterEach, expect, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../test/helpers/temp-dir.js";
import { isSessionStoreTopologyChange, sessionChanges } from "../sessions/session-row-changes.js";
import type { MindCoreAgentDatabaseRegistrationCommit } from "./mindcore-agent-db-contract.js";
import * as registryListing from "./mindcore-agent-db-registry-listing.js";
import {
  closeMindCoreAgentDatabasesAsync,
  closeMindCoreAgentDatabasesForTest,
  resolveMindCoreAgentSqlitePath,
} from "./mindcore-agent-db.js";
import {
  captureMindCoreStateDatabaseReadAdmission,
  closeMindCoreStateDatabaseAsync,
} from "./mindcore-state-db-cache.js";
import {
  closeMindCoreStateDatabaseForTest,
  openMindCoreStateDatabase,
} from "./mindcore-state-db.js";

export function useRegistrationFixture(beforeCleanup = () => {}) {
  const subscriptions = new Set<() => void>();
  const tempDirs = useAutoCleanupTempDirTracker((cleanup) =>
    afterEach(async () => {
      beforeCleanup();
      for (const stop of subscriptions) {
        stop();
      }
      subscriptions.clear();
      vi.restoreAllMocks();
      await closeMindCoreAgentDatabasesAsync();
      await closeMindCoreStateDatabaseAsync();
      closeMindCoreAgentDatabasesForTest();
      closeMindCoreStateDatabaseForTest();
      cleanup();
    }),
  );
  function createFixture(
    env = { MINDCORE_STATE_DIR: tempDirs.make("mindcore-registration-commit-") },
  ) {
    const shared = openMindCoreStateDatabase({ env });
    const options = { agentId: "registration-commit", env };
    const target = { ...options, path: resolveMindCoreAgentSqlitePath(options) };
    const admission = captureMindCoreStateDatabaseReadAdmission(shared.path);
    const receipt: MindCoreAgentDatabaseRegistrationCommit = {
      agentId: target.agentId,
      agentPath: target.path,
      stateDatabasePath: shared.path,
      stateDatabaseIdentity: admission.identity.key,
    };
    const registrations = () => registryListing.readRegisteredAgentDatabases({ env }, false);
    const capture = (
      overrides: Partial<
        Parameters<typeof registryListing.captureMindCoreAgentDatabaseRegistration>[0]
      > = {},
    ) =>
      registryListing.captureMindCoreAgentDatabaseRegistration({
        agentId: target.agentId,
        agentPath: target.path,
        admission,
        ...overrides,
      });
    const entries = [expect.objectContaining({ agentId: target.agentId, path: target.path })];
    return { env, shared, target, admission, receipt, registrations, capture, entries };
  }
  function observeStores(database: ReturnType<typeof openMindCoreStateDatabase>) {
    const trace: Array<{ kind: "commit" | "stores"; inTransaction: boolean }> = [];
    const facts: boolean[] = [];
    subscriptions.add(
      sessionChanges.subscribeFacts((change) => {
        if (isSessionStoreTopologyChange(change)) {
          facts.push(registryListing.isMindCoreAgentDatabaseRegistryChange(change));
        }
      }),
    );
    const stop = sessionChanges.subscribe((change) => {
      if (isSessionStoreTopologyChange(change)) {
        trace.push({ kind: "stores", inTransaction: database.db.isTransaction });
      }
    });
    subscriptions.add(stop);
    return { trace, stop, facts };
  }
  return { createFixture, observeStores };
}
