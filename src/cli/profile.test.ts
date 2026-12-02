import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatCliCommand } from "./command-format.js";
import { applyCliProfileEnv, parseCliProfileArgs } from "./profile.js";

function inheritedEnv(profile = "main", overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const stateDir = `/home/peter/.mindcore${profile === "default" ? "" : `-${profile}`}`;
  return {
    MINDCORE_PROFILE: profile,
    MINDCORE_STATE_DIR: stateDir,
    MINDCORE_CONFIG_PATH: path.join(stateDir, "mindcore.json"),
    ...overrides,
  };
}

function selectProfile(env: NodeJS.ProcessEnv, profile = "work") {
  applyCliProfileEnv({ profile, env, homedir: () => "/home/peter" });
}

const selectorKeys = [
  "MINDCORE_LAUNCHD_LABEL",
  "MINDCORE_SYSTEMD_UNIT",
  "MINDCORE_WINDOWS_TASK_NAME",
];
const gatewaySelectors = ["ai.mindcore.main", "mindcore-gateway-main", "MindCore Gateway (main)"];
const nodeSelectors = ["ai.mindcore.node", "mindcore-node.service", "MindCore Node"];

function serviceEnv(selectors: string[], kind?: string, port?: string) {
  return inheritedEnv("main", {
    ...Object.fromEntries(selectorKeys.map((key, i) => [key, selectors[i]])),
    ...(kind ? { MINDCORE_SERVICE_MARKER: "mindcore", MINDCORE_SERVICE_KIND: kind } : {}),
    ...(port ? { MINDCORE_GATEWAY_PORT: port } : {}),
  });
}

describe("parseCliProfileArgs", () => {
  const argv = (args: string) => ["node", "mindcore", ...args.split(" ")];
  it.each<[string, string | null, string?]>([
    ["--no-color gateway --dev --allow-unconfigured", null],
    ["qa matrix --profile fast --fail-fast", null],
    ["qa run --profile=release --output qa-report.md", "release", "qa run --output qa-report.md"],
  ])(
    "selects the root profile without consuming command-local flags: %j",
    (args, profile, remaining = args) => {
      expect(parseCliProfileArgs(argv(args))).toEqual({
        ok: true,
        profile,
        argv: argv(remaining),
      });
    },
  );

  it.each<[string, string | null]>([
    ["pair work:ABCD-EFGH", "work"],
    ["pair --yes work:abcdefgh", "work"],
    ["--profile work pair work:ABCD-EFGH", "work"],
    ["pair -- work:ABCD-EFGH", "work"],
    ["pair --timeout 5000 work:ABCD-EFGH", "work"],
    ["pair ABCD-EFGH", null],
    ["status work:ABCD-EFGH", null],
    // The CLI inside the container receives the code and routes it there.
    ["--container demo pair work:ABCD-EFGH", null],
  ])("routes a pairing code to the profile it names: %s", (args, profile) => {
    expect(parseCliProfileArgs(argv(args))).toMatchObject({ ok: true, profile });
  });

  it("leaves a pairing code to the container a caller already selected", () => {
    expect(parseCliProfileArgs(argv("pair work:ABCD-EFGH"), "demo")).toMatchObject({
      ok: true,
      profile: null,
    });
  });

  it.each([
    "pair ../x:ABCD-EFGH",
    "pair :ABCD-EFGH",
    "--profile home pair work:ABCD-EFGH",
    "--profile home pair -- work:ABCD-EFGH",
  ])("rejects a pairing code whose profile is invalid or contradicts --profile: %s", (args) => {
    expect(parseCliProfileArgs(argv(args)).ok).toBe(false);
  });

  it.each(["--profile", "--dev --profile work status", "--profile work --dev status"])(
    "rejects invalid profile options: %s",
    (args) => {
      expect(parseCliProfileArgs(argv(args)).ok).toBe(false);
    },
  );
});

describe("applyCliProfileEnv", () => {
  const workStateDir = path.join(path.resolve("/home/peter"), ".mindcore-work");
  it.each<[string, NodeJS.ProcessEnv, string, NodeJS.ProcessEnv]>([
    [
      "explicit paths",
      { MINDCORE_PROFILE: "prod", MINDCORE_STATE_DIR: "/custom", MINDCORE_GATEWAY_PORT: "19099" },
      "dev",
      {
        MINDCORE_PROFILE: "dev",
        MINDCORE_STATE_DIR: "/custom",
        MINDCORE_GATEWAY_PORT: "19099",
        MINDCORE_CONFIG_PATH: path.join("/custom", "mindcore.json"),
      },
    ],
    [
      "unmarked default profile",
      inheritedEnv("default", { MINDCORE_PROFILE: undefined }),
      "work",
      inheritedEnv("work", {
        MINDCORE_STATE_DIR: workStateDir,
        MINDCORE_CONFIG_PATH: path.join(workStateDir, "mindcore.json"),
      }),
    ],
    ["case-distinct profile", inheritedEnv("Main"), "main", inheritedEnv("main")],
  ])("switches %s without leaking another profile's paths", (_name, env, profile, expected) => {
    selectProfile(env, profile);
    expect(env).toEqual(expected);
  });

  it.each([
    ["gateway", "dev", "19001", undefined],
    ["node", "work", "19999", nodeSelectors],
    [undefined, "work", undefined, undefined],
  ] as const)("isolates profiles from %s service selectors", (kind, profile, port, selectors) => {
    const env = serviceEnv(
      kind === "node" ? nodeSelectors : gatewaySelectors,
      kind,
      kind === "node" ? "19999" : kind === "gateway" ? "18789" : undefined,
    );
    if (kind === "gateway") {
      env.MINDCORE_SYSTEMD_UNIT += ".service";
    }
    selectProfile(env, profile);
    expect(selectorKeys.map((key) => env[key])).toEqual(
      selectors ?? [undefined, undefined, undefined],
    );
    expect(env.MINDCORE_GATEWAY_PORT).toBe(port);
    if (kind === "gateway") {
      expect(env).toMatchObject({
        MINDCORE_PROFILE: "dev",
        MINDCORE_STATE_DIR: "/home/peter/.mindcore-dev",
      });
      expect(env.MINDCORE_CONFIG_PATH).toBeUndefined();
    }
  });
});

describe("formatCliCommand", () => {
  it.each<[string, NodeJS.ProcessEnv, string?]>([
    ["mindcore doctor --fix", { MINDCORE_PROFILE: "Default" }],
    ["mindcore doctor --fix", { MINDCORE_PROFILE: "bad profile" }],
    ["mindcore --dev doctor", { MINDCORE_PROFILE: "dev" }],
    [
      "mindcore doctor --fix",
      { MINDCORE_PROFILE: "  jbmindcore  " },
      "mindcore --profile jbmindcore doctor --fix",
    ],
    ["mindcore gateway status --deep", { MINDCORE_CONTAINER_HINT: "demo; rm -rf /" }],
    ["npx mindcore@2026.10.1 gateway status", { MINDCORE_CONTAINER_HINT: "demo" }],
    ["mindcore@2026.10.1 doctor --fix", { MINDCORE_PROFILE: "work" }],
    ["mindcore-2026.10.1 status", { MINDCORE_CONTAINER_HINT: "demo" }],
    ["mindcore-update --help", { MINDCORE_PROFILE: "work" }],
    ["bunx mindcore@latest doctor", { MINDCORE_CONTAINER_HINT: "demo" }],
    ["pnpm mindcore@latest doctor", { MINDCORE_PROFILE: "work" }],
    [
      "pnpm mindcore plugins update telegram",
      { MINDCORE_CONTAINER_HINT: "demo", MINDCORE_PROFILE: "work" },
      "pnpm mindcore --container demo plugins update telegram",
    ],
  ])("formats %s with %j", (cmd, env, expected = cmd) => {
    expect(formatCliCommand(cmd, env)).toBe(expected);
  });
});
