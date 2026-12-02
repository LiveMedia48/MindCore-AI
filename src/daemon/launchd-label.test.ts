// Launchd label tests keep lifecycle, handoff, update, and discovery resolution aligned.
import { describe, expect, it } from "vitest";
import { resolveLaunchAgentLabel } from "./launchd-label.js";

describe("resolveLaunchAgentLabel", () => {
  it("resolves default, profile, and explicit labels", () => {
    expect(resolveLaunchAgentLabel()).toBe("ai.mindcore.gateway");
    expect(resolveLaunchAgentLabel({ MINDCORE_PROFILE: "work" })).toBe("ai.mindcore.work");
    expect(
      resolveLaunchAgentLabel({
        MINDCORE_PROFILE: "work",
        MINDCORE_LAUNCHD_LABEL: "com.example.gateway",
      }),
    ).toBe("com.example.gateway");
  });

  it("rejects labels that cannot be passed safely to launchd", () => {
    expect(() =>
      resolveLaunchAgentLabel({ MINDCORE_LAUNCHD_LABEL: "ai.mindcore.$(echo injected)" }),
    ).toThrow("Invalid launchd label");
  });
});
