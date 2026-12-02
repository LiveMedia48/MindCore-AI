import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../test/helpers/temp-dir.js";
import { prepareSharedAuthStoreOwnership } from "../agents/auth-profiles/path-resolve.async.js";
import { readAdmittedConfigSnapshot } from "../commands/config-preflight-snapshot.js";
import { createConfigIO } from "../config/io.factory.js";
import type { MindCoreConfig } from "../config/types.mindcore.js";
import { bindFreshClientCredentialStore } from "../infra/client-credential-migration.js";
import { openClientCredentialCustody } from "../infra/client-credential-store.js";
import * as processRole from "../infra/database-engine/admission-scope.js";
import { acquireGatewayLock } from "../infra/gateway-lock.js";
import { runSqliteImmediateTransactionSync } from "../infra/sqlite-transaction.js";
import { withEnvAsync } from "../test-utils/env.js";
import { withMindCoreTestState } from "../test-utils/mindcore-test-state.js";
import { createTrialPending, resolvePrefix, writeTrial } from "../update/store.js";
import { resolveRuntimeServiceBuildId, VERSION } from "../version.js";
import { withLiveStateReads } from "./artifact-preserving-state-reads.js";
import { closeMindCoreAgentDatabasesAsync } from "./mindcore-agent-db-lifecycle.js";
import { MINDCORE_STATE_SCHEMA_VERSION } from "./mindcore-schema-versions.js";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
} from "./mindcore-state-db-cache.js";
import { openMindCoreStateDatabase } from "./mindcore-state-db.js";
import { getMindCoreStatePredecessorSchema } from "./mindcore-state-schema-runtime.js";
import { MINDCORE_STATE_SCHEMA_SQL } from "./mindcore-state-schema.js";
import { upgradeStateOnGatewayStart } from "./state-upgrade-startup.js";
import { upgradeStateDirectory } from "./state-upgrade.js";

const dirs = useAutoCleanupTempDirTracker((cleanup) =>
  afterEach(async () => {
    await closeMindCoreAgentDatabasesAsync();
    await closeMindCoreStateDatabaseAsync();
    closeMindCoreStateDatabaseForTest();
    vi.restoreAllMocks();
    cleanup();
  }),
);

const startupPrimaryConfig: MindCoreConfig = {
  gateway: { mode: "local" },
  plugins: { enabled: false },
  models: {
    providers: {
      "local-fixture": {
        baseUrl: "http://127.0.0.1:9/v1",
        api: "openai-completions",
        models: [
          {
            id: "local",
            name: "Local fixture",
            reasoning: false,
            input: ["text"],
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            contextWindow: 8192,
            maxTokens: 1024,
          },
        ],
      },
    },
  },
};

it("keeps unrelated legacy repair admissible without implicit-era evidence", async () => {
  await withMindCoreTestState({ label: "boot-primary-independent-repair" }, async (state) => {
    await state.writeConfig({
      ...startupPrimaryConfig,
      agents: { defaults: { utilityModel: "local-fixture/local" } },
      session: { idleMinutes: 45 },
    });
    const lock = await acquireGatewayLock({
      env: state.env,
      role: "sqlite-maintenance",
      allowInTests: true,
    });
    try {
      const result = await lock!.run(() =>
        upgradeStateDirectory({ env: state.env, log: { info() {}, warn() {} } }),
      );
      expect(result.status).not.toBe("refused");
    } finally {
      await lock?.release();
    }
    const saved = JSON.parse(fs.readFileSync(state.configPath, "utf8"));
    expect(saved).toHaveProperty("session.reset.idleMinutes", 45);
    expect(saved.session).not.toHaveProperty("idleMinutes");
  });
});

it.each([
  { version: undefined, appVersion: undefined, pins: false },
  { version: undefined, appVersion: "2026.11.6", pins: true },
  { version: undefined, appVersion: "2026.11.13", pins: false },
  { version: undefined, appVersion: VERSION, pins: false },
  { version: undefined, appVersion: null, pins: false },
  { version: "2026.11.5", appVersion: undefined, pins: true },
  { version: "2026.11.6", appVersion: undefined, pins: true },
  { version: "2026.11.7", appVersion: "2026.11.6", pins: false },
])(
  "preserves a startup primary only with implicit-era evidence: %j",
  async ({ version, appVersion, pins }) => {
    await withMindCoreTestState({ label: "boot-primary-evidence" }, async (state) => {
      await state.writeConfig({ plugins: { enabled: false } });
      if (appVersion !== undefined) {
        const database = openMindCoreStateDatabase({ env: state.env });
        database.db
          .prepare("UPDATE schema_meta SET app_version = ? WHERE meta_key = 'primary'")
          .run(appVersion);
        await closeMindCoreStateDatabaseAsync();
      }
      const authored = JSON.stringify({
        ...startupPrimaryConfig,
        ...(version ? { meta: { lastTouchedVersion: version } } : {}),
      });
      fs.writeFileSync(state.configPath, authored);
      const info = vi.fn();
      const lock = await acquireGatewayLock({
        env: state.env,
        role: "sqlite-maintenance",
        allowInTests: true,
      });
      try {
        const result = await lock!.run(() =>
          upgradeStateDirectory({ env: state.env, log: { info, warn() {} } }),
        );
        expect(result.status).not.toBe("refused");
      } finally {
        await lock?.release();
      }
      const saved = fs.readFileSync(state.configPath, "utf8");
      if (pins) {
        expect(JSON.parse(saved)).toHaveProperty(
          "agents.defaults.model.primary",
          "local-fixture/local",
        );
        if (!version) {
          expect(info).toHaveBeenCalledWith(
            expect.stringMatching(/local-fixture\/local.*unstamped.*2026.11.6.*change/i),
          );
        }
      } else {
        expect(saved).toBe(authored);
        expect(fs.existsSync(`${state.configPath}.bak`)).toBe(false);
      }
    });
  },
);

it.each([false, true])(
  "keeps the primary unset on a second boot (missing app version: %s)",
  async (missingVersion) => {
    await withMindCoreTestState({ label: "boot-primary-restart" }, async (state) => {
      await state.writeConfig(startupPrimaryConfig);
      const authored = fs.readFileSync(state.configPath, "utf8");
      const readSnapshot = async () => ({
        snapshot: await createConfigIO({
          env: state.env,
          configPath: state.configPath,
          observe: false,
          pluginValidation: "core-only",
        }).readConfigFileSnapshot(),
      });
      await readAdmittedConfigSnapshot({ env: state.env, readSnapshot });
      // The first runtime store use bootstraps the database after config admission.
      const database = openMindCoreStateDatabase({ env: state.env });
      if (missingVersion) {
        database.db
          .prepare("UPDATE schema_meta SET app_version = NULL WHERE meta_key = 'primary'")
          .run();
      }
      expect(fs.existsSync(state.statePath("state", "mindcore.sqlite"))).toBe(true);
      expect(fs.readFileSync(state.configPath, "utf8")).toBe(authored);
      await closeMindCoreAgentDatabasesAsync();
      await closeMindCoreStateDatabaseAsync();
      const lock = await acquireGatewayLock({
        env: state.env,
        role: "sqlite-maintenance",
        allowInTests: true,
      });
      try {
        const result = await lock!.run(() =>
          upgradeStateDirectory({ env: state.env, log: { info() {}, warn() {} } }),
        );
        expect(result.status).not.toBe("refused");
      } finally {
        await lock?.release();
      }
      expect(fs.readFileSync(state.configPath, "utf8")).toBe(authored);
    });
  },
);

it("warns which implicit primary needs a writable config and continues startup", async () => {
  await withMindCoreTestState(
    {
      label: "boot-primary-readonly",
      env: { OPENAI_API_KEY: "synthetic-openai-key", MINDCORE_CONFIG_READONLY: "1" },
    },
    async (state) => {
      await state.writeConfig({ plugins: { enabled: false } });
      const database = openMindCoreStateDatabase({ env: state.env });
      database.db
        .prepare("UPDATE schema_meta SET app_version = ? WHERE meta_key = 'primary'")
        .run("2026.11.6");
      await closeMindCoreStateDatabaseAsync();
      const authored = JSON.stringify({ plugins: { enabled: false } });
      fs.writeFileSync(state.configPath, authored);
      const warn = vi.fn();
      const lock = await acquireGatewayLock({
        env: state.env,
        role: "sqlite-maintenance",
        allowInTests: true,
      });
      try {
        const result = await lock!.run(() =>
          upgradeStateDirectory({ env: state.env, log: { info() {}, warn } }),
        );
        expect(result.status).not.toBe("refused");
      } finally {
        await lock?.release();
      }
      expect(fs.readFileSync(state.configPath, "utf8")).toBe(authored);
      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(/read-only.*openai\/gpt-6-astra.*mindcore doctor --fix/),
      );
    },
  );
});

it.each([
  { name: "without a key", apiKey: undefined, layout: "inline", trial: false },
  { name: "with a key", apiKey: "synthetic-provider-key", layout: "inline", trial: false },
  { name: "beside an external config", apiKey: undefined, layout: "external", trial: false },
  { name: "inside the workspace", apiKey: undefined, layout: "workspace", trial: false },
  { name: "with a missing include", apiKey: undefined, layout: "missing", trial: false },
  { name: "during a managed trial", apiKey: undefined, layout: "inline", trial: true },
])(
  "reopens published state after provider config admission $name",
  async ({ apiKey, layout, trial }) => {
    vi.spyOn(processRole, "getDatabaseProcessRole").mockReturnValue("gateway");
    const root = dirs.make("state-upgrade-reader-");
    const stateDir = path.join(root, "state");
    const configDir = layout === "external" ? path.join(root, "config") : stateDir;
    const workspace = path.join(stateDir, "workspace");
    fs.mkdirSync(configDir, { recursive: true });
    fs.mkdirSync(workspace, { recursive: true });
    const env = {
      MINDCORE_STATE_DIR: stateDir,
      MINDCORE_CONFIG_PATH: path.join(configDir, "mindcore.json"),
      MINDCORE_LAUNCHER_IPC: trial ? "1" : undefined,
    };
    const models = {
      providers: { openai: { baseUrl: "https://api.openai.com/v1", apiKey, models: [] } },
    };
    const include = layout === "external" ? "models.json" : "workspace/models.json";
    const includePath = path.join(configDir, include);
    if (layout !== "inline" && layout !== "missing") {
      fs.writeFileSync(includePath, JSON.stringify(models));
    }
    const authored = JSON.stringify({
      gateway: { mode: "local" },
      agents: { defaults: { workspace } },
      models: layout === "inline" ? models : { $include: include },
    });
    fs.writeFileSync(env.MINDCORE_CONFIG_PATH, authored);
    fs.mkdirSync(path.join(stateDir, "state"));
    {
      using db = new DatabaseSync(path.join(stateDir, "state", "mindcore.sqlite"));
      db.exec("PRAGMA journal_mode = WAL");
      db.exec(getMindCoreStatePredecessorSchema(41));
      db.exec(`PRAGMA user_version = 41;
        INSERT INTO schema_meta (meta_key, role, schema_version, created_at, updated_at)
          VALUES ('primary', 'global', 41, 1, 1);
        INSERT INTO config_machine_state VALUES ('state.schema.contentVersion', '41', 1);`);
      db.prepare("INSERT INTO config_machine_state VALUES (?, ?, ?)").run(
        "auth.sharedStore",
        JSON.stringify({ location: "state-db" }),
        1,
      );
    }
    const target = path.join("releases", "startup-release", "mindcore");
    const manifestFile = path.join(resolvePrefix(env), "releases", "startup-release", ".restore");
    if (trial) {
      fs.mkdirSync(path.join(resolvePrefix(env), target), { recursive: true });
      const pending = await createTrialPending(
        {
          runId: "startup-trial",
          target,
          previous: stateDir,
          version: VERSION,
          buildId: resolveRuntimeServiceBuildId() ?? undefined,
        },
        resolvePrefix(env),
      );
      await writeTrial({ ...pending, phase: "trial" }, resolvePrefix(env));
    }

    await withLiveStateReads(async () => {
      if (layout === "missing") {
        await expect(
          upgradeStateOnGatewayStart(env, ({ mode }) => mode === "local"),
        ).rejects.toMatchObject({
          code: 78,
        });
        using original = new DatabaseSync(path.join(stateDir, "state", "mindcore.sqlite"));
        expect(original.prepare("PRAGMA user_version").get()).toEqual({
          user_version: 41,
        });
        expect(fs.readFileSync(env.MINDCORE_CONFIG_PATH, "utf8")).toBe(authored);
        return;
      }
      await upgradeStateOnGatewayStart(env, ({ mode }) => mode === "local");
      expect(fs.readdirSync(stateDir).some((name) => name.startsWith(".upgrade-"))).toBe(false);
      expect(JSON.parse(fs.readFileSync(env.MINDCORE_CONFIG_PATH, "utf8"))).toMatchObject(
        JSON.parse(authored),
      );
      if (layout !== "inline") {
        expect(fs.readFileSync(includePath, "utf8")).toBe(JSON.stringify(models));
      }
      if (trial) {
        const encoded = fs.readFileSync(manifestFile, "utf8");
        const manifest = JSON.parse(encoded);
        expect(manifest.runId).toBe("startup-trial");
        const previous = manifest.files.find(
          (entry: { live: string }) =>
            entry.live === path.join(stateDir, "state", "mindcore.sqlite"),
        ).preimage;
        using original = new DatabaseSync(previous, { readOnly: true });
        expect(original.prepare("PRAGMA user_version").get()?.user_version).toBe(41);
        await upgradeStateOnGatewayStart(env, () => true);
        expect(fs.readFileSync(manifestFile, "utf8")).toBe(encoded);
      } else {
        expect(fs.existsSync(manifestFile)).toBe(false);
      }
      // Startup reopens the published database in WAL mode before preparing secrets.
      using runtime = new DatabaseSync(path.join(stateDir, "state", "mindcore.sqlite"));
      runtime.exec("PRAGMA journal_mode = WAL");
      await expect(prepareSharedAuthStoreOwnership(env)).resolves.toEqual({ location: "state-db" });
    });
  },
);

it.each([true, false])(
  "publishes an empty converged trial plan only for an admitted start (%s)",
  async (admits) => {
    const stateDir = dirs.make("state-upgrade-empty-restore-");
    const env = {
      MINDCORE_STATE_DIR: stateDir,
      MINDCORE_CONFIG_PATH: path.join(stateDir, "mindcore.json"),
      MINDCORE_LAUNCHER_IPC: "1",
    };
    openClientCredentialCustody(env, { createIfMissing: true })?.close();
    fs.writeFileSync(env.MINDCORE_CONFIG_PATH, '{"gateway":{"mode":"local"}}');
    fs.mkdirSync(path.join(stateDir, "state"));
    const file = path.join(stateDir, "state", "mindcore.sqlite");
    {
      using db = new DatabaseSync(file);
      db.exec(MINDCORE_STATE_SCHEMA_SQL);
      db.exec(`PRAGMA user_version = ${MINDCORE_STATE_SCHEMA_VERSION};
        INSERT INTO schema_meta (meta_key, role, schema_version, created_at, updated_at)
          VALUES ('primary', 'global', ${MINDCORE_STATE_SCHEMA_VERSION}, 1, 1);
        INSERT INTO config_machine_state VALUES ('state.schema.contentVersion', '${MINDCORE_STATE_SCHEMA_VERSION}', 1);`);
      runSqliteImmediateTransactionSync(db, () =>
        bindFreshClientCredentialStore(db, { env, path: file }),
      );
    }
    await withEnvAsync({ ...env, MINDCORE_LAUNCHER_IPC: undefined }, () =>
      upgradeStateOnGatewayStart(process.env, () => true),
    );
    await closeMindCoreStateDatabaseAsync();
    const original = fs.readFileSync(file);
    const target = path.join("releases", "empty-release", "mindcore");
    fs.mkdirSync(path.join(resolvePrefix(env), target), { recursive: true });
    const pending = await createTrialPending(
      {
        runId: "empty-trial",
        target,
        previous: stateDir,
        version: VERSION,
        buildId: resolveRuntimeServiceBuildId() ?? undefined,
      },
      resolvePrefix(env),
    );
    await writeTrial({ ...pending, phase: "trial" }, resolvePrefix(env));
    await upgradeStateOnGatewayStart(env, () => admits);
    const manifest = path.join(resolvePrefix(env), "releases", "empty-release", ".restore");
    if (admits) {
      expect(JSON.parse(fs.readFileSync(manifest, "utf8"))).toEqual({
        v: 1,
        runId: "empty-trial",
        files: [],
      });
    } else {
      expect(fs.existsSync(manifest)).toBe(false);
    }
    expect(fs.readFileSync(file)).toEqual(original);
  },
);
