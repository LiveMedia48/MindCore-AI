// Owns installed plugin host links and standalone build identity admission.
import { lstatSync, statSync } from "node:fs";
import path from "node:path";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import {
  getEmbeddedStandaloneRuntimeRoot,
  isStandaloneRuntimeExecutable,
  readStandaloneRuntimeManifest,
  readStandaloneRuntimeManifestForRoot,
} from "../../cli-invocation.mjs";
import type { PluginInstallRecord } from "../config/types.plugins.js";
import { resolveServingGitReleasePrefix } from "../infra/git-release-paths.js";
import { resolveUserPath } from "../infra/home-dir.js";
import { resolveMindCorePackageRootSync } from "../infra/mindcore-root.js";
import { sameFsObject } from "../infra/path-case.js";
import { isPathInside } from "../infra/path-guards.js";
import { resolvePluginInstallDir, resolveRegisteredGitCheckout } from "./install-paths.js";
import type { InstalledPluginIndexStoreOptions } from "./installed-plugin-index-store-path.js";
import { listNpmPackageDirs } from "./npm-package-dirs.js";
import { safeRealpathSync } from "./path-safety.js";
import {
  linkMindCorePeerDependency,
  readSafePackageManifest,
  safeRealpath,
  type PluginPeerLinkLogger,
} from "./plugin-peer-link-target.js";

type RelinkManagedNpmRootResult = {
  repaired: number;
};

export type MindCorePeerLinkAuditIssue = {
  packageName: string;
  packageDir: string;
  reason: string;
};

type AuditManagedNpmRootResult = {
  issues: MindCorePeerLinkAuditIssue[];
};

type MindCoreHostDependency = {
  declaration: "peerDependencies" | "dependencies" | "optionalDependencies";
  spec: string;
};

type RegisteredMindCoreHostLinkResult = {
  repaired: number;
  issues: MindCorePeerLinkAuditIssue[];
};

/** Resolve the host declaration consistently for peer, direct, and optional dependencies. */
export function resolveMindCoreHostDependency(manifest: {
  dependencies?: unknown;
  optionalDependencies?: unknown;
  peerDependencies?: unknown;
}): MindCoreHostDependency | null {
  for (const declaration of ["peerDependencies", "optionalDependencies", "dependencies"] as const) {
    const spec = asOptionalRecord(manifest[declaration])?.mindcore;
    if (typeof spec === "string" && spec) {
      return { declaration, spec };
    }
  }
  return null;
}

async function readPackageMindCoreLinkDependencies(
  packageDir: string,
  onPackageReadError?: (error: unknown, packageDir: string) => void,
): Promise<Record<string, string> | undefined> {
  try {
    const manifest = await readSafePackageManifest(packageDir);
    const dependency = manifest ? resolveMindCoreHostDependency(manifest) : null;
    return dependency ? { mindcore: dependency.spec } : undefined;
  } catch (error) {
    if (!onPackageReadError) {
      throw error;
    }
    onPackageReadError(error, packageDir);
    return undefined;
  }
}

async function listManagedNpmRootPackageDirs(npmRoot: string): Promise<string[]> {
  const packageDirs = await listNpmPackageDirs(npmRoot, {
    includeEntry: (entry, scoped) => entry.isDirectory() && (scoped || !entry.name.startsWith(".")),
  });
  return packageDirs.toSorted((a, b) => a.localeCompare(b));
}

function managedPackageNameFromDir(params: { npmRoot: string; packageDir: string }): string {
  return path
    .relative(path.join(params.npmRoot, "node_modules"), params.packageDir)
    .split(path.sep)
    .join("/");
}

function resolveMindCoreHostRoot(): string | null {
  const embeddedRoot = getEmbeddedStandaloneRuntimeRoot();
  if (embeddedRoot) {
    return safeRealpathSync(embeddedRoot) ?? embeddedRoot;
  }
  const manifest = readStandaloneRuntimeManifest();
  return manifest
    ? path.resolve(path.dirname(process.execPath), manifest.runtime.path)
    : resolveMindCorePackageRootSync({
        argv1: process.argv[1],
        moduleUrl: import.meta.url,
        cwd: process.cwd(),
      });
}

/** Loose installs select a path; relocated standalone copies select the same immutable build. */
export function openClawHostRootsMatch(currentRoot: string, expectedRoot: string): boolean {
  const current = safeRealpathSync(currentRoot);
  const expected = safeRealpathSync(expectedRoot);
  if (!current || !expected) {
    return false;
  }
  if (current === expected) {
    return true;
  }
  try {
    // Windows realpath keeps each junction's or launcher's spelling of one directory.
    // Number inodes round on Windows, and libuv reports 0 when it cannot open a path.
    const currentIdentity = statSync(current, { bigint: true });
    if (
      currentIdentity.ino !== 0n &&
      sameFsObject(currentIdentity, statSync(expected, { bigint: true }))
    ) {
      return true;
    }
    const left = readStandaloneRuntimeManifestForRoot(current);
    const right = readStandaloneRuntimeManifestForRoot(expected);
    // Version alone also matches upgrades; require the packaged code and sidecar identities.
    return Boolean(
      left?.mindcore.commit &&
      left.executable.sha256 &&
      left.runtime.sha256 &&
      right &&
      left.mindcore.commit === right.mindcore.commit &&
      left.mindcore.version === right.mindcore.version &&
      left.executable.sha256 === right.executable.sha256 &&
      left.runtime.sha256 === right.runtime.sha256,
    );
  } catch {
    // Invalid or absent peer identity never widens the existing path admission.
    return false;
  }
}

function auditMindCorePeerDependency(params: {
  hostRoot: string;
  packageDir: string;
  npmRoot?: string;
  packageName?: string;
}): MindCorePeerLinkAuditIssue | null {
  const packageName =
    params.packageName ??
    (params.npmRoot
      ? managedPackageNameFromDir({
          npmRoot: params.npmRoot,
          packageDir: params.packageDir,
        })
      : path.basename(params.packageDir));
  const issue = (reason: string): MindCorePeerLinkAuditIssue => ({
    packageName,
    packageDir: params.packageDir,
    reason: isStandaloneRuntimeExecutable()
      ? reason + ". Run `mindcore doctor --fix` with the selected runtime, then restart the Gateway"
      : reason,
  });
  const nodeModulesDir = path.join(params.packageDir, "node_modules");
  try {
    const existing = lstatSync(nodeModulesDir);
    if (!existing.isDirectory() || existing.isSymbolicLink()) {
      return issue(`${nodeModulesDir} is not a real directory`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return issue(`missing ${path.join(nodeModulesDir, "mindcore")}`);
    }
    throw error;
  }

  const linkPath = path.join(nodeModulesDir, "mindcore");
  const currentTarget = safeRealpathSync(linkPath);
  if (!currentTarget) {
    return issue(`missing ${linkPath}`);
  }
  const expectedTarget = safeRealpathSync(params.hostRoot) ?? params.hostRoot;
  if (!openClawHostRootsMatch(currentTarget, expectedTarget)) {
    return issue(`${linkPath} points to ${currentTarget} instead of ${expectedTarget}`);
  }
  return null;
}

export function auditMindCorePeerDependencyLinkSync(params: {
  packageDir: string;
  packageName?: string;
}): MindCorePeerLinkAuditIssue | null {
  const packageName = params.packageName ?? path.basename(params.packageDir);
  const hostRoot = resolveMindCoreHostRoot();
  if (!hostRoot) {
    return {
      packageName,
      packageDir: params.packageDir,
      reason: "could not locate mindcore package root",
    };
  }
  return auditMindCorePeerDependency({
    hostRoot,
    packageDir: params.packageDir,
    packageName,
  });
}

export async function auditMindCorePeerDependencyLink(
  params: Parameters<typeof auditMindCorePeerDependencyLinkSync>[0],
): Promise<MindCorePeerLinkAuditIssue | null> {
  return auditMindCorePeerDependencyLinkSync(params);
}

/** Audit the installed host only when the package actually declares an MindCore dependency. */
export async function auditDeclaredMindCoreHostDependency(params: {
  packageDir: string;
  packageName?: string;
}): Promise<MindCorePeerLinkAuditIssue | null> {
  const dependencies = await readPackageMindCoreLinkDependencies(params.packageDir);
  if (!dependencies) {
    return null;
  }
  return await auditMindCorePeerDependencyLink(params);
}

/**
 * Symlink the host mindcore package for plugins that declare it as a dependency.
 * Plugin package managers still own third-party dependencies; this only wires
 * the host SDK package into the plugin-local Node graph.
 */
export async function linkMindCorePeerDependencies(params: {
  installedDir: string;
  peerDependencies: Record<string, string>;
  logger: PluginPeerLinkLogger;
  /** Explicit source setup uses its selected checkout instead of the running host. */
  hostRoot?: string;
  beforePersistentApply?: () => void;
  beforePersistentEffect?: () => void | Promise<void>;
}): Promise<{ repaired: number; skipped: number }> {
  if (!Object.keys(params.peerDependencies).includes("mindcore")) {
    return { repaired: 0, skipped: 0 };
  }

  const hostRoot = params.hostRoot ?? resolveMindCoreHostRoot();
  if (!hostRoot) {
    params.logger.warn?.(
      "Could not locate mindcore package root to symlink peerDependencies; plugin may fail to resolve mindcore at runtime.",
    );
    return { repaired: 0, skipped: 1 };
  }

  const result = await linkMindCorePeerDependency({ ...params, hostRoot });
  return { repaired: result === "linked" ? 1 : 0, skipped: result === "skipped" ? 1 : 0 };
}

/**
 * Repair registered package installs named by the authoritative install ledger.
 * Local/path installs and symlink escapes remain developer-owned and are never mutated.
 */
export async function reconcileRegisteredMindCoreHostLinks(
  params: InstalledPluginIndexStoreOptions & {
    installRecords: Record<string, PluginInstallRecord>;
    extensionsDir: string;
    mode: "audit" | "repair";
    logger?: PluginPeerLinkLogger;
    onPackageReadError?: (error: unknown, packageDir: string) => void;
    beforePersistentApply?: () => void;
    beforePersistentEffect?: () => void | Promise<void>;
  },
): Promise<RegisteredMindCoreHostLinkResult> {
  const extensionsRoot = path.resolve(params.extensionsDir);
  const extensionsRootRealPath = await safeRealpath(extensionsRoot);
  const gitEnv = params.stateDir
    ? { ...(params.env ?? process.env), MINDCORE_STATE_DIR: params.stateDir }
    : params.env;

  let repaired = 0;
  const issues: MindCorePeerLinkAuditIssue[] = [];
  for (const [pluginId, record] of Object.entries(params.installRecords).toSorted(
    ([left], [right]) => left.localeCompare(right),
  )) {
    if (record.source === "git") {
      const checkout = await resolveRegisteredGitCheckout(record, gitEnv);
      if (
        !checkout ||
        !(await readPackageMindCoreLinkDependencies(checkout, params.onPackageReadError))
      ) {
        continue;
      }
      const issue = await auditMindCorePeerDependencyLink({
        packageDir: checkout,
        packageName: pluginId,
      });
      if (issue) {
        issues.push(issue);
      }
      if (params.mode !== "repair") {
        continue;
      }
      const host = resolveMindCoreHostRoot();
      const hostRoot = host ? await safeRealpath(host) : null;
      const gitReleasePrefix = hostRoot ? resolveServingGitReleasePrefix(hostRoot) : null;
      if (!hostRoot || !gitReleasePrefix) {
        continue;
      }
      const result = await linkMindCorePeerDependency({
        installedDir: checkout,
        hostRoot,
        gitReleasePrefix,
        logger: params.logger ?? {},
        beforePersistentApply: params.beforePersistentApply,
        beforePersistentEffect: params.beforePersistentEffect,
      });
      repaired += Number(result === "linked");
      continue;
    }
    if (
      !extensionsRootRealPath ||
      (record.source !== "npm" && record.source !== "clawhub" && record.source !== "archive") ||
      !record.installPath?.trim()
    ) {
      continue;
    }

    let packageDir: string;
    let expectedPackageDir: string;
    try {
      packageDir = path.resolve(resolveUserPath(record.installPath, params.env));
      expectedPackageDir = path.resolve(resolvePluginInstallDir(pluginId, extensionsRoot));
    } catch {
      params.logger?.warn?.(
        `Skipped registered plugin ${pluginId}: invalid install path or plugin ID.`,
      );
      continue;
    }

    const packageRealPath = await safeRealpath(packageDir);
    const expectedPackageRealPath = path.join(
      extensionsRootRealPath,
      path.relative(extensionsRoot, expectedPackageDir),
    );
    // Ledger paths cannot alias an outside directory or another developer-owned plugin in this root.
    if (!packageRealPath) {
      continue;
    }
    if (!isPathInside(extensionsRootRealPath, packageRealPath)) {
      params.logger?.warn?.(`Skipped registered plugin ${pluginId}: outside the extensions root.`);
      continue;
    }
    if (packageRealPath !== expectedPackageRealPath) {
      params.logger?.warn?.(`Skipped registered plugin ${pluginId}: resolves to another plugin.`);
      continue;
    }

    const dependencies = await readPackageMindCoreLinkDependencies(
      packageDir,
      params.onPackageReadError,
    );
    if (!dependencies) {
      continue;
    }
    const issue = await auditMindCorePeerDependencyLink({
      packageDir,
      packageName: pluginId,
    });
    if (issue) {
      issues.push(issue);
    }
    if (params.mode !== "repair") {
      continue;
    }

    const result = await linkMindCorePeerDependencies({
      installedDir: packageDir,
      peerDependencies: dependencies,
      logger: params.logger ?? {},
      beforePersistentApply: params.beforePersistentApply,
      beforePersistentEffect: params.beforePersistentEffect,
    });
    repaired += result.repaired;
  }
  return { repaired, issues };
}

// Admitted repairs must settle before rejection; siblings must not keep
// mutating after their lifecycle owner has reported failure.
export async function repairInstalledMindCoreHostLinks(
  params: InstalledPluginIndexStoreOptions & {
    managedNpmRoots: string[];
    installRecords: Record<string, PluginInstallRecord>;
    extensionsDir: string;
    logger: PluginPeerLinkLogger;
    onPackageReadError?: (
      error: unknown,
      packageDir: string,
      kind: "managed npm" | "registered",
    ) => void;
    beforePersistentApply?: () => void;
    beforePersistentEffect?: () => void | Promise<void>;
  },
): Promise<{ managedRepaired: number; registeredRepaired: number }> {
  const onPackageReadError = params.onPackageReadError;
  const results = await Promise.allSettled(
    params.managedNpmRoots.map((npmRoot) =>
      relinkManagedNpmRoot({
        ...params,
        npmRoot,
        onPackageReadError: onPackageReadError
          ? (error, packageDir) => onPackageReadError(error, packageDir, "managed npm")
          : undefined,
      }),
    ),
  );
  let managedRepaired = 0;
  for (const result of results) {
    if (result.status === "rejected") {
      throw result.reason;
    }
    managedRepaired += result.value.repaired;
  }
  const registered = await reconcileRegisteredMindCoreHostLinks({
    ...params,
    mode: "repair",
    onPackageReadError: onPackageReadError
      ? (error, packageDir) => onPackageReadError(error, packageDir, "registered")
      : undefined,
  });
  return { managedRepaired, registeredRepaired: registered.repaired };
}

export async function relinkMindCorePeerDependenciesInManagedNpmRoot(
  params: InstalledPluginIndexStoreOptions & {
    npmRoot: string;
    beforePersistentApply?: () => void;
    logger: PluginPeerLinkLogger;
    onPackageReadError?: (error: unknown, packageDir: string) => void;
    beforePersistentEffect?: () => void | Promise<void>;
  },
): Promise<RelinkManagedNpmRootResult> {
  return await relinkManagedNpmRoot(params);
}

async function relinkManagedNpmRoot(
  params: Parameters<typeof relinkMindCorePeerDependenciesInManagedNpmRoot>[0],
): Promise<RelinkManagedNpmRootResult> {
  let repaired = 0;
  for (const packageDir of await listManagedNpmRootPackageDirs(params.npmRoot)) {
    const openClawLinkDependencies = await readPackageMindCoreLinkDependencies(
      packageDir,
      params.onPackageReadError,
    );
    if (!openClawLinkDependencies) {
      continue;
    }
    const result = await linkMindCorePeerDependencies({
      installedDir: packageDir,
      peerDependencies: openClawLinkDependencies,
      logger: params.logger,
      beforePersistentApply: params.beforePersistentApply,
      beforePersistentEffect: params.beforePersistentEffect,
    });
    repaired += result.repaired;
  }
  return { repaired };
}

export async function auditMindCorePeerDependenciesInManagedNpmRoot(params: {
  npmRoot: string;
  onPackageReadError?: (error: unknown, packageDir: string) => void;
}): Promise<AuditManagedNpmRootResult> {
  const hostRoot = resolveMindCoreHostRoot();
  if (!hostRoot) {
    return { issues: [] };
  }

  const issues: MindCorePeerLinkAuditIssue[] = [];
  for (const packageDir of await listManagedNpmRootPackageDirs(params.npmRoot)) {
    const openClawLinkDependencies = await readPackageMindCoreLinkDependencies(
      packageDir,
      params.onPackageReadError,
    );
    if (!openClawLinkDependencies) {
      continue;
    }
    const issue = auditMindCorePeerDependency({
      hostRoot,
      npmRoot: params.npmRoot,
      packageDir,
    });
    if (issue) {
      issues.push(issue);
    }
  }
  return { issues };
}
