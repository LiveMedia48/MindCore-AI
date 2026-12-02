// Tests MindCore execution environment construction.
import { describe, expect, it } from "vitest";
import { deleteTestEnvValue, setTestEnvValue } from "../test-utils/env.js";
import {
  ensureMindCoreExecMarkerOnProcess,
  markMindCoreExecEnv,
  MINDCORE_CLI_ENV_VAR,
} from "./mindcore-exec-env.js";

const MINDCORE_CLI_ENV_VALUE = "1";

describe("markMindCoreExecEnv", () => {
  it("returns a cloned env object with the exec marker set", () => {
    const env = { PATH: "/usr/bin", MINDCORE_CLI: "0" };
    const marked = markMindCoreExecEnv(env);

    expect(marked).toEqual({
      PATH: "/usr/bin",
      MINDCORE_CLI: MINDCORE_CLI_ENV_VALUE,
    });
    expect(marked).not.toBe(env);
    expect(env.MINDCORE_CLI).toBe("0");
  });
});

describe("ensureMindCoreExecMarkerOnProcess", () => {
  it("overwrites an existing marker on the provided process env", () => {
    const env = { PATH: "/usr/bin", [MINDCORE_CLI_ENV_VAR]: "0" };
    expect(ensureMindCoreExecMarkerOnProcess(env)).toBe(env);
    expect(env[MINDCORE_CLI_ENV_VAR]).toBe(MINDCORE_CLI_ENV_VALUE);
  });

  it("defaults to mutating process.env when no env object is provided", () => {
    const previous = process.env[MINDCORE_CLI_ENV_VAR];
    deleteTestEnvValue(MINDCORE_CLI_ENV_VAR);

    try {
      expect(ensureMindCoreExecMarkerOnProcess()).toBe(process.env);
      expect(process.env[MINDCORE_CLI_ENV_VAR]).toBe(MINDCORE_CLI_ENV_VALUE);
    } finally {
      if (previous === undefined) {
        deleteTestEnvValue(MINDCORE_CLI_ENV_VAR);
      } else {
        setTestEnvValue(MINDCORE_CLI_ENV_VAR, previous);
      }
    }
  });
});
