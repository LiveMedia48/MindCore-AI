// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildMindCoreToolFallbackText } from "./prompt-surface.js";

describe("buildMindCoreToolFallbackText", () => {
  it("does not invent tool names when the structured list is unavailable", () => {
    const text = buildMindCoreToolFallbackText({
      surface: "mindcore_main",
    });

    expect(text).toContain("Use only exposed tools");
    expect(text).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});
