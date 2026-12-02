import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeAuthProfileReadPool } from "../agents/auth-profiles/sqlite.js";
import { resolveConfigPath, resolveStateDir } from "../config/paths.js";
import { scrubDoctorErrorMessage } from "../flows/doctor-error-message.js";
import type { HealthFinding } from "../flows/health-checks.js";
import { applyProcessEnvKeys } from "../infra/process-env.js";
import { prepareSqliteReadOnlyLocation } from "../infra/sqlite-snapshot-source.js";
import {
  resolvePluginInstallRoots,
  withPluginInstallRoots,
} from "../plugins/install-root-context.js";
import {
  getPluginSourceCaptureStorage,
  withPluginSourceCaptureStorage,
} from "../plugins/plugin-source-capture-context.js";
import { artifactPreservingReads } from "../state/artifact-preserving-state-reads.js";
import { closeMindCoreStateDatabaseByPathAsync } from "../state/mindcore-state-db-cache.js";
import {
  forkActiveMindCoreStateDatabaseReadSnapshot,
  withDisposableMindCoreStateReads,
} from "../state/mindcore-state-db-readonly.js";
import { resolveMindCoreStateSqlitePath } from "../state/mindcore-state-db.paths.js";

export type DoctorLintPluginStateRunner = <T>(
  run: (pluginMetadataEnv: NodeJS.ProcessEnv) => Promise<T>,
) => Promise<T>;

export class DoctorLintStateSnapshotError extends Error {
  constructor(cause: unknown) {
    super(
      `Doctor lint could not prepare a private plugin-state snapshot: ${scrubDoctorErrorMessage(cause)}`,
      { cause },
    );
    this.name = "DoctorLintStateSnapshotError";
  }
}

/** One mutable inspection image belongs to the report, separate from its immutable read view. */
export async function withReadOnlyPluginStateSnapshot<T>(
  sourceEnv: NodeJS.ProcessEnv,
  run: (inspect: DoctorLintPluginStateRunner) => Promise<T>,
  cleanupWarnings?: HealthFinding[],
): Promise<T> {
  let preparation: ReturnType<typeof prepareReadOnlyPluginStateSnapshot> | undefined;
  let prepared: Awaited<ReturnType<typeof prepareReadOnlyPluginStateSnapshot>> | undefined;
  let outcome: { ok: true; value: T } | { ok: false; error: unknown };
  try {
    outcome = {
      ok: true,
      value: await run(async (inspect) => {
        prepared ??= await (preparation ??= prepareReadOnlyPluginStateSnapshot(
          sourceEnv,
          cleanupWarnings,
        ));
        return prepared.run(inspect);
      }),
    };
  } catch (error) {
    outcome = { ok: false, error };
  }
  try {
    await prepared?.close();
  } catch (error) {
    // Report disposal must preserve any detector error already in flight.
    throw new DoctorLintStateSnapshotError(
      outcome.ok
        ? error
        : new AggregateError(
            [outcome.error, error],
            `${scrubDoctorErrorMessage(outcome.error)}; ${scrubDoctorErrorMessage(error)}`,
          ),
    );
  }
  if (!outcome.ok) {
    throw outcome.error;
  }
  return outcome.value;
}

async function prepareReadOnlyPluginStateSnapshot(
  sourceEnv: NodeJS.ProcessEnv,
  cleanupWarnings?: HealthFinding[],
) {
  const sourceDatabasePath = resolveMindCoreStateSqlitePath(sourceEnv);
  const captureStorage = {
    stateDir: getPluginSourceCaptureStorage()?.stateDir ?? resolveStateDir(sourceEnv),
    placement: "temporary" as const,
  };
  const installRoots = resolvePluginInstallRoots(sourceEnv);
  let cleanup: () => Promise<boolean>;
  let privateRoot: string;
  let prepared: Awaited<ReturnType<typeof prepareSqliteReadOnlyLocation>> | undefined;
  try {
    if (fs.existsSync(sourceDatabasePath)) {
      prepared =
        (await forkActiveMindCoreStateDatabaseReadSnapshot({ env: sourceEnv })) ??
        (await prepareSqliteReadOnlyLocation(sourceDatabasePath, {
          preserveSourceArtifacts: true,
          shared: false,
        }));
      privateRoot = path.dirname(prepared.location);
      cleanup = prepared.cleanupAsync;
    } else {
      privateRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mindcore-doctor-lint-state-"));
      cleanup = async () => {
        try {
          await fs.promises.rm(privateRoot, { force: true, recursive: true });
          return true;
        } catch {
          return false;
        }
      };
    }
  } catch (error) {
    throw new DoctorLintStateSnapshotError(error);
  }
  const privateStateDir = path.join(privateRoot, "mindcore-state");
  // Only this owned copy is mutable; source-bound checks keep the enclosing read scope.
  const inspection = artifactPreservingReads.getStore();
  if (inspection) {
    inspection.privateRoots.add(privateStateDir);
  }
  const privateDatabasePath = resolveMindCoreStateSqlitePath({
    ...sourceEnv,
    MINDCORE_STATE_DIR: privateStateDir,
  });
  const privateEnv = {
    ...sourceEnv,
    MINDCORE_CONFIG_PATH: resolveConfigPath(sourceEnv, resolveStateDir(sourceEnv)),
    MINDCORE_STATE_DIR: privateStateDir,
  };
  const close = () =>
    withDoctorLintStateEnv(privateEnv, async () => {
      // Independent owners must both retire, even if one close fails. Retain
      // the snapshot on any failure, without losing an earlier detector error.
      const retirementErrors: unknown[] = [];
      try {
        closeAuthProfileReadPool({ kind: "root", rootPath: privateStateDir });
      } catch (error) {
        retirementErrors.push(error);
      }
      try {
        await closeMindCoreStateDatabaseByPathAsync(privateDatabasePath);
      } catch (error) {
        retirementErrors.push(error);
      }
      if (retirementErrors.length > 0) {
        throw new AggregateError(
          retirementErrors,
          retirementErrors.map((error) => scrubDoctorErrorMessage(error)).join("; "),
        );
      }
      if (!(await cleanup())) {
        const message = "Temporary doctor lint state snapshot cleanup did not complete.";
        if (!cleanupWarnings) {
          throw new Error(message);
        }
        // Only disposal of private bytes is advisory. Preserve the detector's outcome;
        // filtering its later error would lose real findings hidden by cleanup failure.
        recordSnapshotCleanupWarning(cleanupWarnings);
      }
    });
  try {
    fs.mkdirSync(path.dirname(privateDatabasePath), { recursive: true, mode: 0o700 });
    if (prepared) {
      for (const suffix of ["", "-journal", "-shm", "-wal"]) {
        const sourcePath = `${prepared.location}${suffix}`;
        if (fs.existsSync(sourcePath)) {
          fs.renameSync(sourcePath, `${privateDatabasePath}${suffix}`);
        }
      }
    }
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new DoctorLintStateSnapshotError(
        new AggregateError(
          [error, cleanupError],
          `${scrubDoctorErrorMessage(error)}; ${scrubDoctorErrorMessage(cleanupError)}`,
        ),
      );
    }
    throw new DoctorLintStateSnapshotError(error);
  }
  return {
    close,
    run: <T>(inspect: (env: NodeJS.ProcessEnv) => Promise<T>) =>
      withDoctorLintStateEnv(privateEnv, () =>
        withPluginSourceCaptureStorage(captureStorage, () =>
          withDisposableMindCoreStateReads(privateDatabasePath, () =>
            withPluginInstallRoots({ ...installRoots, stateDir: privateStateDir }, () =>
              inspect(privateEnv),
            ),
          ),
        ),
      ),
  };
}

export function recordSnapshotCleanupWarning(warnings: HealthFinding[]): void {
  warnings.push({
    checkId: "core/doctor/lint-state-inspection",
    severity: "warning",
    requirement: "temporary-snapshot-cleanup",
    message: "Temporary doctor lint state snapshot cleanup did not complete.",
    fixHint: "Rerun `mindcore doctor --lint` after the update to check snapshot cleanup.",
  });
}

export async function withDoctorLintStateEnv<T>(
  env: NodeJS.ProcessEnv,
  run: () => Promise<T>,
  selectorMode: "resolved" | "captured" = "resolved",
): Promise<T> {
  const stateDir = resolveStateDir(env);
  // A source scope must preserve absent selectors too: retained workers compare launch facts.
  const overrides =
    selectorMode === "captured"
      ? {
          MINDCORE_CONFIG_PATH: env.MINDCORE_CONFIG_PATH,
          MINDCORE_STATE_DIR: env.MINDCORE_STATE_DIR,
        }
      : {
          MINDCORE_CONFIG_PATH: resolveConfigPath(env, stateDir),
          MINDCORE_STATE_DIR: stateDir,
        };
  const keys = Object.keys(overrides);
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  // Doctor checks run serially. Scope ambient auth/global-store owners together,
  // restoring the enclosing private view even when a detector throws.
  applyProcessEnvKeys(keys, overrides);
  try {
    return await run();
  } finally {
    applyProcessEnvKeys(keys, previous);
  }
}
