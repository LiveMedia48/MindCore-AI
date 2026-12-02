import { describe, expect, it } from "vitest";
import {
  openClawNpmPrepublishVerifyUsage,
  parseMindCoreNpmPrepublishVerifyArgs,
  usesPreparedLocalDependencyInstall,
} from "../scripts/mindcore-npm-prepublish-verify.ts";

describe("parseMindCoreNpmPrepublishVerifyArgs", () => {
  it("supports help, optional versions, and package-manager separators", () => {
    expect(parseMindCoreNpmPrepublishVerifyArgs(["--help"])).toEqual({
      dependencyTarballPaths: [],
      help: true,
      tarballPath: "",
    });
    expect(parseMindCoreNpmPrepublishVerifyArgs(["mindcore.tgz"])).toEqual({
      dependencyTarballPaths: [],
      help: false,
      tarballPath: "mindcore.tgz",
    });
    expect(parseMindCoreNpmPrepublishVerifyArgs(["--", "mindcore.tgz", "2026.3.23"])).toEqual({
      dependencyTarballPaths: [],
      expectedVersion: "2026.3.23",
      help: false,
      tarballPath: "mindcore.tgz",
    });
  });

  it("rejects missing, option-like, and extra arguments before installing", () => {
    expect(() => parseMindCoreNpmPrepublishVerifyArgs([])).toThrow(
      openClawNpmPrepublishVerifyUsage(),
    );
    expect(() => parseMindCoreNpmPrepublishVerifyArgs(["--tag"])).toThrow(
      "Unknown mindcore npm prepublish verifier option: --tag",
    );
    expect(() => parseMindCoreNpmPrepublishVerifyArgs(["mindcore.tgz", "--tag"])).toThrow(
      "Unknown mindcore npm prepublish verifier option: --tag",
    );
    expect(
      parseMindCoreNpmPrepublishVerifyArgs(["mindcore.tgz", "2026.3.23", "llm-core.tgz", "ai.tgz"]),
    ).toEqual({
      dependencyTarballPaths: ["llm-core.tgz", "ai.tgz"],
      expectedVersion: "2026.3.23",
      help: false,
      tarballPath: "mindcore.tgz",
    });
    expect(() =>
      parseMindCoreNpmPrepublishVerifyArgs(["mindcore.tgz", "2026.3.23", "--bad"]),
    ).toThrow("Invalid dependency tarball path: --bad");
  });
});

describe("usesPreparedLocalDependencyInstall", () => {
  it("uses the prepared local project only for the single AI tarball release path", () => {
    expect(usesPreparedLocalDependencyInstall(0)).toBe(false);
    expect(usesPreparedLocalDependencyInstall(1)).toBe(true);
    expect(usesPreparedLocalDependencyInstall(2)).toBe(false);
  });
});
