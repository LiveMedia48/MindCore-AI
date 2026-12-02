import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { repairInstalledMindCoreHostLinks } from "./plugin-peer-link.js";
import { cleanupTrackedTempDirs, makeTrackedTempDir } from "./test-helpers/fs-fixtures.js";

const tempDirs: string[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  cleanupTrackedTempDirs(tempDirs);
});

function makeTempDir() {
  return makeTrackedTempDir("mindcore-plugin-peer-link-git", tempDirs);
}

function writePackage(packageDir: string, manifest: Record<string, unknown>) {
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(path.join(packageDir, "package.json"), JSON.stringify(manifest));
}

const layouts = [
  "owned",
  "shared prefix named profile",
  "legacy release slot",
  "unselected host",
  "different record",
  "local package copy",
  "other host link",
  "replaced during preparation",
] as const;

function gitPeerFixture(layout: (typeof layouts)[number] = "owned") {
  const home = fs.realpathSync(makeTempDir());
  const namedProfile = layout === "shared prefix named profile";
  const stateDir = path.join(home, namedProfile ? ".mindcore-work" : ".mindcore");
  const prefix = path.join(home, ".mindcore", "git-install");
  const packagePath =
    layout === "legacy release slot" ? path.join("lib", "node_modules", "mindcore") : "mindcore";
  const hostA = path.join(prefix, "releases", "host-a", packagePath);
  const hostB = path.join(prefix, "releases", "host-b", packagePath);
  for (const host of [hostA, hostB]) {
    writePackage(host, { name: "mindcore" });
  }
  const slot = path.join(prefix, packagePath);
  fs.mkdirSync(path.dirname(slot), { recursive: true });
  fs.symlinkSync(layout === "unselected host" ? hostA : hostB, slot, "junction");
  const gitUrl = "https://github.com/acme/peer-plugin.git";
  const gitCommit = "a".repeat(40);
  const spec = `git:${gitUrl}@${gitCommit}`;
  const digest = createHash("sha256").update(spec).digest("hex").slice(0, 16);
  const packageDir = path.join(stateDir, "git", `git-${digest}`, "repo");
  writePackage(packageDir, { name: "peer-plugin", peerDependencies: { mindcore: "*" } });
  fs.mkdirSync(path.join(packageDir, ".git"));
  fs.writeFileSync(path.join(packageDir, ".git", "HEAD"), `${gitCommit}\n`);
  const link = path.join(packageDir, "node_modules", "mindcore");
  let previous = hostA;
  if (layout === "other host link") {
    const otherPrefix = path.join(home, ".mindcore-other", "git-install");
    previous = path.join(otherPrefix, "releases", "host-a", "mindcore");
    writePackage(previous, { name: "mindcore" });
    fs.symlinkSync(previous, path.join(otherPrefix, "mindcore"), "junction");
  }
  if (layout === "local package copy") {
    writePackage(link, { name: "mindcore", version: "1.0.0" });
  } else {
    fs.mkdirSync(path.dirname(link));
    fs.symlinkSync(previous, link, "junction");
  }

  vi.stubGlobal("__mindcoreStandaloneRootUrl", new URL(`file://${hostB}/`).href);
  const options = {
    extensionsDir: path.join(stateDir, "extensions"),
    managedNpmRoots: [],
    installRecords: {
      "peer-plugin": {
        source: "git",
        ...(layout === "different record"
          ? { gitUrl: `${gitUrl}-other`, spec: `git:${gitUrl}-other@${gitCommit}` }
          : { gitUrl, spec }),
        gitRef: gitCommit,
        gitCommit,
        installPath: packageDir,
      },
    },
    stateDir,
    env: {
      HOME: home,
      ...(namedProfile ? { MINDCORE_PROFILE: "work" } : {}),
      MINDCORE_STATE_DIR: stateDir,
      MINDCORE_CONFIG_PATH: path.join(stateDir, "mindcore.json"),
    },
    logger: {},
  } satisfies Parameters<typeof repairInstalledMindCoreHostLinks>[0];
  return { options, link, hostB, previous };
}

describe("registered Git plugin host links", () => {
  it.each(layouts)("rebinds only the recorded checkout's old release link (%s)", async (layout) => {
    const { options, link, hostB, previous } = gitPeerFixture(layout);
    const shouldRepair =
      layout === "owned" ||
      layout === "shared prefix named profile" ||
      layout === "legacy release slot";
    const result = await repairInstalledMindCoreHostLinks({
      ...options,
      beforePersistentEffect:
        layout === "replaced during preparation"
          ? () => {
              fs.unlinkSync(link);
              writePackage(link, { name: "mindcore", version: "1.0.0" });
            }
          : undefined,
    });

    expect(result).toEqual({
      managedRepaired: 0,
      registeredRepaired: shouldRepair ? 1 : 0,
    });
    if (layout === "local package copy" || layout === "replaced during preparation") {
      expect(fs.lstatSync(link).isDirectory()).toBe(true);
      expect(fs.readFileSync(path.join(link, "package.json"), "utf8")).toContain(
        '"version":"1.0.0"',
      );
    } else {
      expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
      expect(fs.realpathSync(link)).toBe(shouldRepair ? hostB : previous);
    }
  });

  it.each([false, true])(
    "recovers after interrupted publication while preserving an intervening package (intervening=%s)",
    async (intervening) => {
      const { options, link, hostB } = gitPeerFixture();
      const refusal = new Error("host link publication authority revoked");
      const logger = { info: vi.fn(), warn: vi.fn() };

      let effects = 0;
      await expect(
        repairInstalledMindCoreHostLinks({
          ...options,
          logger,
          beforePersistentEffect: async () => {
            if (++effects === 2) {
              await expect(fs.promises.lstat(link)).rejects.toMatchObject({ code: "ENOENT" });
              throw refusal;
            }
          },
        }),
      ).rejects.toBe(refusal);
      expect(effects).toBe(2);
      expect(logger.info).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();

      const result = await repairInstalledMindCoreHostLinks({
        ...options,
        logger,
        beforePersistentEffect: intervening
          ? () => writePackage(link, { name: "mindcore", version: "2.0.0" })
          : undefined,
      });

      expect(result.registeredRepaired).toBe(intervening ? 0 : 1);
      if (intervening) {
        expect(fs.lstatSync(link).isDirectory()).toBe(true);
        expect(JSON.parse(fs.readFileSync(path.join(link, "package.json"), "utf8"))).toEqual({
          name: "mindcore",
          version: "2.0.0",
        });
        expect(logger.info).not.toHaveBeenCalled();
      } else {
        expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
        expect(fs.realpathSync(link)).toBe(hostB);
        expect(logger.info).toHaveBeenCalledOnce();
      }
    },
  );
});
