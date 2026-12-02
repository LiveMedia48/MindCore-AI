import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../test/helpers/temp-dir.js";
import { drainSessionStoreWriterQueuesForTest } from "../../config/sessions/store-writer-state.test-support.js";
import type { ReplyOperation } from "../../sessions/session-controller.js";
import { disposeMindCoreAgentDatabaseByPath } from "../../state/mindcore-agent-db-disposal.js";
import {
  closeMindCoreAgentDatabasesAsync,
  isMindCoreAgentDatabaseOpen,
  openMindCoreAgentDatabase,
} from "../../state/mindcore-agent-db.js";
import { createAgentAccountingPersistenceFixture } from "./agent-runner-result-accounting.persistence.test-support.js";

export function createDeliverySuite() {
  const tempDirs = useAutoCleanupTempDirTracker(afterEach);
  const operations: ReplyOperation[] = [];
  let suiteRoot: string;
  let storePath: string;
  let fixtureSequence = 0;
  beforeAll(() => {
    // mindcore-temp-dir: allow suite database root drains before removal
    suiteRoot = fs.mkdtempSync(
      path.join(fs.realpathSync.native(os.tmpdir()), "mindcore-accounting-suite-"),
    );
    storePath = path.join(suiteRoot, "mindcore-agent.sqlite");
    openMindCoreAgentDatabase({ agentId: "main", path: storePath });
  });
  afterAll(async () => {
    await drainSessionStoreWriterQueuesForTest();
    await disposeMindCoreAgentDatabaseByPath(storePath);
    await closeMindCoreAgentDatabasesAsync(suiteRoot);
    expect(isMindCoreAgentDatabaseOpen(storePath)).toBe(false);
    fs.rmSync(suiteRoot, { recursive: true, force: true });
  });
  afterEach(() => {
    for (const operation of operations.splice(0)) {
      operation.complete();
    }
  });
  return {
    get storePath() {
      return storePath;
    },
    createFixture: () =>
      createAgentAccountingPersistenceFixture({
        storePath,
        root: tempDirs.make("mindcore-context-pressure-"),
        fixtureId: ++fixtureSequence,
        registerOperation: (operation) => {
          operations.push(operation);
        },
      }),
    async reopen() {
      await drainSessionStoreWriterQueuesForTest();
      await disposeMindCoreAgentDatabaseByPath(storePath);
      openMindCoreAgentDatabase({ agentId: "main", path: storePath });
    },
  };
}
