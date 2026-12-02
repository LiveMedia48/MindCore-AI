import { expect, it } from "vitest";
import {
  resolveGatewayNativeServiceIdentityConflict,
  resolveGatewayProfileSuffix,
  resolveGatewayServiceDescription,
  resolveGatewaySystemdServiceNameCandidates,
  resolveNodeServiceIdentityEnvironment,
} from "./constants.js";

it.each([
  [undefined, "ai.mindcore.node", "mindcore-node", "MindCore Node", "node"],
  ["default", "ai.mindcore.node", "mindcore-node", "MindCore Node", "node"],
  ["work", "ai.mindcore.node.work", "mindcore-node-work", "MindCore Node (work)", "node-work"],
])("scopes node service identities to profile %s", (profile, launchd, systemd, windows, log) => {
  expect(resolveNodeServiceIdentityEnvironment({ MINDCORE_PROFILE: profile })).toMatchObject({
    MINDCORE_LAUNCHD_LABEL: launchd,
    MINDCORE_SYSTEMD_UNIT: systemd,
    MINDCORE_WINDOWS_TASK_NAME: windows,
    MINDCORE_LOG_PREFIX: log,
  });
});

it.each([
  [undefined, ["mindcore-gateway", "mindcore"]],
  ["default", ["mindcore-gateway", "mindcore"]],
  ["lisa", ["mindcore-gateway-lisa", "mindcore-lisa"]],
  ["node", ["mindcore-gateway-node"]],
  ["gateway", ["mindcore-gateway-gateway"]],
  ["gateway-lisa", ["mindcore-gateway-gateway-lisa"]],
] as const)("resolves canonical and unambiguous legacy candidates for %s", (profile, expected) => {
  expect(resolveGatewaySystemdServiceNameCandidates(profile)).toEqual(expected);
});

it.each([
  ["darwin", "MINDCORE_LAUNCHD_LABEL", "ai.mindcore.gateway"],
  ["linux", "MINDCORE_SYSTEMD_UNIT", "mindcore-gateway.service"],
  ["win32", "MINDCORE_WINDOWS_TASK_NAME", "\\MindCore Gateway (other)"],
] as const)("rejects %s identity overrides for named profiles", (platform, envKey, value) => {
  expect(
    resolveGatewayNativeServiceIdentityConflict(
      { MINDCORE_PROFILE: "work", [envKey]: value },
      platform,
    ),
  ).toMatchObject({ envKey });
});

it.each([
  ["linux", { MINDCORE_PROFILE: "work", MINDCORE_SYSTEMD_UNIT: "mindcore-gateway-work" }],
  ["linux", { MINDCORE_SYSTEMD_UNIT: "custom-gateway.service" }],
  ["win32", { MINDCORE_PROFILE: "work", MINDCORE_WINDOWS_TASK_NAME: "MindCore Gateway (work)" }],
] as const)("accepts canonical or default-profile %s identities: %j", (platform, env) => {
  expect(resolveGatewayNativeServiceIdentityConflict(env, platform)).toBeNull();
});

it("trims whitespace from profile suffixes", () => {
  expect(resolveGatewayProfileSuffix("  staging  ")).toBe("-staging");
});

it.each([
  [{ MINDCORE_PROFILE: "work" }, "MindCore Gateway (profile: work)"],
  [{ MINDCORE_SERVICE_VERSION: "2026.1.10" }, "MindCore Gateway"],
] as const)(
  "describes the service using profile, not legacy version metadata: %j",
  (env, expected) => {
    expect(resolveGatewayServiceDescription({ env })).toBe(expected);
  },
);
