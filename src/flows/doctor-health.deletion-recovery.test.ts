import "./doctor-health.test-support.js";
import fs from "node:fs";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { prepareDoctorDatabasePreflight } from "../commands/doctor-database-preflight.js";
import * as nocow from "../commands/doctor-sqlite-nocow.js";
import type { MindCoreConfig } from "../config/types.mindcore.js";
import { openNodeSqliteDatabase } from "../infra/node-sqlite.js";
import {
  createEvent,
  createLegacyDatabaseFixture,
} from "../infra/state-migrations.media-persistence.test-support.js";
import { readAgentDeletionRecoveryHolds } from "../state/agent-deletion-journal-recovery.kernel.js";
import { MINDCORE_AGENT_SCHEMA_VERSION } from "../state/mindcore-agent-db-contract.js";
import { closeMindCoreAgentDatabasesAsync } from "../state/mindcore-agent-db-lifecycle.js";
import { unregisterMindCoreAgentDatabase } from "../state/mindcore-agent-db-registry.js";
import { openMindCoreAgentDatabase } from "../state/mindcore-agent-db.js";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
  openMindCoreStateDatabase,
  runMindCoreStateWriteTransaction,
} from "../state/mindcore-state-db.js";
import { beginAgentDeletionJournal } from "../test-utils/agent-deletion-journal.js";
import { withMindCoreTestState } from "../test-utils/mindcore-test-state.js";
import { runDoctorHealthFlow } from "./doctor-health.js";

const { mocks, createDoctorRuntime, createDoctorConfig } =
  await import("./doctor-health.test-support.js");
const repairOptions = { repair: true, nonInteractive: true };
function execState(sql: string, env: NodeJS.ProcessEnv) {
  runMindCoreStateWriteTransaction((database) => database.db.exec(sql), { env });
}

it("refreshes supplied missing-history discovery after maintenance admits a newer configured store", async () => {
  await withMindCoreTestState({ scenario: "minimal" }, async (state) => {
    const before: MindCoreConfig = { agents: { entries: { main: {} } } };
    await state.writeConfig(before);
    const legacy = { env: state.env, eventsBySession: {}, schemaVersion: 19 };
    const mainPath = createLegacyDatabaseFixture(legacy);
    const lateDir = state.path("external-agent");
    const latePath = createLegacyDatabaseFixture({
      agentId: "late",
      ...legacy,
      path: path.join(lateDir, "mindcore-agent.sqlite"),
    });
    unregisterMindCoreAgentDatabase({ agentId: "late", path: latePath, env: state.env });
    execState("DROP TABLE agent_deletion_journal", state.env);
    closeMindCoreStateDatabaseForTest();
    const prepared = await prepareDoctorDatabasePreflight({ cfg: before });
    const targets = prepared.agentDatabaseMigrationDiscovery?.discovery.unverifiedTargets;
    expect(targets?.map((target) => target.path)).toEqual([mainPath]);

    const after: MindCoreConfig = {
      agents: { ownership: "explicit", entries: { main: {}, late: { agentDir: lateDir } } },
    };
    await state.writeConfig(after);
    mocks.config.mockReturnValue(after);
    fs.writeFileSync(state.path("package.json"), '{"name":"mindcore"}');
    mocks.packageRoot.mockReturnValue(state.root);
    mocks.runContributions.mockReset();
    mocks.emulateNativeInstall = false;
    const configFlow = await import("../commands/doctor-config-flow.js");
    const loadConfig = vi.spyOn(configFlow, "loadAndMaybeMigrateDoctorConfig");
    const runtime = createDoctorRuntime();
    try {
      await runDoctorHealthFlow(runtime, repairOptions, undefined, prepared);
      expect(runtime.exit).not.toHaveBeenCalled();
      expect(loadConfig).toHaveBeenCalledOnce();
      expect(
        loadConfig.mock.calls[0]?.[0].agentDatabaseMigrationDiscovery?.discovery.targets
          .map(({ agentId, path: databasePath, source }) => ({
            agentId,
            path: databasePath,
            source,
          }))
          .toSorted((left, right) => left.agentId.localeCompare(right.agentId)),
      ).toEqual([
        { agentId: "late", path: latePath, source: "configured" },
        { agentId: "main", path: mainPath, source: "configured" },
      ]);
      for (const [agentId, pathname] of Object.entries({ main: mainPath, late: latePath })) {
        using database = openNodeSqliteDatabase(pathname, { readOnly: true });
        expect(database.prepare("PRAGMA user_version").get()?.user_version).toBe(
          MINDCORE_AGENT_SCHEMA_VERSION,
        );
        expect(
          database.prepare("SELECT * FROM schema_meta WHERE meta_key = 'primary'").get(),
        ).toMatchObject({
          role: "agent",
          agent_id: agentId,
          schema_version: MINDCORE_AGENT_SCHEMA_VERSION,
        });
      }
    } finally {
      loadConfig.mockRestore();
      mocks.emulateNativeInstall = true;
      closeMindCoreStateDatabaseForTest();
    }
  });
});

it("keeps a newly quarantined pending deletion out of update reclamation", async () => {
  await withMindCoreTestState(
    { scenario: "external-service", env: { MINDCORE_UPDATE_IN_PROGRESS: "1" } },
    async (state) => {
      const cfg = createDoctorConfig(state);
      await state.writeConfig(cfg);
      const agentPath = openMindCoreAgentDatabase({ agentId: "main", env: state.env }).path;
      await closeMindCoreAgentDatabasesAsync(state.stateDir);
      await closeMindCoreStateDatabaseAsync();
      {
        using agent = openNodeSqliteDatabase(agentPath);
        agent.exec("PRAGMA auto_vacuum=NONE; VACUUM;");
        expect(agent.prepare("PRAGMA auto_vacuum").get()?.auto_vacuum).toBe(0);
      }
      beginAgentDeletionJournal(
        {
          agentId: "main",
          operationId: "interrupted-deletion",
          agentDir: path.dirname(agentPath),
          workspaceDir: state.workspaceDir,
          sessionsDir: path.join(state.stateDir, "agents", "main", "sessions"),
          databasePaths: [agentPath],
          deleteFiles: false,
        },
        { env: state.env },
      );
      execState(
        "UPDATE agent_deletion_journal SET cleanup_paths_json = '[' WHERE agent_id = 'main'",
        state.env,
      );
      await closeMindCoreStateDatabaseAsync();
      const bytes = fs.readFileSync(agentPath);
      const inode = fs.statSync(agentPath).ino;
      mocks.config.mockReturnValue(cfg);
      mocks.packageRoot.mockReturnValue(process.cwd());
      mocks.runContributions.mockReset();
      const runtime = createDoctorRuntime();

      await runDoctorHealthFlow(runtime, repairOptions);

      expect(runtime.exit).not.toHaveBeenCalled();
      expect(readAgentDeletionRecoveryHolds(openMindCoreStateDatabase({ env: state.env }))).toEqual(
        [{ agentId: "main", path: agentPath }],
      );
      expect(runtime.log.mock.calls.flat().join("\n")).toContain(agentPath);
      expect(fs.readFileSync(agentPath)).toEqual(bytes);
      expect(fs.statSync(agentPath).ino).toBe(inode);
    },
  );
});

it("retries deferred missing-history ownership once config flow saves the migrated roster", async () => {
  await withMindCoreTestState({ scenario: "minimal" }, async (state) => {
    const event = createEvent({
      id: "kept",
      parentId: null,
      timestamp: 1000,
      message: { role: "user", content: "kept" },
    });
    const mainPath = createLegacyDatabaseFixture({
      env: state.env,
      eventsBySession: { kept: [event] },
      schemaVersion: 19,
    });
    execState("DROP TABLE agent_deletion_journal", state.env);
    closeMindCoreStateDatabaseForTest();
    // The legacy roster is invalid until Doctor's own config flow saves its migration.
    await state.writeConfig({ agents: { list: [{ id: "main", default: true }] } });
    const after: MindCoreConfig = { agents: { entries: { main: {} } } };
    mocks.config.mockReturnValue(after);
    fs.writeFileSync(state.path("package.json"), '{"name":"mindcore"}');
    mocks.packageRoot.mockReturnValue(state.root);
    mocks.runContributions.mockReset();
    mocks.emulateNativeInstall = false;
    const configFlow = await import("../commands/doctor-config-flow.js");
    const migrateConfig = configFlow.loadAndMaybeMigrateDoctorConfig;
    const loadConfig = vi
      .spyOn(configFlow, "loadAndMaybeMigrateDoctorConfig")
      .mockImplementation(async (params) => {
        await state.writeConfig(after);
        return await migrateConfig(params);
      });
    const inspectNoCow = vi.spyOn(nocow, "inspectDoctorSqliteNoCow");
    const runtime = createDoctorRuntime();
    try {
      await runDoctorHealthFlow(runtime, repairOptions);

      expect(runtime.exit).not.toHaveBeenCalled();
      const output = runtime.log.mock.calls.flat().join("\n");
      expect(output).toContain("Reconstructed the missing agent deletion journal");
      expect(output).not.toContain("ownership configuration could not be verified");
      expect(readAgentDeletionRecoveryHolds(openMindCoreStateDatabase({ env: state.env }))).toEqual(
        [],
      );
      {
        using database = openNodeSqliteDatabase(mainPath, { readOnly: true });
        expect(database.prepare("PRAGMA user_version").get()?.user_version).toBe(
          MINDCORE_AGENT_SCHEMA_VERSION,
        );
      }
      // The restored store was unverified when the deferred pass inspected NOCOW.
      expect(inspectNoCow.mock.calls.flatMap(([paths]) => paths)).toContain(mainPath);
    } finally {
      loadConfig.mockRestore();
      inspectNoCow.mockRestore();
      mocks.emulateNativeInstall = true;
      closeMindCoreStateDatabaseForTest();
    }
  });
});
