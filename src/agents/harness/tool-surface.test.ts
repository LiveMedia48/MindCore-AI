import { expect, it } from "vitest";
import {
  agentHarnessBuildsMindCoreTools,
  agentHarnessExposesMindCoreTools,
} from "./tool-surface.js";

it.each([
  { harness: "mindcore", builds: false, exposes: true },
  { harness: "codex", builds: true, exposes: true },
  { harness: "copilot", builds: true, exposes: true },
  { harness: "custom", builds: false, exposes: false },
])("identifies the $harness tool surface", ({ harness, builds, exposes }) => {
  expect(agentHarnessBuildsMindCoreTools(harness)).toBe(builds);
  expect(agentHarnessExposesMindCoreTools(harness)).toBe(exposes);
});
