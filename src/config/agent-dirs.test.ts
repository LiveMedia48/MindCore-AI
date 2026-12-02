// Covers agent directory resolution across config and environment overrides.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findDuplicateAgentDirs } from "./agent-dirs.js";
import type { MindCoreConfig } from "./types.js";

describe("findDuplicateAgentDirs", () => {
  it("finds duplicate explicit dirs in keyed agent entries", () => {
    const cfg: MindCoreConfig = {
      agents: {
        ownership: "explicit",
        entries: {
          alpha: { agentDir: "/srv/shared-agent" },
          beta: { agentDir: "/srv/shared-agent" },
        },
      },
    };

    expect(findDuplicateAgentDirs(cfg)).toEqual([
      { agentDir: "/srv/shared-agent", agentIds: ["alpha", "beta"] },
    ]);
  });

  it.each([
    {
      name: "MINDCORE_HOME",
      env: { MINDCORE_HOME: "/srv/mindcore-home", HOME: "/home/other" },
      stateDir: "/srv/mindcore-home/.mindcore",
    },
    {
      name: "MINDCORE_STATE_DIR",
      env: { MINDCORE_STATE_DIR: "/srv/mindcore-state", MINDCORE_HOME: "/home/other" },
      stateDir: "/srv/mindcore-state",
    },
    {
      name: "the supplied home resolver",
      env: {},
      stateDir: "/srv/fallback-home/.mindcore",
    },
  ])("detects a configured directory colliding with $name", ({ env, stateDir }) => {
    const agentDir = path.resolve(stateDir, "agents", "alpha", "agent");
    const cfg: MindCoreConfig = {
      agents: { entries: { alpha: {}, beta: { agentDir } } },
    };

    expect(findDuplicateAgentDirs(cfg, { env, homedir: () => "/srv/fallback-home" })).toEqual([
      { agentDir, agentIds: ["alpha", "beta"] },
    ]);
  });
});
