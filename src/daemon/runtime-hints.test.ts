// Daemon runtime hint tests cover platform-specific daemon guidance.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPlatformRuntimeLogHints, buildPlatformServiceStartHints } from "./runtime-hints.js";

afterEach(() => vi.unstubAllGlobals());

describe("buildPlatformRuntimeLogHints", () => {
  it("renders launchd log hints on darwin", () => {
    expect(
      buildPlatformRuntimeLogHints({
        platform: "darwin",
        env: {
          HOME: "/Users/test",
          MINDCORE_STATE_DIR: "/tmp/mindcore-state",
          MINDCORE_LOG_PREFIX: "gateway",
        },
        systemdServiceName: "mindcore-gateway",
        windowsTaskName: "MindCore Gateway",
      }),
    ).toEqual([
      "Launchd stdout and stderr (if installed): /Users/test/Library/Logs/mindcore/gateway.log",
      "Restart attempts: /tmp/mindcore-state/logs/gateway-restart.log",
    ]);
  });

  it("renders systemd and windows hints by platform", () => {
    expect(
      buildPlatformRuntimeLogHints({
        platform: "linux",
        env: {
          MINDCORE_STATE_DIR: "/tmp/mindcore-state",
        },
        systemdServiceName: "mindcore-gateway",
        windowsTaskName: "MindCore Gateway",
      }),
    ).toEqual([
      "Logs: journalctl --user -u mindcore-gateway.service -n 200 --no-pager",
      "Restart attempts: /tmp/mindcore-state/logs/gateway-restart.log",
    ]);
    expect(
      buildPlatformRuntimeLogHints({
        platform: "win32",
        env: {
          MINDCORE_STATE_DIR: "/tmp/mindcore-state",
        },
        systemdServiceName: "mindcore-gateway",
        windowsTaskName: "MindCore Gateway",
      }),
    ).toEqual([
      'Logs: schtasks /Query /TN "MindCore Gateway" /V /FO LIST',
      "Restart attempts: /tmp/mindcore-state/logs/gateway-restart.log",
    ]);
  });
});

describe("buildPlatformServiceStartHints", () => {
  it("builds platform-specific service start hints", () => {
    vi.stubGlobal("process", { ...process, platform: "darwin" });
    expect(
      buildPlatformServiceStartHints({
        installHint: "mindcore gateway install",
        startCommand: "mindcore gateway",
        launchAgentPlistPath: "~/Library/LaunchAgents/com.mindcore.gateway.plist",
        systemdServiceName: "mindcore-gateway",
        windowsTaskName: "MindCore Gateway",
      }),
    ).toEqual([
      "mindcore gateway install",
      "mindcore gateway",
      "launchctl bootstrap gui/$UID ~/Library/LaunchAgents/com.mindcore.gateway.plist",
    ]);
    vi.stubGlobal("process", { ...process, platform: "linux" });
    expect(
      buildPlatformServiceStartHints({
        installHint: "mindcore gateway install",
        startCommand: "mindcore gateway",
        launchAgentPlistPath: "~/Library/LaunchAgents/com.mindcore.gateway.plist",
        systemdServiceName: "mindcore-gateway",
        windowsTaskName: "MindCore Gateway",
      }),
    ).toEqual([
      "mindcore gateway install",
      "mindcore gateway",
      "systemctl --user start mindcore-gateway.service",
    ]);
  });
});
