import { lstat } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createQaGatewaySetupHarness } from "./gateway-child-setup.test-support.js";

const setup = createQaGatewaySetupHarness();
afterEach(() => setup.cleanup());

describe("QA child service identity", () => {
  it.skipIf(process.platform === "win32")("creates private state, home and XDG roots", async () => {
    const { tempRoot } = await setup.prepare();
    for (const name of ["state", "home", "xdg-config", "xdg-data", "xdg-cache"]) {
      expect((await lstat(path.join(tempRoot, name))).mode & 0o777, name).toBe(0o700);
    }
  });

  it("keeps cron suppression under the child's runtime controls", async () => {
    expect(
      (await setup.prepare({}, { MINDCORE_SKIP_CRON: "1" })).env.MINDCORE_SKIP_CRON,
    ).toBeUndefined();
    expect(
      (
        await setup.prepare(
          {
            runtimeEnvPatch: { MINDCORE_SKIP_CRON: "1" },
          },
          { MINDCORE_SKIP_CRON: "1" },
        )
      ).env.MINDCORE_SKIP_CRON,
    ).toBe("1");
  });

  it.each(["parent", "runtime patch"])(
    "keeps %s supervision out of QA-owned children",
    async (source) => {
      const supervisorEnv = {
        MINDCORE_SUPERVISOR_MODE: "external",
        MINDCORE_LAUNCHD_LABEL: "ai.mindcore.gateway",
        LAUNCH_JOB_LABEL: "ai.mindcore.gateway",
        LAUNCH_JOB_NAME: "ai.mindcore.gateway",
        XPC_SERVICE_NAME: "ai.mindcore.gateway",
        MINDCORE_SYSTEMD_UNIT: "mindcore-gateway.service",
        INVOCATION_ID: "synthetic-parent-invocation",
        SYSTEMD_EXEC_PID: "1234",
        JOURNAL_STREAM: "8:1234",
        MINDCORE_WINDOWS_TASK_NAME: "MindCore Gateway",
        MINDCORE_SERVICE_MARKER: "mindcore",
        MINDCORE_SERVICE_KIND: "gateway",
      };
      const child = await setup.prepare(
        {
          runtimeEnvPatch:
            source === "runtime patch"
              ? { ...supervisorEnv, MINDCORE_PROFILE: "operator" }
              : undefined,
        },
        source === "parent" ? { ...supervisorEnv, MINDCORE_PROFILE: "operator" } : {},
      );
      const { env } = child;

      for (const key of Object.keys(supervisorEnv)) {
        expect(env[key], key).toBeUndefined();
      }
      expect(env.MINDCORE_NO_RESPAWN).toBe("1");
      expect(env.MINDCORE_GATEWAY_HOST_LIFELINE).toBe("stdin");
      expect(env.MINDCORE_PROFILE).toMatch(/^[a-z0-9][a-z0-9_-]{0,63}$/u);
      expect(env.MINDCORE_PROFILE).not.toBe("operator");
      expect(env.MINDCORE_PROFILE).not.toBe("default");
      expect(env.MINDCORE_PROFILE).toBe((await child.prepareAttempt()).env.MINDCORE_PROFILE);
      expect(env.MINDCORE_PROFILE).not.toBe((await setup.prepare()).env.MINDCORE_PROFILE);
      expect(env.MINDCORE_STATE_DIR).toBe(child.stateDir);
      expect(env.MINDCORE_CONFIG_PATH).toBe(child.configPath);
    },
  );
});
