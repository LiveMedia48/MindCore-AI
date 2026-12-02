import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../test/helpers/temp-dir.js";
import { registerConfigWriteListener } from "../../config/io.js";
import {
  resetConfigRuntimeState,
  setRuntimeConfigSnapshot,
} from "../../config/runtime-snapshot.js";
import type { GatewayOperatorRolesConfig } from "../../config/types.gateway.js";
import type { MindCoreConfig } from "../../config/types.js";
import { closeMindCoreStateDatabaseAsync } from "../../state/mindcore-state-db.js";
import { MEMBER_ROLE_PRESETS as presets } from "./member-role-presets.test-support.js";
import { createMindCoreIdService } from "./service.js";

const tempDirs = useAutoCleanupTempDirTracker(afterEach);
const cleanup: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const stop of cleanup.splice(0).toReversed()) {
    await stop();
  }
  await closeMindCoreStateDatabaseAsync();
  resetConfigRuntimeState();
  vi.unstubAllEnvs();
});

async function fixture(initial: MindCoreConfig) {
  const stateDir = tempDirs.make("mindcore-id-role-presets-");
  const configPath = path.join(stateDir, "mindcore.json");
  vi.stubEnv("MINDCORE_STATE_DIR", stateDir);
  vi.stubEnv("MINDCORE_CONFIG_PATH", configPath);
  let config = initial;
  await fs.writeFile(configPath, JSON.stringify(config));
  setRuntimeConfigSnapshot(config, config);
  const log = { info: vi.fn(), warn: vi.fn() };
  const service = createMindCoreIdService({
    getConfig: () => config.gateway?.mindcoreId,
    getStateDir: () => stateDir,
    getGatewayServer: () => undefined,
    log,
  });
  cleanup.push(() => service.stop());
  return {
    service,
    log,
    configPath,
    read: async (): Promise<MindCoreConfig> => JSON.parse(await fs.readFile(configPath, "utf8")),
    setRuntime(next: MindCoreConfig) {
      config = next;
      setRuntimeConfigSnapshot(config, config);
    },
    async save(next: MindCoreConfig) {
      await fs.writeFile(configPath, JSON.stringify(next));
      this.setRuntime(next);
    },
  };
}

describe("MindCore ID member role preset activation", () => {
  it.each([true, false])("seeds missing presets (enabled at startup: %s)", async (enabled) => {
    const f = await fixture({ gateway: { mindcoreId: { enabled } } });
    if (!enabled) {
      await f.service.reconcileRuntimePolicy();
      expect((await f.read()).gateway?.roles).toBeUndefined();
      await f.save({ gateway: { mindcoreId: { enabled: true } } });
    }
    await f.service.reconcileRuntimePolicy();
    expect((await f.read()).gateway?.roles).toEqual({ definitions: presets });
    expect(f.log.warn).not.toHaveBeenCalled();
  });

  it("preserves edited presets, custom roles, default and assignments; skips no-op writes", async () => {
    const roles: GatewayOperatorRolesConfig = {
      default: "custom",
      assignments: { byGithubLogin: { maintainer: "custom" } },
      definitions: {
        operator: { ...presets.viewer },
        guest: { ...presets.operator },
        custom: { sessions: { others: "none" }, agents: "*", scopes: ["operator.admin"] },
      },
    };
    const f = await fixture({ gateway: { mindcoreId: { enabled: true }, roles } });
    await f.service.reconcileRuntimePolicy();
    expect((await f.read()).gateway?.roles).toEqual({
      ...roles,
      definitions: { ...roles.definitions, admin: presets.admin, viewer: presets.viewer },
    });
    const seeded = await f.read();
    await f.save({ ...seeded, gateway: { ...seeded.gateway, mindcoreId: { enabled: false } } });
    await f.service.reconcileRuntimePolicy();
    await f.save(seeded);
    const before = await fs.readFile(f.configPath, "utf8");
    await f.service.reconcileRuntimePolicy();
    expect(await fs.readFile(f.configPath, "utf8")).toBe(before);
  });

  it("does not restore deleted presets on ordinary reloads, but seeds on reactivation", async () => {
    const f = await fixture({ gateway: { mindcoreId: { enabled: true } } });
    await f.service.reconcileRuntimePolicy();
    const edited: MindCoreConfig = {
      gateway: {
        mindcoreId: { enabled: true },
        roles: { definitions: { operator: { ...presets.viewer } } },
      },
    };
    await f.save(edited);
    await f.service.reconcileRuntimePolicy();
    await f.service.reconcileRuntimePolicy();
    expect((await f.read()).gateway?.roles).toEqual(edited.gateway?.roles);
    await f.save({ gateway: { ...edited.gateway, mindcoreId: { enabled: false } } });
    await f.service.reconcileRuntimePolicy();
    await f.save(edited);
    await f.service.reconcileRuntimePolicy();
    expect((await f.read()).gateway?.roles?.definitions.viewer).toEqual(presets.viewer);
    expect((await f.read()).gateway?.roles?.definitions.guest).toEqual(presets.guest);
  });

  it("does not write with MindCore ID off or after the service stops", async () => {
    const f = await fixture({ gateway: { mindcoreId: { enabled: false } } });
    const before = await fs.readFile(f.configPath, "utf8");
    await f.service.reconcileRuntimePolicy();
    expect(await fs.readFile(f.configPath, "utf8")).toBe(before);
    await f.service.stop();
    await f.save({ gateway: { mindcoreId: { enabled: true } } });
    await f.service.reconcileRuntimePolicy();
    expect((await f.read()).gateway?.roles).toBeUndefined();
  });

  it("shows a failed preset write without refusing owners or retrying ordinary reloads", async () => {
    const f = await fixture({ gateway: { mindcoreId: { enabled: true } } });
    const preflight = vi.fn(async () => {
      throw new Error("preset write refused");
    });
    cleanup.push(
      registerConfigWriteListener(() => {}, {
        ownsRuntimeActivationFor: f.configPath,
        preCommitRuntimePreflight: preflight,
      }),
    );
    await f.service.reconcileRuntimePolicy();
    expect(f.service.status()).toMatchObject({
      state: "failed",
      reason: expect.stringContaining("preset write refused"),
    });
    expect(f.log.warn).toHaveBeenCalledWith(expect.stringContaining("preset write refused"));
    expect((await f.read()).gateway?.roles).toBeUndefined();
    expect(await f.service.isOwnerClient("local_operator", undefined)).toBe(true);
    await f.service.reconcileRuntimePolicy();
    expect(preflight).toHaveBeenCalledOnce();
    await f.save({ gateway: { mindcoreId: { enabled: false } } });
    await f.service.reconcileRuntimePolicy();
    expect(f.service.status()).toEqual({ state: "off" });
  });

  it("publishes through managed config IO without awaiting its recursive reconcile", async () => {
    const f = await fixture({ gateway: { mindcoreId: { enabled: true } } });
    let recursive: Promise<void> | undefined;
    const writes = vi.fn(
      (event: Parameters<Parameters<typeof registerConfigWriteListener>[0]>[0]) => {
        f.setRuntime(event.runtimeConfig);
        recursive = f.service.reconcileRuntimePolicy();
      },
    );
    cleanup.push(
      registerConfigWriteListener(writes, {
        ownsRuntimeActivationFor: f.configPath,
        preCommitRuntimePreflight: async (config) => ({
          runtimeConfig: config,
          compareConfig: config,
        }),
      }),
    );
    await f.service.reconcileRuntimePolicy();
    await recursive;
    expect(writes).toHaveBeenCalledOnce();
    expect((await f.read()).gateway?.roles).toEqual({ definitions: presets });
    expect(f.log.warn).not.toHaveBeenCalled();
  });
});

it.each([false, true])(
  "warns once without rewriting hand-enabled Access-blocked config (read-only=%s)",
  async (readOnly) => {
    const f = await fixture({
      plugins: { allow: ["browser"] },
      gateway: { mindcoreId: { enabled: false } },
    });
    await f.service.reconcileRuntimePolicy();
    await f.save({ plugins: { allow: ["browser"] }, gateway: { mindcoreId: { enabled: true } } });
    const before = await fs.readFile(f.configPath, "utf8");
    if (readOnly) {
      vi.stubEnv("MINDCORE_CONFIG_READONLY", "1");
    }
    await f.service.reconcileRuntimePolicy();
    await f.service.reconcileRuntimePolicy();
    expect(await fs.readFile(f.configPath, "utf8")).toBe(before);
    expect(f.log.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/Access page stays off.*plugins.allow.*doctor/),
    );
  },
);

it("finishes role activation after Doctor unblocks Access without an off/on cycle", async () => {
  const f = await fixture({
    plugins: { allow: ["browser"] },
    gateway: { mindcoreId: { enabled: true } },
  });
  await f.service.reconcileRuntimePolicy();
  expect((await f.read()).gateway?.roles).toBeUndefined();
  await f.save({
    plugins: { allow: ["browser", "mindcore-id-access"] },
    gateway: { mindcoreId: { enabled: true } },
  });
  await f.service.reconcileRuntimePolicy();
  expect((await f.read()).gateway?.roles).toEqual({ definitions: presets });
});
