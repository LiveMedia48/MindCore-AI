import { resolveSqliteTranscriptArchiveDirectory } from "../config/sessions/session-accessor.sqlite-scope.js";
import { reconcileSessionTranscriptIndexInTransaction } from "../config/sessions/session-transcript-index.js";
import {
  AGENT_MEDIA_SCHEMA_VERSION,
  AGENT_STORAGE_SCHEMA_VERSION,
  AGENT_TRAJECTORY_STORAGE_SCHEMA_VERSION,
  MEDIA_ROWS_MIGRATION_META_KEY,
} from "../state/mindcore-agent-db-contract.js";
import { agentEngineInput } from "../state/mindcore-agent-db-engine.js";
import {
  invalidateMindCoreAgentDatabaseIntegrityBeforeMutation,
  renewAgentDatabaseMaintenanceAuthorityIfPresent,
} from "../state/mindcore-agent-db-lease.js";
import { agentDatabaseLifecycle } from "../state/mindcore-agent-db-lifecycle.js";
import { assertAgentDatabaseMaintenanceAuthority } from "../state/mindcore-agent-db-maintenance-authority.js";
import { withAgentDatabaseMaintenanceLease } from "../state/mindcore-agent-db-maintenance-lease.js";
import {
  assertMindCoreAgentDatabaseForMaintenance,
  assertMindCoreAgentDatabaseOwner,
} from "../state/mindcore-agent-db-maintenance.js";
import { migrateMindCoreAgentDatabaseToMediaPrerequisiteSchemaSteps } from "../state/mindcore-agent-db-media-migration.js";
import {
  registerMindCoreAgentDatabase,
  unregisterMindCoreAgentDatabase,
} from "../state/mindcore-agent-db-registry.js";
import { admitMindCoreAgentDatabaseSchema } from "../state/mindcore-agent-db-schema-admission.js";
import {
  assertMindCoreAgentSchemaContains,
  assertSupportedAgentSchemaVersion,
  getMindCoreAgentMigrationSchema,
  hasPendingCurrentVersionAgentDatabaseMigration,
} from "../state/mindcore-agent-db-schema-helpers.js";
import {
  ensureMindCoreAgentDatabaseSchemaSteps,
  ensureMindCoreAgentSchema,
} from "../state/mindcore-agent-db-schema.js";
import { assertSupportedAgentMigrationSchemas } from "../state/mindcore-agent-db-session-migrations.js";
import type { DB as MindCoreAgentKyselyDatabase } from "../state/mindcore-agent-db.generated.js";
import {
  MINDCORE_AGENT_SCHEMA_VERSION,
  clearMindCoreAgentDatabaseOpenFailure,
} from "../state/mindcore-agent-db.js";
import { AGENT_FTS_SCHEMAS } from "../state/mindcore-agent-fts-schema.js";
import { readMindCoreDatabaseQuarantineFailure } from "../state/mindcore-quarantine-store.js";
import { getMindCoreDatabaseMaintenanceScope } from "../state/mindcore-state-db-async-lifecycle.js";
import { MINDCORE_SQLITE_BUSY_TIMEOUT_MS } from "../state/mindcore-state-db.js";
import type { MindCoreStateLeaseContext } from "../state/mindcore-state-lease.js";
import { VERSION } from "../version.js";
import { isTruthyEnvValue } from "./env.js";
import { formatErrorMessage } from "./errors.js";
import {
  executeSqliteQuerySync,
  getNodeSqliteKysely,
  enableNodeSqliteKyselyStatementCache,
} from "./kysely-sync.js";
import { openNodeSqliteDatabase } from "./node-sqlite.js";
import { formatSchemaMigrationFailure, SCHEMA_RECOVERY } from "./schema-migration-diagnostics.js";
import { readSqliteDatabaseIntegrityVerification } from "./sqlite-database-admission.js";
import {
  backupDoctorSqliteRepair,
  repairDoctorSqliteIndexCorruptionAsync,
} from "./sqlite-index-recovery.js";
import { repairCanonicalSqliteIndexes } from "./sqlite-index-schema.js";
import { runSqliteIntegrityOperationInWorker } from "./sqlite-integrity-operation.js";
import {
  assertSqliteIntegrity,
  isTerminalSqliteIntegrityError,
  sqliteIntegrityCheckSteps,
} from "./sqlite-integrity.js";
import { configureSqliteMaintenanceCache } from "./sqlite-maintenance-cache.js";
import { refreshSqlitePlannerStatistics } from "./sqlite-planner-statistics.js";
import { resolveSqliteInspectionSignal } from "./sqlite-readonly-worker-context.js";
import { runSqliteImmediateTransactionSync } from "./sqlite-transaction.js";
import { readSqliteUserVersion } from "./sqlite-user-version.js";
import { planUnchangedAgentDatabases } from "./state-migrations.agent-database-plan.js";
import { createMigrationDatabaseHandle } from "./state-migrations.agent-database.js";
import { formatAgentDatabaseCorruptionRepairHint } from "./state-migrations.agent-owner-guidance.js";
import { recoverMisplacedAgentDatabaseCopies } from "./state-migrations.agent-owner-recovery.js";
import { migrateLegacyTranscriptArchiveFiles } from "./state-migrations.media-persistence-archive-source.js";
import {
  mediaRowsNeedMigration,
  scanTranscriptRows,
  scanTrajectoryRows,
} from "./state-migrations.media-persistence-database.js";
import {
  hasMediaRowsMigrationReceipt,
  inspectPostgresMediaPersistence,
} from "./state-migrations.media-persistence-inspection.js";
import {
  prepareAgentDatabaseMigrationDiscovery,
  agentDatabaseMigrationAdvisory,
  resolveAgentDatabaseMigrationTargets,
  type AgentDatabaseMigrationTarget,
  type PreparedAgentDatabaseMigrationDiscovery,
} from "./state-migrations.media-persistence-targets.js";
import { transformMediaArchiveContent } from "./state-migrations.media-persistence-transform.js";
import { repairDoctorSessionWindowOrphans } from "./state-migrations.session-window-repair.js";
import {
  MEDIA_ARCHIVE_VERIFICATION_KEY,
  migrateCanonicalTranscriptArchives,
} from "./state-migrations.transcript-directives-archives.js";
import type { MigrationMessages } from "./state-migrations.types.js";
import { createUpdateErrorFact } from "./update-failure-facts.js";
import { Utf8InputError } from "./utf8-input.js";

const PREVIOUS_MEDIA_SCHEMA_VERSION = AGENT_MEDIA_SCHEMA_VERSION - 1;

type MediaMigrationDatabase = Pick<MindCoreAgentKyselyDatabase, "schema_meta">;

async function migrateAgentDatabase(params: {
  agentId: string;
  canonicalArchivePaths: Set<string>;
  changes: string[];
  env: NodeJS.ProcessEnv;
  pathname: string;
  maintenance: MindCoreStateLeaseContext;
  preparedArchives?: ReadonlySet<string>;
  migratedFromVersion?: number;
  integrityCheck?: "quick" | "full";
  sessionEntryStatePrepared: boolean;
}) {
  if (agentEngineInput()) {
    return inspectPostgresMediaPersistence(params);
  }
  const { pathname, integrityCheck: check = "quick", migratedFromVersion } = params;
  const database = openNodeSqliteDatabase(pathname);
  const schemaWarnings: string[] = [];
  const schemaOptions = {
    agentId: params.agentId,
    path: params.pathname,
    env: params.env,
    integrityCheck: params.integrityCheck,
    // Register with the admitted handle; registering after close revokes its proof.
    register: true,
    onMigrationWarning: (warning: string) => schemaWarnings.push(warning),
  };
  const runSchema = (operation: Parameters<typeof runSqliteIntegrityOperationInWorker>[0]) =>
    runSqliteIntegrityOperationInWorker(operation, {
      busyTimeoutMs: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
      signal: params.maintenance.signal,
      beforeResume: () => assertAgentDatabaseMaintenanceAuthority(params.maintenance),
    });
  try {
    configureSqliteMaintenanceCache(database);
    database.exec(`PRAGMA busy_timeout = ${MINDCORE_SQLITE_BUSY_TIMEOUT_MS};`);
    enableNodeSqliteKyselyStatementCache(database);
    let metadata = assertMindCoreAgentDatabaseOwner(database, params);
    assertSupportedAgentSchemaVersion(database, params.pathname);
    let userVersion = readSqliteUserVersion(database);
    if (userVersion < MINDCORE_AGENT_SCHEMA_VERSION) {
      assertSupportedAgentMigrationSchemas(database, params.pathname, userVersion);
    }
    if (
      isTruthyEnvValue(params.env.MINDCORE_UPDATE_IN_PROGRESS) &&
      userVersion === MINDCORE_AGENT_SCHEMA_VERSION &&
      !hasPendingCurrentVersionAgentDatabaseMigration(database) &&
      !agentDatabaseLifecycle.terminal.peek(params.pathname) &&
      !readMindCoreDatabaseQuarantineFailure("agent", params.pathname, {
        env: params.env,
        fresh: true,
      }) &&
      !assertMindCoreAgentDatabaseForMaintenance(database, {
        agentId: params.agentId,
        pathname: params.pathname,
        allowStartupIndexRepair: true,
      })
    ) {
      // Unchanged stores keep their clean-close proof. Explicit Doctor owns
      // content repairs; an update only prepares stores needing migration.
      registerMindCoreAgentDatabase(schemaOptions);
      return {
        deferred: true,
        rewrittenSessions: 0,
        rewrittenTrajectoryRows: 0,
        rewrittenArchives: 0,
        warnings: [],
        initialVersion: userVersion,
        finalVersion: userVersion,
      };
    }
    if (migratedFromVersion === undefined) {
      invalidateMindCoreAgentDatabaseIntegrityBeforeMutation(params.pathname);
    }
    const initialVersion = migratedFromVersion ?? userVersion;
    let preserved = false;
    const prepareRewrite = async () => {
      if (!preserved) {
        const backup = await backupDoctorSqliteRepair(params.pathname, "media-persistence");
        assertAgentDatabaseMaintenanceAuthority(params.maintenance);
        preserved = true;
        params.changes.push(`Saved pre-repair SQLite backup: ${backup}`);
      }
    };
    // The prerequisite can add derived schema before media rows are scanned.
    if (userVersion <= PREVIOUS_MEDIA_SCHEMA_VERSION) {
      assertAgentDatabaseMaintenanceAuthority(params.maintenance);
      await prepareRewrite();
    }
    const prepareSchema = async () => {
      userVersion = readSqliteUserVersion(database);
      if (userVersion <= PREVIOUS_MEDIA_SCHEMA_VERSION) {
        await runSchema(
          migrateMindCoreAgentDatabaseToMediaPrerequisiteSchemaSteps(database, schemaOptions),
        );
        metadata = assertMindCoreAgentDatabaseOwner(database, params);
        userVersion = readSqliteUserVersion(database);
      }
      if (metadata.schemaVersion !== userVersion) {
        throw new Error(
          `${params.pathname} metadata schema version ${metadata.schemaVersion ?? "invalid"} does not match ${userVersion}`,
        );
      }
      if (userVersion >= AGENT_MEDIA_SCHEMA_VERSION) {
        // The canonical owner admits supported versions and converges additive schema.
        if (migratedFromVersion !== undefined) {
          // Tolerated FTS damage has no clean receipt and must reach index repair.
          if (!readSqliteDatabaseIntegrityVerification(database)) {
            await runSchema(sqliteIntegrityCheckSteps(database, pathname, undefined, { check }));
          }
          ensureMindCoreAgentSchema(database, params.agentId, params.pathname);
          const admittedDb = admitMindCoreAgentDatabaseSchema(database, schemaOptions);
          registerMindCoreAgentDatabase({ ...schemaOptions, admittedDb });
        } else {
          await runSchema(ensureMindCoreAgentDatabaseSchemaSteps(database, schemaOptions));
        }
        userVersion = readSqliteUserVersion(database);
      }
    };
    let integrityChanges: string[] = [];
    try {
      await prepareSchema();
    } catch (error) {
      if (!(error instanceof Error) || !isTerminalSqliteIntegrityError(error)) {
        throw error;
      }
      // Only proven integrity failure needs Doctor's preserving repair transaction.
      const assertCurrent = () => {
        assertAgentDatabaseMaintenanceAuthority(params.maintenance);
        assertMindCoreAgentDatabaseOwner(database, params);
      };
      integrityChanges = await repairDoctorSqliteIndexCorruptionAsync(database, params.pathname, {
        ftsSchemas: AGENT_FTS_SCHEMAS,
        label: `agent ${params.agentId}`,
        assertCurrent,
      });
      if (integrityChanges.length === 0) {
        integrityChanges = await repairDoctorSessionWindowOrphans(
          database,
          params.pathname,
          assertCurrent,
        );
      }
      params.changes.push(...integrityChanges);
      await prepareSchema();
    }
    if (
      integrityChanges.length > 0 ||
      agentDatabaseLifecycle.terminal.peek(params.pathname) ||
      readMindCoreDatabaseQuarantineFailure("agent", params.pathname, {
        env: params.env,
        fresh: true,
      })
    ) {
      runSqliteImmediateTransactionSync(
        database,
        () => {
          if (integrityChanges.length === 0) {
            assertSqliteIntegrity(database, params.pathname);
          }
          assertAgentDatabaseMaintenanceAuthority();
          assertMindCoreAgentDatabaseOwner(database, params);
          if (!clearMindCoreAgentDatabaseOpenFailure(params.pathname, { env: params.env })) {
            throw new Error(
              `Repaired ${params.pathname}, but its quarantine record could not be cleared.`,
            );
          }
        },
        {
          databaseLabel: params.pathname,
          operationLabel: "media-persistence.quarantine-clear",
        },
      );
    }
    if (initialVersion >= AGENT_MEDIA_SCHEMA_VERSION && userVersion > initialVersion) {
      // Version migrations own only their declared tables. Historical content
      // repair remains a separate same-version Doctor operation.
      return {
        deferred: true,
        rewrittenSessions: 0,
        rewrittenTrajectoryRows: 0,
        rewrittenArchives: 0,
        warnings: schemaWarnings,
        initialVersion,
        finalVersion: userVersion,
      };
    }
    const legacyTextStorage = userVersion < AGENT_STORAGE_SCHEMA_VERSION;
    if (!legacyTextStorage && !params.sessionEntryStatePrepared) {
      return {
        deferred: true,
        entryStatePreparationRequired: true,
        rewrittenSessions: 0,
        rewrittenTrajectoryRows: 0,
        rewrittenArchives: 0,
        warnings: schemaWarnings,
        initialVersion,
        finalVersion: userVersion,
      };
    }
    const mediaSchemaUpgrade = userVersion === PREVIOUS_MEDIA_SCHEMA_VERSION;
    const assertMediaSchemaMigration = () => {
      if (!mediaSchemaUpgrade) {
        return;
      }
      assertAgentDatabaseMaintenanceAuthority();
      getMindCoreDatabaseMaintenanceScope()?.assertAgentSchemaMigration({
        agentId: params.agentId,
        path: params.pathname,
        foundVersion: userVersion,
        supportedVersion: AGENT_MEDIA_SCHEMA_VERSION,
      });
    };
    assertMediaSchemaMigration();
    const schemaMode = userVersion < MINDCORE_AGENT_SCHEMA_VERSION ? "legacy" : "current";
    const schemaSql = getMindCoreAgentMigrationSchema(userVersion);
    if (userVersion === PREVIOUS_MEDIA_SCHEMA_VERSION) {
      repairCanonicalSqliteIndexes(database, params.pathname, schemaSql, {
        integrity: { check: params.integrityCheck ?? "quick" },
        validateAfterRepair: () =>
          assertMindCoreAgentSchemaContains(database, params.pathname, schemaSql, schemaMode),
      });
    }
    assertMindCoreAgentSchemaContains(database, params.pathname, schemaSql, schemaMode);
    const db = getNodeSqliteKysely<MediaMigrationDatabase>(database);
    let rewritten = { rewrittenSessions: 0, rewrittenTrajectoryRows: 0 };
    if (mediaSchemaUpgrade || !hasMediaRowsMigrationReceipt(database)) {
      const changedLegacySessions = new Set<string>();
      const owner = createMigrationDatabaseHandle(database, params.agentId, params.pathname);
      const needsRowRewrite =
        preserved ||
        (await mediaRowsNeedMigration(database, params.pathname, {
          transcriptLegacyTextStorage: legacyTextStorage,
          trajectoryLegacyTextStorage: userVersion < AGENT_TRAJECTORY_STORAGE_SCHEMA_VERSION,
          signal:
            resolveSqliteInspectionSignal(params.maintenance.signal) ?? params.maintenance.signal,
        }));
      // The held maintenance lease excludes supported writers through receipt publication.
      assertAgentDatabaseMaintenanceAuthority(params.maintenance);
      if (needsRowRewrite) {
        await prepareRewrite();
      }
      rewritten = runSqliteImmediateTransactionSync(
        database,
        () => {
          assertAgentDatabaseMaintenanceAuthority(params.maintenance);
          assertMediaSchemaMigration();
          const rewrittenSessions = needsRowRewrite
            ? scanTranscriptRows({
                database,
                pathname: params.pathname,
                writer: owner,
                legacyTextStorage,
                onChangedSession: legacyTextStorage
                  ? (sessionId) => {
                      changedLegacySessions.add(sessionId);
                    }
                  : undefined,
              })
            : 0;
          const rewrittenTrajectoryRows = needsRowRewrite
            ? scanTrajectoryRows({
                database,
                pathname: params.pathname,
                legacyTextStorage: userVersion < AGENT_TRAJECTORY_STORAGE_SCHEMA_VERSION,
              })
            : 0;
          if (mediaSchemaUpgrade) {
            database.exec(`PRAGMA user_version = ${AGENT_MEDIA_SCHEMA_VERSION};`);
            executeSqliteQuerySync(
              database,
              db
                .updateTable("schema_meta")
                .set({
                  app_version: VERSION,
                  schema_version: AGENT_MEDIA_SCHEMA_VERSION,
                  updated_at: Date.now(),
                })
                .where("meta_key", "=", "primary"),
            );
          }
          // Current writers canonicalize media. Unsupported direct writes after
          // completion do not reopen this historical pass.
          const now = Date.now();
          executeSqliteQuerySync(
            database,
            db
              .insertInto("schema_meta")
              .values({
                meta_key: MEDIA_ROWS_MIGRATION_META_KEY,
                role: "agent",
                agent_id: params.agentId,
                schema_version: 1,
                app_version: VERSION,
                created_at: now,
                updated_at: now,
              })
              .onConflict((conflict) => conflict.column("meta_key").doNothing()),
          );
          assertAgentDatabaseMaintenanceAuthority(params.maintenance);
          assertMediaSchemaMigration();
          return { rewrittenSessions, rewrittenTrajectoryRows };
        },
        {
          busyTimeoutMs: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
          databaseLabel: params.pathname,
          operationLabel: "media-persistence-retirement",
        },
      );
      if (mediaSchemaUpgrade) {
        await runSchema(ensureMindCoreAgentDatabaseSchemaSteps(database, schemaOptions));
        userVersion = readSqliteUserVersion(database);
      }
      if (changedLegacySessions.size > 0) {
        runSqliteImmediateTransactionSync(
          database,
          () => {
            assertAgentDatabaseMaintenanceAuthority();
            for (const sessionId of changedLegacySessions) {
              renewAgentDatabaseMaintenanceAuthorityIfPresent();
              reconcileSessionTranscriptIndexInTransaction(database, sessionId);
            }
            assertAgentDatabaseMaintenanceAuthority();
          },
          {
            busyTimeoutMs: MINDCORE_SQLITE_BUSY_TIMEOUT_MS,
            databaseLabel: params.pathname,
            operationLabel: "media-persistence-projection",
          },
        );
      }
    }
    const archives = await migrateCanonicalTranscriptArchives({
      agentId: params.agentId,
      database,
      pathname: params.pathname,
      signal: params.maintenance.signal,
      start: { generation: "", sessionId: "" },
      verification: { key: MEDIA_ARCHIVE_VERIFICATION_KEY, prepared: params.preparedArchives },
      onArchive: (archivePath) => params.canonicalArchivePaths.add(archivePath),
      prepareRewrite,
      transformLine: transformMediaArchiveContent,
    });
    refreshSqlitePlannerStatistics(database);
    return {
      deferred: false,
      ...rewritten,
      ...archives,
      warnings: [...schemaWarnings, ...archives.warnings],
      initialVersion,
      finalVersion: userVersion,
    };
  } finally {
    database.close();
  }
}

/** Doctor-only migration from top-level Media* transcript fields to canonical facts. */
export async function migrateLegacyMediaPersistence(
  params: {
    configuredAgentDatabaseTargets?: readonly { agentId: string; path: string }[];
    preparedDiscovery?: PreparedAgentDatabaseMigrationDiscovery;
    integrityCheck?: "quick" | "full";
    reuseCleanCloseIntegrity?: boolean;
    onPreparedRepairTargets?: (targets: readonly AgentDatabaseMigrationTarget[]) => void;
    onAdmittedTargets?: (targets: readonly AgentDatabaseMigrationTarget[]) => void;
    isSessionEntryStatePrepared?: (target: AgentDatabaseMigrationTarget) => boolean;
    prepareSessionEntryState?: (
      target: AgentDatabaseMigrationTarget,
    ) => Promise<{ completed: boolean; changes: string[] }>;
    env?: NodeJS.ProcessEnv;
  } = {},
): Promise<MigrationMessages> {
  const inspectionSignal = resolveSqliteInspectionSignal();
  inspectionSignal?.throwIfAborted();
  const env = params.env ?? process.env;
  const changes: string[] = [];
  const warnings: string[] = [];
  const notices: string[] = [];
  let leaseLoss: MigrationMessages["leaseLoss"];
  let recoverableWarningCount = 0;
  const refusedAgentDatabasePaths: string[] = [];
  const recoveredAgentDatabasePaths = new Set<string>();
  const preparedRepairTargets: AgentDatabaseMigrationTarget[] = [];
  const admittedTargets: AgentDatabaseMigrationTarget[] = [];
  try {
    const preparedDiscovery = prepareAgentDatabaseMigrationDiscovery({
      env,
      configuredAgentDatabaseTargets: params.configuredAgentDatabaseTargets ?? [],
      preparedDiscovery: params.preparedDiscovery,
    });
    const advisory = agentDatabaseMigrationAdvisory(preparedDiscovery.discovery);
    if (advisory) {
      params.onPreparedRepairTargets?.([]);
      return advisory;
    }
    // Read-only first: a database whose every condition is none is not opened for
    // writing, leased or unsealed. Any other answer runs the pass below unchanged.
    const unchanged = await planUnchangedAgentDatabases({
      env,
      configuredAgentDatabaseTargets: params.configuredAgentDatabaseTargets ?? [],
      preparedDiscovery,
      integrityCheck: params.integrityCheck,
      reuseCleanCloseIntegrity: params.reuseCleanCloseIntegrity,
      isSessionEntryStatePrepared: params.prepareSessionEntryState
        ? (target) => params.isSessionEntryStatePrepared?.(target) === true
        : undefined,
    });
    // The full pass of an unchanged current database finishes admitted and undeferred.
    const recordUnchanged = (entry: AgentDatabaseMigrationTarget) => {
      preparedRepairTargets.push(entry);
      admittedTargets.push(entry);
    };
    if (unchanged.all) {
      unchanged.targets.forEach(recordUnchanged);
      params.onPreparedRepairTargets?.(preparedRepairTargets);
      params.onAdmittedTargets?.(admittedTargets);
      return { changes, warnings };
    }
    const { discovery, recoveries } = await withAgentDatabaseMaintenanceLease(
      { env, processBound: true },
      async (maintenance) => {
        (resolveSqliteInspectionSignal(maintenance.signal) ?? maintenance.signal).throwIfAborted();
        const discovered = resolveAgentDatabaseMigrationTargets({
          changes,
          configuredAgentDatabaseTargets: params.configuredAgentDatabaseTargets ?? [],
          env,
          warnings,
          preparedDiscovery,
        });
        recoverableWarningCount = discovered.recoverableWarningCount;
        if (discovered.pendingDeletionTargets.length > 0) {
          const { preparePendingAgentDeletionDatabasesForMaintenance } =
            await import("../state/mindcore-agent-db-maintenance.js");
          changes.push(
            ...(await preparePendingAgentDeletionDatabasesForMaintenance(
              { targets: discovered.pendingDeletionTargets, env },
              maintenance,
            )),
          );
        }
        const recovered = recoverMisplacedAgentDatabaseCopies({
          targets: discovered.targets,
          maintenance,
        });
        for (const entry of discovered.targets) {
          if (recovered.get(entry.path)?.recovered) {
            maintenance.assertOwned();
            unregisterMindCoreAgentDatabase({ agentId: entry.agentId, env, path: entry.path });
          }
        }
        return { discovery: discovered, recoveries: recovered };
      },
    );
    const seenPaths = new Set<string>();
    const archiveDirectories = new Set<string>();
    const canonicalArchivePaths = new Set<string>();
    const refusedArchiveDirectories = new Set<string>();
    for (const entry of discovery.targets) {
      inspectionSignal?.throwIfAborted();
      const pathname = entry.path;
      const recovery = recoveries.get(pathname);
      if (recovery) {
        warnings.push(recovery.warning);
        if (recovery.recovered) {
          recoveredAgentDatabasePaths.add(pathname);
          recoveredAgentDatabasePaths.add(entry.realPath);
          recoverableWarningCount += 1;
        } else {
          refusedAgentDatabasePaths.push(pathname);
          refusedArchiveDirectories.add(
            resolveSqliteTranscriptArchiveDirectory({ agentId: entry.agentId, path: pathname }),
          );
        }
        continue;
      }
      if (seenPaths.has(entry.realPath)) {
        continue;
      }
      seenPaths.add(entry.realPath);
      if (unchanged.has(entry)) {
        recordUnchanged(entry);
        continue;
      }
      try {
        const migrateWithLease = (sessionEntryStatePrepared: boolean) =>
          withAgentDatabaseMaintenanceLease({ env, processBound: true }, async (maintenance) => {
            const result = await migrateAgentDatabase({
              agentId: entry.agentId,
              changes,
              env,
              canonicalArchivePaths,
              pathname,
              maintenance,
              integrityCheck: params.integrityCheck,
              preparedArchives: preparedDiscovery.preparedTranscriptArchives,
              migratedFromVersion: preparedDiscovery.versionMigrations?.find(
                (migration) => migration.path === pathname,
              )?.foundVersion,
              sessionEntryStatePrepared,
            });
            maintenance.assertOwned();
            return result;
          });
        let result = await migrateWithLease(
          !params.prepareSessionEntryState || params.isSessionEntryStatePrepared?.(entry) === true,
        );
        if ("entryStatePreparationRequired" in result && params.prepareSessionEntryState) {
          // The normal entry writer owns its own maintenance admission and backup.
          // Let the media lease settle before that writer runs, then re-admit media once.
          const preparation = await params.prepareSessionEntryState(entry);
          changes.push(...preparation.changes);
          if (preparation.completed) {
            const resumed = await migrateWithLease(true);
            result = {
              ...resumed,
              warnings: [...result.warnings, ...resumed.warnings],
            };
          }
        }
        if (!result.deferred) {
          archiveDirectories.add(
            resolveSqliteTranscriptArchiveDirectory({
              agentId: entry.agentId,
              path: pathname,
            }),
          );
        }
        warnings.push(...result.warnings);
        recoverableWarningCount += result.warnings.length;
        const schemaAdvanced = result.finalVersion > result.initialVersion;
        if (
          schemaAdvanced &&
          !preparedDiscovery.versionMigrations?.some((migration) => migration.path === pathname)
        ) {
          changes.push(
            `Upgraded agent database schema in ${pathname}: v${result.initialVersion} -> v${result.finalVersion}.`,
          );
        }
        if (result.rewrittenSessions > 0 || result.rewrittenTrajectoryRows > 0) {
          changes.push(
            `Migrated media persistence in ${pathname}: ${result.rewrittenSessions} transcript session(s), ${result.rewrittenTrajectoryRows} trajectory row(s), schema v${MINDCORE_AGENT_SCHEMA_VERSION}.`,
          );
        }
        if (result.rewrittenArchives > 0) {
          changes.push(
            `Migrated canonical transcript archive media in ${pathname}: ${result.rewrittenArchives} archive(s).`,
          );
        }
        if (result.finalVersion === MINDCORE_AGENT_SCHEMA_VERSION) {
          admittedTargets.push(entry);
        }
        // Only a version-only advance postpones the following Doctor repairs.
        if (!result.deferred || !schemaAdvanced) {
          preparedRepairTargets.push(entry);
        }
      } catch (error) {
        if (inspectionSignal?.aborted && error === inspectionSignal.reason) {
          throw error;
        }
        // An unverified database may own archive files; never fall back to file-only repair.
        leaseLoss ??= createUpdateErrorFact("media-persistence", error, env).leaseLoss;
        refusedArchiveDirectories.add(
          resolveSqliteTranscriptArchiveDirectory({ agentId: entry.agentId, path: pathname }),
        );
        warnings.push(
          formatSchemaMigrationFailure("Skipped agent database migration", pathname, error),
        );
        recoverableWarningCount += Number(error instanceof Utf8InputError);
        const repairHint = formatAgentDatabaseCorruptionRepairHint(entry.agentId, error);
        notices.push(repairHint ?? SCHEMA_RECOVERY);
      }
    }

    if (archiveDirectories.size > 0) {
      const files = await migrateLegacyTranscriptArchiveFiles({
        env,
        directories: archiveDirectories,
        refused: refusedArchiveDirectories,
        canonical: canonicalArchivePaths,
        changes,
        warnings,
        signal: inspectionSignal,
      });
      recoverableWarningCount += files.recoverableWarnings;
      leaseLoss ??= files.leaseLoss;
    }
  } catch (error) {
    if (inspectionSignal?.aborted && error === inspectionSignal.reason) {
      throw error;
    }
    warnings.push(`Agent database maintenance deferred: ${formatErrorMessage(error)}`);
    leaseLoss ??= createUpdateErrorFact("media-persistence", error, env).leaseLoss;
  }
  params.onPreparedRepairTargets?.(preparedRepairTargets);
  params.onAdmittedTargets?.(admittedTargets);
  return {
    changes,
    warnings,
    ...(leaseLoss ? { leaseLoss } : {}),
    ...(notices.length > 0 ? { notices } : {}),
    ...(recoveredAgentDatabasePaths.size > 0
      ? { recoveredAgentDatabasePaths: [...recoveredAgentDatabasePaths] }
      : {}),
    ...(warnings.length > 0 && warnings.length === recoverableWarningCount
      ? { warningDisposition: "recoverable" as const }
      : warnings.length === recoverableWarningCount + refusedAgentDatabasePaths.length &&
          refusedAgentDatabasePaths.length > 0
        ? { refusedAgentDatabasePaths }
        : {}),
  };
}
