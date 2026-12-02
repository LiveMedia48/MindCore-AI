import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveConfigPathCandidate } from "./config.js";
import { withTempHome } from "./test-helpers.js";

describe("Nix integration config selection", () => {
  it("expands ~ in MINDCORE_CONFIG_PATH override", async () => {
    await withTempHome(async (home) => {
      expect(
        resolveConfigPathCandidate(
          { MINDCORE_HOME: home, MINDCORE_CONFIG_PATH: "~/.mindcore/custom.json" },
          () => home,
        ),
      ).toBe(path.join(home, ".mindcore", "custom.json"));
    });
  });
});
