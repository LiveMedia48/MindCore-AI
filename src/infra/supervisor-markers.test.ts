import { expect, it } from "vitest";
import { detectGatewayRespawnSupervisor, detectRespawnSupervisor } from "./supervisor-markers.js";

const service = { MINDCORE_SERVICE_MARKER: " mindcore ", MINDCORE_SERVICE_KIND: " gateway " };
const worker = { ...service, MINDCORE_SERVICE_KIND: "worker" };
const foreign = { ...service, MINDCORE_SERVICE_MARKER: "other" };
const macApp = { XPC_SERVICE_NAME: "ai.mindcore.mac" };
type Case = [
  NodeJS.Platform,
  NodeJS.ProcessEnv,
  ReturnType<typeof detectRespawnSupervisor>,
  boolean?,
];

it.each<Case>([
  ["darwin", { MINDCORE_LAUNCHD_LABEL: " ai.mindcore.gateway " }, "launchd"],
  ["darwin", { MINDCORE_LAUNCHD_LABEL: "   " }, null],
  ["darwin", { LAUNCH_JOB_LABEL: "ai.mindcore.gateway" }, "launchd"],
  ["darwin", { XPC_SERVICE_NAME: "ai.mindcore.gateway" }, "launchd"],
  ["darwin", { LAUNCH_JOB_NAME: "ai.mindcore.work", MINDCORE_PROFILE: "work" }, "launchd"],
  ["darwin", { LAUNCH_JOB_LABEL: "ai.mindcore.mac" }, null],
  ["darwin", macApp, null],
  ["linux", service, null],
  ["linux", service, "systemd", true],
  ["linux", worker, null, true],
  ["linux", foreign, null, true],
  ["win32", { MINDCORE_WINDOWS_TASK_NAME: "MindCore Gateway" }, "schtasks"],
  ["win32", service, "schtasks"],
  ["win32", worker, null],
  ["win32", foreign, null],
  ["freebsd", { LAUNCH_JOB_LABEL: "ai.mindcore.gateway" }, null],
])("detects %s supervisor from %j", (platform, env, expected, optIn = false) => {
  expect(
    detectRespawnSupervisor(env, platform, {
      includeLinuxMindCoreGatewayServiceMarker: optIn,
    }),
  ).toBe(expected);
});

it("keeps external ownership separate from native supervisor detection", () => {
  const env = {
    MINDCORE_SUPERVISOR_MODE: "external",
    MINDCORE_LAUNCHD_LABEL: "ai.mindcore.gateway",
  };

  expect(detectGatewayRespawnSupervisor(env, "darwin")).toBe("external");
  expect(detectRespawnSupervisor(env, "darwin")).toBe("launchd");
});
