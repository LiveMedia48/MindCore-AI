import { getEnvironmentData } from "node:worker_threads";
import { Client } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../test/helpers/temp-dir.js";
import type { MindCoreConfig } from "../../config/types.mindcore.js";
import { runDatabasePortTask } from "./port-command.worker.js";
import { readPostgresPortCapabilities } from "./postgres-port-capabilities.js";
import { workboardPortProvider } from "./workboard-port.js";

const configured = getEnvironmentData("mindcore.test.workboard.connection");
const connection = typeof configured === "string" ? configured : undefined;
const tempDirs = useAutoCleanupTempDirTracker(afterEach);
afterEach(() => vi.unstubAllEnvs());
function preflight(postgres: NonNullable<MindCoreConfig["database"]>["postgres"]) {
  const config: MindCoreConfig = { database: { engine: "postgres", postgres } };
  return runDatabasePortTask(
    { operation: "preflight", probe: false, config },
    { assertCurrent() {} },
  );
}

it.each([
  { version: 150000, encoding: "UTF8", client_encoding: "UTF8" },
  { version: 170000, encoding: "LATIN1", client_encoding: "UTF8" },
  { version: 170000, encoding: "UTF8", client_encoding: "LATIN1" },
])("rejects incompatible PostgreSQL capabilities %j at the query boundary", async (facts) => {
  const client = Object.assign(new Client({ host: "127.0.0.1", port: 1 }), {
    query: vi.fn(async () => ({ rows: [facts] })),
  });
  await expect(
    readPostgresPortCapabilities(client, await workboardPortProvider.loadDescriptor()),
  ).rejects.toThrow("required PostgreSQL >=16 and UTF8 server/client");
});

it("redacts unresolved connection SecretRefs", async () => {
  const id = "MINDCORE_PORT_TEST_UNRESOLVED_CONNECTION";
  const secret = { source: "env" as const, provider: "default", id };
  const result = preflight({ connection: secret });
  await expect(result).rejects.toThrow("preflight:");
  await expect(result).rejects.not.toThrow(id);
});

it.skipIf(!connection)(
  "preflights PostgreSQL while optional plugin artifacts are absent",
  async () => {
    const empty = tempDirs.make("port-preflight-empty-bundled-");
    vi.stubEnv("MINDCORE_BUNDLED_PLUGINS_DIR", empty);
    vi.stubEnv("MINDCORE_TEST_TRUST_BUNDLED_PLUGINS_DIR", "1");
    await preflight({ connection: connection! });
  },
);
