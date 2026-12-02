import { execFileSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { listMindCoreRegisteredAgentDatabases } from "../src/state/mindcore-agent-db-registry-listing.js";
import { closeMindCoreStateDatabaseByPath } from "../src/state/mindcore-state-db-cache.js";
import { openMindCoreStateDatabase } from "../src/state/mindcore-state-db.js";
import { resolveMindCoreStateSqlitePath } from "../src/state/mindcore-state-db.paths.js";
import { captureFullEnv, setTestEnvValue, withPathResolutionEnv } from "../src/test-utils/env.js";
import { cleanupTempDirs, makeTempDir } from "./helpers/temp-dir.js";
import { installTestEnv } from "./test-env.js";

const require = createRequire(import.meta.url);
const pathsModule = path.resolve(import.meta.dirname, "../src/state/mindcore-state-db.paths.ts");
const tempDirs = new Set<string>();
const cleanups: Array<() => void> = [];
let sandbox: string;
const homeScope = () => [process.env.HOME, process.env.MINDCORE_TEST_HOME];

function installOwnedEnv() {
  const testEnv = installTestEnv({ mode: "hermetic" });
  const databasePath = resolveMindCoreStateSqlitePath();
  cleanups.push(() => {
    // Callers close their handles before the environment removes its filesystem tree.
    closeMindCoreStateDatabaseByPath(databasePath);
    testEnv.cleanup();
  });
  return { ...testEnv, databasePath };
}

beforeEach(() => {
  const snapshot = captureFullEnv();
  cleanups.push(() => snapshot.restore());
  sandbox = makeTempDir(tempDirs, "mindcore-test-state-lifetime-");
  vi.spyOn(os, "tmpdir").mockReturnValue(sandbox);
  setTestEnvValue("VITEST_WORKER_ID", "7");
});

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
  vi.restoreAllMocks();
  cleanupTempDirs(tempDirs);
});

it("does not reuse a legacy database in a recycled PID namespace", () => {
  const legacyPath = path.join(
    sandbox,
    `mindcore-test-state/${process.pid}-7/state/mindcore.sqlite`,
  );
  fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
  const legacy = new DatabaseSync(legacyPath);
  legacy.exec("PRAGMA user_version = 9; CREATE TABLE agent_databases (agent_id TEXT PRIMARY KEY)");
  legacy.close();
  const legacyBytes = fs.readFileSync(legacyPath);
  const testEnv = installOwnedEnv();
  expect(listMindCoreRegisteredAgentDatabases()).toEqual([]);
  const database = openMindCoreStateDatabase();
  expect(database.path).toBe(path.join(testEnv.tempHome, ".mindcore", "state", "mindcore.sqlite"));

  cleanups.pop()?.();
  expect(fs.existsSync(testEnv.tempHome)).toBe(false);
  expect(fs.existsSync(database.path)).toBe(false);
  expect(fs.readFileSync(legacyPath)).toEqual(legacyBytes);
});

it("owns distinct nested and subsequent generations and restores the caller's state", () => {
  const callerState = path.join(sandbox, "caller-state");
  fs.mkdirSync(callerState);
  fs.writeFileSync(path.join(callerState, "keep"), "caller-owned");
  setTestEnvValue("MINDCORE_STATE_DIR", callerState);
  const callerHome = homeScope();
  const outer = installOwnedEnv();
  const outerDatabase = openMindCoreStateDatabase();
  expect(resolveMindCoreStateSqlitePath()).toBe(outer.databasePath);
  expect(openMindCoreStateDatabase()).toBe(outerDatabase);
  const nestedHome = makeTempDir(tempDirs, "nested-home-", sandbox);
  withPathResolutionEnv(nestedHome, {}, () => {
    expect(resolveMindCoreStateSqlitePath()).toBe(
      path.join(nestedHome, ".mindcore", "state", "mindcore.sqlite"),
    );
  });
  expect(resolveMindCoreStateSqlitePath()).toBe(outer.databasePath);

  const inner = installOwnedEnv();
  expect(inner.databasePath).not.toBe(outer.databasePath);
  expect(openMindCoreStateDatabase().path).toBe(inner.databasePath);
  cleanups.pop()?.();
  expect(fs.existsSync(inner.tempHome)).toBe(false);
  expect(fs.existsSync(inner.databasePath)).toBe(false);
  expect(homeScope()).toEqual([outer.tempHome, outer.tempHome]);
  expect(openMindCoreStateDatabase()).toBe(outerDatabase);

  cleanups.pop()?.();
  expect(fs.existsSync(outer.databasePath)).toBe(false);
  expect(homeScope()).toEqual(callerHome);
  expect(process.env.MINDCORE_STATE_DIR).toBe(callerState);
  const next = installOwnedEnv();
  expect([outer.databasePath, inner.databasePath]).not.toContain(next.databasePath);
  expect(fs.readFileSync(path.join(callerState, "keep"), "utf8")).toBe("caller-owned");
});

it("shares the owned path across module reloads, inherited workers, and subprocesses", async () => {
  const testEnv = installOwnedEnv();
  const freshPaths = await vi.importActual<
    typeof import("../src/state/mindcore-state-db.paths.js")
  >("../src/state/mindcore-state-db.paths.js?lifetime");
  expect(freshPaths.resolveMindCoreStateSqlitePath()).toBe(testEnv.databasePath);
  const source = `
      import { resolveMindCoreStateSqlitePath } from ${JSON.stringify(pathToFileURL(pathsModule).href)};
      process.stdout.write(resolveMindCoreStateSqlitePath());
    `;
  const childPath = execFileSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", source],
    { env: { ...process.env }, encoding: "utf8" },
  );
  expect(childPath).toBe(testEnv.databasePath);

  const worker = new Worker(
    `require(${JSON.stringify(require.resolve("tsx/cjs"))});
       const { parentPort } = require("node:worker_threads");
       const { resolveMindCoreStateSqlitePath } = require(${JSON.stringify(pathsModule)});
       parentPort.postMessage(resolveMindCoreStateSqlitePath());`,
    { eval: true, execArgv: [], env: { ...process.env, VITEST_WORKER_ID: "8" } },
  );
  try {
    expect(await once(worker, "message")).toEqual([testEnv.databasePath]);
  } finally {
    await worker.terminate();
  }
});
