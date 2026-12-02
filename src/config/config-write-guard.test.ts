import { describe, expect, it } from "vitest";
import {
  assertConfigWriteAllowedInCurrentMode,
  ConfigReadOnlyError,
  NixModeConfigMutationError,
} from "./config-write-guard.js";

describe("config write policy", () => {
  it.each([undefined, "true"])("leaves writes enabled for MINDCORE_CONFIG_READONLY=%s", (value) => {
    expect(() =>
      assertConfigWriteAllowedInCurrentMode({ env: { MINDCORE_CONFIG_READONLY: value } }),
    ).not.toThrow();
  });

  it("reports external management without Nix guidance", () => {
    const run = () =>
      assertConfigWriteAllowedInCurrentMode({
        env: { MINDCORE_CONFIG_READONLY: "1" },
        configPath: "/managed/mindcore.json",
      });
    expect(run).toThrow(ConfigReadOnlyError);
    expect(run).toThrow("external deployment source");
    expect(run).toThrow("/managed/mindcore.json");
    expect(run).not.toThrow(/Nix|nix-mindcore/);
  });

  it.each([undefined, "1"])(
    "preserves Nix policy and guidance with MINDCORE_CONFIG_READONLY=%s",
    (value) => {
      expect(() =>
        assertConfigWriteAllowedInCurrentMode({
          env: { MINDCORE_NIX_MODE: "1", MINDCORE_CONFIG_READONLY: value },
        }),
      ).toThrow(NixModeConfigMutationError);
    },
  );
});
