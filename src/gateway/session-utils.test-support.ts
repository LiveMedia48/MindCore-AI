import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach } from "vitest";
import { createTempDirTracker } from "../../test/helpers/temp-dir.js";
import { replaceSessionEntrySync } from "../config/sessions/session-accessor.js";
import type { InternalSessionEntry, SessionEntry } from "../config/sessions/types.js";
import type { MindCoreConfig } from "../config/types.mindcore.js";
import {
  closeMindCoreAgentDatabasesAsync,
  closeMindCoreAgentDatabasesForTest,
} from "../state/mindcore-agent-db.js";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
} from "../state/mindcore-state-db.js";
import { withStateDirEnv as withRawStateDirEnv } from "../test-helpers/state-dir-env.js";

export function makeSession(sessionId: string, fields: Partial<InternalSessionEntry> = {}) {
  return { sessionId, updatedAt: 1, ...fields };
}

export function storeConfig(
  store: string,
  entries: NonNullable<MindCoreConfig["agents"]>["entries"] = { main: {} },
): MindCoreConfig {
  return { session: { mainKey: "main", store }, agents: { entries } };
}

export const agentStore = (root: string, agentId = "{agentId}") =>
  path.join(root, "agents", agentId, "sessions", "sessions.json");

export function seedDeletedMainStores(stateDir: string, mainKey = "main") {
  const deletedStorePath = agentStore(stateDir, "main");
  const liveStorePath = agentStore(stateDir, "ops");
  for (const storePath of [liveStorePath, deletedStorePath]) {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
  }
  seedSessionEntries(liveStorePath, {
    [`agent:ops:${mainKey}`]: makeSession("sess-live-default", { updatedAt: 10 }),
  });
  seedSessionEntries(deletedStorePath, {
    "agent:main:main": makeSession("sess-deleted-main", { updatedAt: 20 }),
  });
  return { deletedStorePath, storeTemplate: agentStore(stateDir) };
}

export async function closeSessionSqliteDatabasesForTest(): Promise<void> {
  await closeMindCoreAgentDatabasesAsync();
  closeMindCoreAgentDatabasesForTest();
  await closeMindCoreStateDatabaseAsync();
  closeMindCoreStateDatabaseForTest();
}

export async function withStateDirEnv<T>(
  prefix: string,
  fn: (ctx: { tempRoot: string; stateDir: string }) => Promise<T>,
): Promise<T> {
  return withRawStateDirEnv(prefix, async (ctx) => {
    try {
      return await fn(ctx);
    } finally {
      await closeSessionSqliteDatabasesForTest();
    }
  });
}

export function useSessionStoreFixture(prefix: string): () => string {
  const tempDirs = createTempDirTracker();
  let storePath: string;
  beforeEach(() => {
    storePath = path.join(tempDirs.make(prefix), "sessions.json");
  });
  afterEach(async () => {
    await closeSessionSqliteDatabasesForTest();
    tempDirs.cleanup();
  });
  return () => storePath;
}

export function seedSessionEntries(storePath: string, entries: Record<string, SessionEntry>): void {
  for (const [sessionKey, entry] of Object.entries(entries)) {
    replaceSessionEntrySync({ sessionKey, storePath }, entry);
  }
}

export function createSingleAgentAvatarConfig(workspace: string): MindCoreConfig {
  const main = { workspace, identity: { avatar: "avatar-link.png" } };
  return { session: { mainKey: "main" }, agents: { entries: { main } } };
}

export function createModelDefaultsConfig(params: {
  primary: string;
  models?: Record<string, { agentRuntime?: { id: string } }>;
  agentRuntime?: { id: string };
}): MindCoreConfig {
  const { primary, models, agentRuntime } = params;
  const overrides = agentRuntime ? { [primary]: { agentRuntime } } : {};
  return { agents: { defaults: { model: { primary }, models: { ...models, ...overrides } } } };
}
