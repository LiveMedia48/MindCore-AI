import fs from "node:fs/promises";
import { expect, vi } from "vitest";
import { captureRuntimeConfigAsyncReader, getRuntimeConfig } from "../../config/config.js";
import type { AgentDefaultsConfig } from "../../config/types.agent-defaults.js";
import { CronService } from "../../cron/service.js";
import { createTestGatewayScheduler } from "../../test-utils/gateway-scheduler-clock.js";
import type { MindCoreTestState } from "../../test-utils/mindcore-test-state.js";
import { createDirectChatContext } from "../server-chat.agent-events.test-helpers.js";

export const deletionGatewayEnv = {
  MINDCORE_TEST_MINIMAL_GATEWAY: "0",
  MINDCORE_DISABLE_BUNDLED_PLUGINS: "1",
  MINDCORE_SKIP_PROVIDERS: "1",
  MINDCORE_SKIP_CHANNELS: "1",
  MINDCORE_SKIP_CRON: "1",
  MINDCORE_SKIP_GMAIL_WATCHER: "1",
  MINDCORE_SKIP_CANVAS_HOST: "1",
  MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
};

export async function configureDeletionAgents(
  state: MindCoreTestState,
  workspace = state.path("doomed"),
  defaults?: Pick<AgentDefaultsConfig, "skipBootstrap">,
) {
  await state.writeConfig({
    agents: {
      ownership: "explicit",
      ...(defaults ? { defaults } : {}),
      entries: { keeper: { workspace: state.workspaceDir }, doomed: { workspace } },
    },
  });
  await captureRuntimeConfigAsyncReader()();
}

export function createDeletionCron(
  state: MindCoreTestState,
  runIsolatedAgentJob: ConstructorParameters<typeof CronService>[0]["runIsolatedAgentJob"] = vi.fn(
    async () => ({ status: "ok" as const }),
  ),
) {
  const scheduler = createTestGatewayScheduler();
  const cron = new CronService({
    scheduler,
    storePath: state.statePath("cron/jobs.json"),
    cronEnabled: false,
    log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    enqueueSystemEvent: vi.fn(),
    runIsolatedAgentJob,
  });
  return {
    scheduler,
    cron,
    context: createDirectChatContext({ cron, getRuntimeConfig }),
    async stop(this: void) {
      cron.stop();
      await cron.waitForIdle();
      await scheduler.stop();
    },
  };
}

export async function expectDeletedStorage(
  state: MindCoreTestState,
  agentId: string,
  workspace: string,
  databasePath: string,
) {
  for (const pathname of [
    workspace,
    state.agentDir(agentId),
    state.sessionsDir(agentId),
    databasePath,
  ]) {
    await expect(fs.stat(pathname)).rejects.toMatchObject({ code: "ENOENT" });
  }
}
