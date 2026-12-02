import path from "node:path";
import {
  resolveSessionTranscriptsDirForAgent,
  type MindCoreConfig,
} from "mindcore/plugin-sdk/memory-core-host-engine-foundation";
import { resetPluginStateStoreForTests } from "mindcore/plugin-sdk/plugin-state-test-runtime";
import { setRuntimeConfigSnapshot } from "mindcore/plugin-sdk/runtime-config-snapshot";
import { patchSessionEntry } from "mindcore/plugin-sdk/session-store-runtime";
import { openMindCoreAgentDatabase } from "mindcore/plugin-sdk/sqlite-runtime";
import { createMindCoreTestState } from "mindcore/plugin-sdk/test-state";
import { configureMemoryCoreDreamingStateForTests } from "./test-helpers.js";

export async function createMemoryForgetFixture(prefix = "mindcore-memory-forget-") {
  const state = await createMindCoreTestState({ prefix, layout: "state-only" });
  const { stateDir, workspaceDir } = state;
  await configureMemoryCoreDreamingStateForTests();
  const cfg: MindCoreConfig = {
    agents: { defaults: { workspace: workspaceDir }, entries: { main: {} } },
  };
  setRuntimeConfigSnapshot(cfg);
  return {
    stateDir,
    workspaceDir,
    cfg,
    cleanup: async () => {
      await state.restoreEnv();
      resetPluginStateStoreForTests();
      await state.cleanup();
    },
  };
}

export async function seedMemoryForgetSession(
  sessionId: string,
  hookSource?: "gmail" | "webhook",
): Promise<void> {
  const sessionKey = `agent:main:${sessionId}`;
  const entry = { sessionId, updatedAt: 1_000 };
  await patchSessionEntry({
    agentId: "main",
    storePath: path.join(resolveSessionTranscriptsDirForAgent("main"), "sessions.json"),
    sessionKey,
    update: () => entry,
    fallbackEntry: entry,
    replaceEntry: true,
    // Retention workers must not race direct schema setup or reclaim fixture sessions.
    skipMaintenance: true,
  });
  if (hookSource) {
    openMindCoreAgentDatabase({ agentId: "main" })
      .db.prepare(
        "UPDATE session_windows SET hook_external_content_source = ? WHERE session_id = ?",
      )
      .run(hookSource, sessionId);
  }
}
