import path from "node:path";
import { isMainThread } from "node:worker_threads";
import { resolveStateDir } from "../config/paths.js";
import { assertEngineStoreExecutionAllowed } from "../infra/database-engine/admission-scope.js";
import { isGatewayExternallySupervised } from "../infra/gateway-supervision.js";
import { enableNodeSqliteKyselyStatementCache } from "../infra/kysely-sync.js";
import {
  openNodeSqliteDatabase,
  resolveExistingSqliteFileUri,
  supportsNodeSqliteExtensionLoading,
} from "../infra/node-sqlite.js";
import { registerProcessExitCleanup } from "../infra/process-exit-cleanup.js";
import {
  isPostgresSqlConnection,
  sqlPublicationAnchor,
  type EngineConnection,
} from "../infra/sql-connection.js";
import {
  readSqliteDatabaseIntegrityVerification,
  readSqliteDatabaseCleanCloseRefusal,
} from "../infra/sqlite-database-admission.js";
import { quarantineOrphanedSqliteSidecars } from "../infra/sqlite-files.js";
import {
  isTerminalSqliteIntegrityError,
  type SqliteIntegrityDiagnostics,
  type SqliteIntegrityOperation,
} from "../infra/sqlite-integrity.js";
import { admitSqliteSchema } from "../infra/sqlite-schema-facts.js";
import {
  isSqliteSchemaVersionError,
  readSqliteWriterAppVersion,
} from "../infra/sqlite-user-version.js";
import { prepareSqliteDatabaseDirectory } from "../infra/sqlite-wal-filesystem.js";
import { createSqliteWalReclamationResult } from "../infra/sqlite-wal-reclamation.js";
import {
  configureSqliteConnectionPragmas,
  configureSqlitePreSchemaPragmas,
  type SqliteWalMaintenance,
} from "../infra/sqlite-wal.js";
import { SqliteWorkerOpenRefusedError } from "../infra/sqlite-worker-contract.js";
import { assertExistingDatabaseIdentity } from "../infra/sqlite-worker-identity.js";
import { requestSqliteWorkerOperationAdmission } from "../infra/sqlite-worker-operation-admission.js";
import { normalizeAgentId } from "../routing/session-key.js";
import { VERSION } from "../version.js";
import {
  assertAgentCreationClaimCurrent,
  registerAgentCreationClaimHandle,
  reserveAgentCreationClaimAdmission,
} from "./agent-creation-claim.js";
import { assertAgentDatabaseAdmitted } from "./agent-database-admission.js";
import {
  getAgentDeletionDatabaseCleanup,
  registerAgentDeletionDatabaseCleanup,
} from "./agent-deletion-cleanup.js";
import { assertCanonicalSessionValidationSchema } from "./mindcore-agent-canonical-validation-schema.js";
import { createMindCoreAgentDatabaseAdmissionOwner } from "./mindcore-agent-db-admission.js";
import {
  getMindCoreAgentDatabaseIfOpen,
  retainAgentDatabase,
} from "./mindcore-agent-db-borrower.js";
import type {
  MindCoreAgentDatabase,
  MindCoreAgentDatabaseOptions,
  MindCoreAgentDatabaseRegistrationObserver,
  MindCoreAgentDatabaseRepairAdmission,
} from "./mindcore-agent-db-contract.js";
import { agentEngineInput, openAgentEngineStore } from "./mindcore-agent-db-engine.js";
import {
  assertMindCoreAgentDatabaseIdentity,
  registerMindCoreAgentDatabaseIdentity,
} from "./mindcore-agent-db-identity.js";
import { readAgentDatabaseLeaseProvenance } from "./mindcore-agent-db-lease-provenance.js";
import {
  hasAgentDatabaseMaintenanceAuthority,
  assertMindCoreAgentDatabaseLease,
  claimMindCoreAgentDatabaseLease,
  recordMindCoreAgentDatabaseAdmission,
  releaseMindCoreAgentDatabaseLease,
  type MindCoreAgentIntegrityVerificationReceiver,
  type prepareMindCoreAgentDatabaseWorkerLease,
} from "./mindcore-agent-db-lease.js";
import {
  agentDatabaseLifecycle as cache,
  startAgentDatabaseOpenTiming,
  recordMindCoreAgentDatabaseOpenFailure,
  closeCachedMindCoreAgentDatabase,
  createAgentDatabaseScopeOwnedClose,
  closeMaintenanceAgentDatabase,
  closeMindCoreAgentDatabaseByPathAsync,
  closeMindCoreAgentDatabases,
  refreshAgentDatabaseIdleTimer,
  registerAgentDatabaseHandle,
  retainFailedAgentDatabaseClose,
  revokePendingAgentDatabaseOpen,
  type PendingAgentDatabaseOpen,
} from "./mindcore-agent-db-lifecycle.js";
import { ensureMindCoreAgentDatabasePermissions } from "./mindcore-agent-db-permissions.js";
import { closeIdleMindCoreAgentDatabaseReadOnly } from "./mindcore-agent-db-readonly-scope.js";
import { hasRegisteredMindCoreAgentDatabasePath } from "./mindcore-agent-db-registry-listing.js";
import { registerMindCoreAgentDatabase } from "./mindcore-agent-db-registry.js";
import {
  assertAgentDatabaseResourceAdmission,
  matchesAgentDatabaseReadCandidatePath,
  type MindCoreAgentDatabaseReadCandidateResource,
} from "./mindcore-agent-db-resources.js";
import { agentDatabaseIntegrityBeforeMutationSteps } from "./mindcore-agent-db-schema-admission.js";
import {
  assertCanonicalAgentPersistenceVersion,
  assertCurrentAgentSchemaMetadata,
  assertExistingAgentSchemaOwner,
  assertSupportedAgentSchemaVersion,
  readExistingAgentSchemaMeta,
} from "./mindcore-agent-db-schema-helpers.js";
import { ensureMindCoreAgentSchema } from "./mindcore-agent-db-schema.js";
import { revalidateAgentDatabaseTerminalOpen } from "./mindcore-agent-db-terminal.js";
import {
  adoptMindCoreAgentDatabaseValidation,
  adoptMindCoreAgentDatabaseSchema,
  getMindCoreAgentDatabaseValidation,
  invalidateMindCoreAgentDatabaseValidation,
  publishMindCoreAgentDatabaseSchema,
  hasRevokedMindCoreAgentDatabaseValidation,
  setMindCoreAgentDatabaseValidation,
} from "./mindcore-agent-db-validation-cache.js";
import { resolveMindCoreAgentSqlitePath } from "./mindcore-agent-db.paths.js";
import { registerMindCoreAgentWalMaintenance } from "./mindcore-agent-db.wal.js";
import {
  clearMindCoreDatabaseQuarantine,
  readMindCoreDatabaseQuarantineFailure,
} from "./mindcore-quarantine-store.js";
import { getMindCoreDatabaseMaintenanceScope } from "./mindcore-state-db-async-lifecycle.js";
import type { MindCoreStateDatabaseOptions } from "./mindcore-state-db-contract.js";
import { MINDCORE_SQLITE_BUSY_TIMEOUT_MS } from "./mindcore-state-db.js";
import { resolveMindCoreStateSqlitePath } from "./mindcore-state-db.paths.js";

export {
  MINDCORE_AGENT_SCHEMA_VERSION,
  type MindCoreAgentDatabase,
  type MindCoreAgentDatabaseOptions,
} from "./mindcore-agent-db-contract.js";
export { deferMindCoreAgentPostCommitPublication } from "./mindcore-agent-db-lifecycle.js";
export {
  listMindCoreRegisteredAgentDatabases,
  readMindCoreAgentDatabaseRegistryToken,
} from "./mindcore-agent-db-registry.js";
export { ensureMindCoreAgentDatabaseSchema } from "./mindcore-agent-db-schema.js";
export {
  isIncognitoMindCoreAgentSqlitePath,
  resolveIncognitoMindCoreAgentSqlitePath,
  resolveMindCoreAgentSqlitePath,
} from "./mindcore-agent-db.paths.js";

/**
 * Clear a terminal open failure after doctor rewrites the database file.
 * Returns false when the persisted quarantine row survived; callers must
 * surface that, or the next open re-quarantines the repaired file.
 */
export function clearMindCoreAgentDatabaseOpenFailure(
  pathname: string,
  options: MindCoreStateDatabaseOptions = {},
): boolean {
  const resolvedPath = path.resolve(pathname);
  const cleared = clearMindCoreDatabaseQuarantine(resolvedPath, { env: options.env });
  cache.terminal.clear(resolvedPath);
  return cleared;
}

export type { MindCoreAgentDatabaseWriteAdmission } from "./mindcore-agent-db-admission.js";
export const {
  openMindCoreAgentDatabase,
  openMindCoreAgentDatabaseInWorker,
  runMindCoreAgentWriteTransaction,
  withMindCoreAgentDatabaseAsync,
  withMindCoreAgentDatabaseRuntime,
  withMindCoreAgentDatabaseRuntimeFromExecution,
  withMindCoreAgentDatabaseAdmission,
} = createMindCoreAgentDatabaseAdmissionOwner(openMindCoreAgentDatabaseSteps);

function* openMindCoreAgentDatabaseSteps(
  options: MindCoreAgentDatabaseOptions,
  pending?: PendingAgentDatabaseOpen,
  preparedLease?: ReturnType<typeof prepareMindCoreAgentDatabaseWorkerLease>,
  registrationObserver?: MindCoreAgentDatabaseRegistrationObserver,
  repairAdmission?: MindCoreAgentDatabaseRepairAdmission,
): SqliteIntegrityOperation<MindCoreAgentDatabase> {
  const engineInput = agentEngineInput();
  const integrityCheck = engineInput
    ? undefined
    : (repairAdmission?.integrityCheck ??
      getMindCoreDatabaseMaintenanceScope()?.sqliteIntegrityCheck);
  if (engineInput) {
    assertEngineStoreExecutionAllowed();
  }
  const agentId = normalizeAgentId(options.agentId);
  assertAgentDatabaseAdmitted(agentId, { env: options.env });
  const databaseOptions = { ...options, agentId };
  const pathname = resolveMindCoreAgentSqlitePath(databaseOptions);
  const assertCurrent = (database?: Pick<MindCoreAgentDatabase, "db" | "path">) => {
    repairAdmission?.assertCurrent?.();
    if (repairAdmission?.expectedIdentity) {
      if (database) {
        assertMindCoreAgentDatabaseIdentity(database, repairAdmission.expectedIdentity);
      } else {
        assertExistingDatabaseIdentity(
          pathname,
          repairAdmission.expectedIdentity.key,
          repairAdmission.expectedIdentity.birthtime,
        );
      }
    }
  };
  assertCurrent();
  assertAgentCreationClaimCurrent(databaseOptions);
  getAgentDeletionDatabaseCleanup(databaseOptions)?.assertCurrent();
  // A live successful cache entry is authoritative; failed entries remain only for disposal.
  const opened = getMindCoreAgentDatabaseIfOpen(databaseOptions);
  if (opened) {
    assertCurrent(opened);
    if (preparedLease) {
      throw new Error("A prepared Worker lease cannot adopt an existing agent database handle");
    }
    if (pending?.workerPrepared) {
      adoptMindCoreAgentDatabaseSchema(opened, true, true);
    }
    return opened;
  }
  assertAgentDatabaseResourceAdmission({ agentId, path: pathname });
  if (!pending) {
    revokePendingAgentDatabaseOpen(pathname);
  }
  const cached = cache.databases.get(pathname);
  const allowExtension = !process.permission && supportsNodeSqliteExtensionLoading();
  if (!repairAdmission?.expectedIdentity) {
    quarantineOrphanedSqliteSidecars(pathname);
  }
  // Latched paths are quarantined; every fresh open fails fast here until
  // doctor repairs the file and clears the latch plus the persisted row.
  revalidateAgentDatabaseTerminalOpen(pathname);
  const persistedFailure = readMindCoreDatabaseQuarantineFailure("agent", pathname, {
    env: databaseOptions.env,
  });
  if (persistedFailure) {
    recordMindCoreAgentDatabaseOpenFailure(pathname, persistedFailure);
    throw persistedFailure;
  }
  if (cached) {
    // A closed handle can leave Kysely and WAL helpers cached; clear both before reopening.
    closeCachedMindCoreAgentDatabase(cached);
    cache.databases.delete(pathname);
    cache.failures.delete(pathname);
  }
  // Lease release must retain its original state owner after ambient env changes.
  const leaseEnvironment = {
    ...(options.env ?? process.env),
    MINDCORE_STATE_DIR: resolveStateDir(options.env ?? process.env),
    ...(isGatewayExternallySupervised(options.env ?? process.env)
      ? { MINDCORE_SUPERVISOR_MODE: "external" }
      : {}),
  };
  if (
    preparedLease &&
    (preparedLease.receipt.agentId !== agentId || preparedLease.receipt.path !== pathname)
  ) {
    throw new Error("Prepared agent database lease belongs to another store");
  }
  let reuseIntegrity = false;
  let liveOwnerProvenance: string | undefined;
  const diagnostics: SqliteIntegrityDiagnostics = {};
  const validation = pending?.validation ?? preparedLease?.validation;
  const captureVerification: MindCoreAgentIntegrityVerificationReceiver = (
    runtimeIntegrityAllowed,
    admittedFileProvenance,
  ) => {
    reuseIntegrity = runtimeIntegrityAllowed;
    liveOwnerProvenance = admittedFileProvenance;
  };
  const releaseOptions = { env: leaseEnvironment, initializationAgentPaths: [pathname] };
  assertCurrent();
  const leaseId = preparedLease
    ? preparedLease.claim(captureVerification)
    : claimMindCoreAgentDatabaseLease(
        { agentId, path: pathname, env: leaseEnvironment },
        undefined,
        captureVerification,
      );
  if (pending) {
    pending.assertHeld = () =>
      assertMindCoreAgentDatabaseLease(leaseId, {
        agentId,
        path: pathname,
        env: leaseEnvironment,
      });
  }
  const finishPhase = startAgentDatabaseOpenTiming(
    agentId,
    pathname,
    pending ? "async" : "sync",
    diagnostics,
  );
  let openedDb: EngineConnection | undefined;
  let openedDatabase: MindCoreAgentDatabase | undefined;
  let openedWalMaintenance: SqliteWalMaintenance | undefined;
  let releaseCreationAdmission: (() => void) | undefined;
  try {
    assertCurrent();
    if (preparedLease && !isMainThread) {
      try {
        // Capture proof after stale-lease cleanup, but refuse before opening a native writer.
        requestSqliteWorkerOperationAdmission({
          stage: "prepare",
          facts: { kind: "agent-validation-start", lease: preparedLease.receipt },
        });
      } catch (error) {
        throw new SqliteWorkerOpenRefusedError(error);
      }
    }
    if (!repairAdmission?.expectedIdentity) {
      ensureMindCoreAgentDatabasePermissions(pathname, databaseOptions);
      prepareSqliteDatabaseDirectory(pathname);
    }
    closeIdleMindCoreAgentDatabaseReadOnly(pathname);
    // Ordinary agent state also works with SQLite builds that omit extensions.
    // Trusted borrowers may enable them only when both the runtime and permissions allow it.
    const db = openNodeSqliteDatabase(
      repairAdmission?.expectedIdentity ? resolveExistingSqliteFileUri(pathname) : pathname,
      { allowExtension, timeout: engineInput ? undefined : MINDCORE_SQLITE_BUSY_TIMEOUT_MS },
    );
    openedDb = db;
    let selected: EngineConnection = db;
    registerMindCoreAgentDatabaseIdentity(db, resolveMindCoreStateSqlitePath(leaseEnvironment));
    assertCurrent({ db, path: pathname });
    if (repairAdmission?.expectedIdentity) {
      ensureMindCoreAgentDatabasePermissions(pathname, databaseOptions);
    }
    db.enableLoadExtension(false);
    enableNodeSqliteKyselyStatementCache(db);
    if (preparedLease) {
      // Worker TEMP policy precedes schema/session caches and any exposed connection.
      db.exec("PRAGMA temp_store = FILE");
    }
    finishPhase("open");
    // Physical admission survives idle connection retirement for the process lifetime.
    const validationDatabase = { db, path: pathname, agentId };
    if (validation && !engineInput) {
      adoptMindCoreAgentDatabaseValidation(validationDatabase, validation);
    }
    let isValidatedReopen = Boolean(getMindCoreAgentDatabaseValidation(validationDatabase));
    // Lease history governs first admission; it cannot expire this process's checked file.
    const reuseAdmittedIntegrity =
      reuseIntegrity || (pending?.workerPrepared === true && pending.integrityRevoked !== true);
    let reusedSchema = false;
    let walMaintenance: SqliteWalMaintenance;
    try {
      if (engineInput) {
        if (pending) {
          releaseCreationAdmission = reserveAgentCreationClaimAdmission(
            pending,
            databaseOptions,
            async () => {
              await closeMindCoreAgentDatabaseByPathAsync(pathname, agentId);
            },
          );
        }
        selected = openAgentEngineStore(db, agentId, pathname, false, (connection, error) => {
          selected = openedDb = connection;
          throw error;
        });
        openedDb = selected;
        walMaintenance = {
          checkpoint: () => false,
          stop: async () => {},
          reclaimFreePages: createSqliteWalReclamationResult,
          close: () => true,
        };
        setMindCoreAgentDatabaseValidation({ db: selected, path: pathname, agentId });
        isValidatedReopen = true;
        reusedSchema = true;
      } else {
        reusedSchema = adoptMindCoreAgentDatabaseSchema(
          validationDatabase,
          reuseAdmittedIntegrity,
          pending?.workerPrepared,
        );
        if (!reusedSchema) {
          admitSqliteSchema(db, (userVersion) => {
            assertSupportedAgentSchemaVersion(db, pathname, userVersion);
          });
        }
        const existingSchema = readExistingAgentSchemaMeta(db);
        assertExistingAgentSchemaOwner(existingSchema, agentId, pathname);
        if (reusedSchema) {
          assertCurrentAgentSchemaMetadata(existingSchema, agentId, pathname);
        }
        if (pending) {
          releaseCreationAdmission = reserveAgentCreationClaimAdmission(
            pending,
            databaseOptions,
            async () => {
              await closeMindCoreAgentDatabaseByPathAsync(pathname, agentId);
            },
          );
        }
        // The host grant can revoke transferred proof; decide reuse after it returns.
        diagnostics.integrityGateReason =
          preparedLease?.integrityRevoked === true ||
          pending?.integrityRevoked === true ||
          hasRevokedMindCoreAgentDatabaseValidation(pathname, validation)
            ? "revoked"
            : reuseIntegrity
              ? (readSqliteDatabaseCleanCloseRefusal(db) ?? "no-proof")
              : "lease-class";
        let verification: { verifiedAt: number } | undefined;
        if (diagnostics.integrityGateReason === "revoked") {
          isValidatedReopen = false;
          reusedSchema = false;
        } else if (reuseIntegrity) {
          // Path admission can precede replacement detection; borrow only this native file's proof.
          verification = readSqliteDatabaseIntegrityVerification(db);
        }
        const requiresCurrentVersionConvergence = yield* agentDatabaseIntegrityBeforeMutationSteps(
          db,
          agentId,
          pathname,
          {
            runtimeAdmission: !preparedLease?.startupIntegrityRequired,
            diagnostics,
            verification,
            reuseRuntimeIntegrity:
              (isValidatedReopen && reuseAdmittedIntegrity) ||
              (diagnostics.integrityGateReason === "lease-class" &&
                liveOwnerProvenance !== undefined &&
                // Re-read after the native open: the claim's file must be the one this handle opened.
                readAgentDatabaseLeaseProvenance(pathname) === liveOwnerProvenance),
            admittedSchema: reusedSchema,
            integrityCheck,
            integrityTables: repairAdmission?.integrityTables ?? [],
          },
        );
        assertCurrent(validationDatabase);
        if (!diagnostics.integrityGateOutcome || diagnostics.integrityGateOutcome === "cached") {
          delete diagnostics.integrityGateReason;
        }
        if (isValidatedReopen && (!existingSchema || requiresCurrentVersionConvergence)) {
          // New files and same-version divergence cannot inherit an earlier validation.
          // The existing full path initializes or converges them before exposure.
          invalidateMindCoreAgentDatabaseValidation(pathname, "a reopen that must converge");
          isValidatedReopen = false;
        }
        assertCanonicalAgentPersistenceVersion(db, pathname);
        finishPhase("validation");
        configureSqlitePreSchemaPragmas(db, {
          busyTimeoutMs: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
        });
        walMaintenance = configureSqliteConnectionPragmas(db, {
          busyTimeoutMs: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
          // Native workers already checkpoint on maintenance ticks, outside foreground commits.
          autoCheckpointPages: 0,
          databaseLabel: `mindcore-agent:${agentId}`,
          databasePath: pathname,
          foreignKeys: true,
          synchronous: "NORMAL",
        });
        openedWalMaintenance = walMaintenance;
        finishPhase("configuration");
        assertCurrent(validationDatabase);
        if (
          !existingSchema ||
          requiresCurrentVersionConvergence ||
          (!isValidatedReopen && readSqliteWriterAppVersion(db) !== VERSION)
        ) {
          ensureMindCoreAgentSchema(
            db,
            agentId,
            pathname,
            undefined,
            undefined,
            undefined,
            false,
            integrityCheck,
          );
        }
        finishPhase("schema");
        selected = openAgentEngineStore(db, agentId, pathname);
      }
    } catch (err) {
      if (diagnostics.integrityGateOutcome === "failed") {
        finishPhase("validation");
      }
      openedWalMaintenance?.close();
      if (selected.isOpen) {
        selected.close();
      }
      if (isPostgresSqlConnection(selected) && db.isOpen) {
        db.close();
      }
      const current = cache.databases.get(pathname);
      if (!current || current.db === db) {
        invalidateMindCoreAgentDatabaseValidation(pathname, "a failed open");
      }
      if (
        err instanceof Error &&
        (isSqliteSchemaVersionError(err) || isTerminalSqliteIntegrityError(err))
      ) {
        recordMindCoreAgentDatabaseOpenFailure(pathname, err);
      }
      throw err;
    }
    assertCurrent({ db: selected, path: pathname });
    ensureMindCoreAgentDatabasePermissions(pathname, databaseOptions);
    if (!reusedSchema) {
      admitSqliteSchema(db);
      assertCanonicalSessionValidationSchema(db);
    }
    const database = { agentId, db: selected, path: pathname, walMaintenance };
    openedDatabase = database;
    if (hasAgentDatabaseMaintenanceAuthority()) {
      throw new Error(
        "Agent database maintenance is in progress; retry after mindcore doctor --fix completes.",
      );
    }
    registerAgentDeletionDatabaseCleanup(database, databaseOptions)?.registerClose(
      createAgentDatabaseScopeOwnedClose(database, "Agent deletion cleanup"),
    );
    registerAgentCreationClaimHandle(database, databaseOptions)?.registerClose(
      createAgentDatabaseScopeOwnedClose(database, "Agent creation claim"),
    );
    if (
      !isValidatedReopen ||
      !hasRegisteredMindCoreAgentDatabasePath(database, { env: options.env })
    ) {
      assertCurrent(database);
      registerMindCoreAgentDatabase(
        {
          agentId,
          path: pathname,
          env: options.env,
          schemaVersion: readExistingAgentSchemaMeta(selected)?.schemaVersion ?? undefined,
          // Bounded admission retains process proof without minting a FULL receipt or seal.
          // Temporary QUICK repair handles still cannot publish runtime admission.
          admittedDb:
            integrityCheck === "quick" && diagnostics.integrityGateOutcome !== "pending"
              ? undefined
              : selected,
        },
        registrationObserver,
      );
    } else if (!reusedSchema) {
      publishMindCoreAgentDatabaseSchema(database);
    }
    cache.terminal.clear(pathname);
    // Safety net for processes that end without an orderly close: agent DBs have
    // no shutdown owner like the ACP/gateway state DB closes. Closing unregisters.
    cache.unregisterExitClose ??= registerProcessExitCleanup(closeMindCoreAgentDatabases);
    finishPhase("registration");
    registerAgentDatabaseHandle(database, leaseId, leaseEnvironment);
    assertCurrent(database);
    recordMindCoreAgentDatabaseAdmission(leaseId, {
      agentId,
      path: pathname,
      env: leaseEnvironment,
    });
    refreshAgentDatabaseIdleTimer(database);
    if (isMainThread) {
      registerMindCoreAgentWalMaintenance(database, leaseEnvironment);
    }
    getMindCoreDatabaseMaintenanceScope()?.own(database.db, "agent-handles", () =>
      closeMaintenanceAgentDatabase(database),
    );
    releaseCreationAdmission?.();
    return database;
  } catch (error) {
    // The host releases a refused prepared worker's lease after native exit.
    const deferLeaseRelease =
      preparedLease !== undefined && !isMainThread && error instanceof SqliteWorkerOpenRefusedError;
    let closeError: unknown;
    if (openedDatabase) {
      try {
        closeCachedMindCoreAgentDatabase(openedDatabase);
      } catch (caught) {
        closeError = caught;
      }
    }
    if (openedDb && (openedDb.isOpen || sqlPublicationAnchor(openedDb).isOpen)) {
      const successor = cache.databases.get(pathname);
      if (pending && successor && successor.db !== openedDb) {
        // A synchronous opener may supersede pending work. Retain failed cleanup
        // with its original native owner; never overwrite the replacement cache/lease.
        const retainedDb = openedDb;
        retainFailedAgentDatabaseClose(agentId, pathname, () => {
          openedWalMaintenance?.close();
          if (retainedDb.isOpen) {
            retainedDb.close();
          }
          const anchor = sqlPublicationAnchor(retainedDb);
          if (isPostgresSqlConnection(retainedDb) && anchor.isOpen) {
            anchor.close();
          }
          releaseMindCoreAgentDatabaseLease(leaseId, releaseOptions);
        });
        throw error;
      }
      invalidateMindCoreAgentDatabaseValidation(pathname, "an open that retained its database");
      const retainedDatabase =
        openedDatabase ??
        ({
          agentId,
          db: openedDb,
          path: pathname,
          walMaintenance: openedWalMaintenance ?? {
            checkpoint: () => false,
            stop: async () => {},
            reclaimFreePages: createSqliteWalReclamationResult,
            close: () => false,
          },
        } satisfies MindCoreAgentDatabase);
      // Failed opens remain disposal-owned but cannot become successful cache hits.
      cache.databases.set(pathname, retainedDatabase);
      refreshAgentDatabaseIdleTimer(retainedDatabase);
      cache.leases.set(pathname, { leaseId, env: leaseEnvironment });
      cache.failures.set(pathname, closeError ?? error);
      getMindCoreDatabaseMaintenanceScope()?.own(retainedDatabase.db, "agent-handles", () =>
        closeMaintenanceAgentDatabase(retainedDatabase),
      );
      cache.unregisterExitClose ??= registerProcessExitCleanup(closeMindCoreAgentDatabases);
    } else if (!deferLeaseRelease) {
      const closeOutcome = error instanceof SqliteWorkerOpenRefusedError ? "read-only" : undefined;
      try {
        releaseMindCoreAgentDatabaseLease(leaseId, releaseOptions, closeOutcome);
      } catch (releaseError) {
        retainFailedAgentDatabaseClose(agentId, pathname, () =>
          releaseMindCoreAgentDatabaseLease(leaseId, releaseOptions, closeOutcome),
        );
        throw releaseError;
      }
    }
    throw closeError ?? error;
  }
}

/** Retain the exact verified connection across awaits; explicit disposal still revokes it. */
export function borrowMindCoreAgentDatabase(options: MindCoreAgentDatabaseOptions): {
  db: EngineConnection;
  release: () => void;
} {
  const { db } = openMindCoreAgentDatabase(options);
  return { db, release: retainAgentDatabase(db) };
}

export function isMindCoreAgentDatabaseOpen(pathname: string): boolean {
  return cache.databases.get(path.resolve(pathname))?.db.isOpen === true;
}

/** Pin only admitted native readers already present in captured discovery families. */
export function retainMindCoreAgentDatabaseReadCandidates(
  candidates: readonly Pick<MindCoreAgentDatabaseReadCandidateResource, "path" | "scope">[],
  env: NodeJS.ProcessEnv,
): { databases: readonly MindCoreAgentDatabase[]; release: () => void } {
  const retained: Array<{ database: MindCoreAgentDatabase; release: () => void }> = [];
  const release = () => {
    for (const reader of retained.toReversed()) {
      reader.release();
    }
  };
  try {
    for (const database of cache.databases.values()) {
      if (
        !database.db.isOpen ||
        database.db.isTransaction ||
        !candidates.some((candidate) =>
          matchesAgentDatabaseReadCandidatePath(candidate, database.path),
        )
      ) {
        continue;
      }
      let admitted: MindCoreAgentDatabase | undefined;
      try {
        admitted = getMindCoreAgentDatabaseIfOpen({
          agentId: database.agentId,
          path: database.path,
          env,
        });
      } catch {
        // A refused cached writer cannot supply a read continuation. Fresh reads
        // retain the existing independent read-only schema and ownership checks.
        continue;
      }
      if (admitted === database) {
        retained.push({ database, release: retainAgentDatabase(database.db) });
      }
    }
    return { databases: retained.map(({ database }) => database), release };
  } catch (error) {
    release();
    throw error;
  }
}

export {
  closeMindCoreAgentDatabaseByPath,
  closeMindCoreAgentDatabaseByPathAsync,
  closeMindCoreAgentDatabasesForTest,
  closeMindCoreAgentDatabasesAsync,
  settleMindCoreAgentDatabaseWorkerClose,
} from "./mindcore-agent-db-lifecycle.js";

export { getMindCoreAgentDatabaseIfOpen } from "./mindcore-agent-db-borrower.js";
export { inspectMindCoreAgentDatabaseOwner } from "./mindcore-agent-db-owner-read.js";
