import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  resolveMindCoreConfigPath as resolveConfig,
  resolveMindCoreStateDir as resolveState,
} from "../../scripts/e2e/lib/mindcore-state-paths.mjs";
import { withEnv } from "../../src/test-utils/env.js";

const home = path.join(path.sep, "tmp", "mindcore-home");
const state = path.join(path.sep, "tmp", "mindcore-state");
const rawState = `${state}/../raw `;
const rawConfig = " ./raw config.json ";

describe("MindCore E2E state paths", () => {
  it.each([
    ["returns raw state path bytes", resolveState, [home, undefined, rawState], rawState],
    ["preserves whitespace state overrides", resolveState, [home, undefined, " \t "], " \t "],
    [
      "falls back from an empty state override",
      resolveState,
      [home, undefined, ""],
      path.join(home, ".mindcore"),
    ],
    [
      "returns a config override without resolving HOME",
      resolveConfig,
      [undefined, rawConfig, undefined],
      rawConfig,
    ],
    [
      "falls back from an empty config override via state",
      resolveConfig,
      [undefined, "", state],
      path.join(state, "mindcore.json"),
    ],
  ])("%s", (_name, resolve, [HOME, MINDCORE_CONFIG_PATH, MINDCORE_STATE_DIR], expected) => {
    withEnv({ HOME, MINDCORE_CONFIG_PATH, MINDCORE_STATE_DIR }, () =>
      expect(resolve()).toBe(expected),
    );
  });

  it.each([
    ["state", resolveState],
    ["config", resolveConfig],
  ])("rejects missing HOME for the default %s path", (_name, resolve) => {
    withEnv(
      { HOME: undefined, MINDCORE_CONFIG_PATH: undefined, MINDCORE_STATE_DIR: undefined },
      () => expect(resolve).toThrow(TypeError),
    );
  });
});
