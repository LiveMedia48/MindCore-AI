import { AsyncLocalStorage } from "node:async_hooks";
import { lstatSync } from "node:fs";
import { isMainThread } from "node:worker_threads";
import { isPromiseLike } from "@openclaw/normalization-core/promise-like";
import { withEngineStoreAdmission } from "../infra/database-engine/admission-scope.js";
import { hasErrnoCode } from "../infra/errno.js";
import { SqliteCoordinatorError } from "../infra/sqlite-lifecycle-errors.js";
import { hasVerifiedLiveSqliteOwner } from "../infra/sqlite-live-owner.js";
import { retainSnapshotWork } from "../infra/sqlite-readonly-location-cleanup.js";
import {
  prepareSqliteReadOnlyLocation,
  prepareSqliteReadOnlyLocationSync,
} from "../infra/sqlite-snapshot-source.js";
import { isUpdateRehearsalPrivateDatabase } from "../infra/update-rehearsal-paths.js";
import { runPluginSharedStateWork } from "../plugins/plugin-shared-state-admission.js";
import { getAsyncWorkSignal } from "../shared/async-work-scope.js";
import { resolveGlobalSingleton } from "../shared/global-singleton.js";
import {
  artifactPreservingReads,
  isLiveStateRead,
  isArtifactPreservingStateRead,
  withArtifactPreservingStateReads,
} from "./artifact-preserving-state-reads.js";
import {
  captureMindCoreStateDatabaseReadAdmission,
  openClawStateDatabaseCache,
} from "./mindcore-state-db-cache.js";
import { readAdmittedStateContentVersion } from "./mindcore-state-db-content-version.js";
import type {
  MindCoreStateDatabaseOptions,
  MindCoreStateSchemaReadAdmission,
} from "./mindcore-state-db-contract.js";
import { assertStateFileSnapshotAllowed, isStatePostgres } from "./mindcore-state-db-engine.js";
import {
  assertStateReadSchema,
  openMindCoreStateReadOnlyLocation,
  withMindCoreStateReadOnlyLocation,
} from "./mindcore-state-db-read-connection.js";
import {
  withCachedMindCoreStateDatabaseReadOnly,
  withMaintenanceMindCoreStateDatabaseReadOnly,
  type ReusedMindCoreStateReadOnlyDatabase,
} from "./mindcore-state-db-readonly-reuse.js";
import { isExistingMindCoreStateSchema } from "./mindcore-state-db-schema-policy.js";
import { existingPathOrUndefined, resolveDatabasePath } from "./mindcore-state-db.paths.js";
import {
  getMindCoreDatabaseMaintenanceScope,
  hasAdmittedMaintenanceLiveAuthorityReads,
} from "./mindcore-state-maintenance-context.js";
import { postgresStateReadSnapshot } from "./mindcore-state-postgres-snapshot-context.js";
import {
  isStateReadReply,
  startMindCoreStateReadOperation,
  type MindCoreStateReadCompletion,
  type StateReadReply,
} from "./mindcore-state-read-operation.js";
import {
  assertRetainedReadScopeAdmission,
  bindRetainedReadScope,
  createRetainedReadScope,
  readRetainedStateSnapshot,
  runRetainedReadScope,
  runSynchronousReadScope,
} from "./mindcore-state-read-scope.js";
import { prepareMindCoreStateReadSnapshotSource } from "./mindcore-state-read-snapshot-source.js";
import type {
  MindCoreStateReadReceipt,
  MindCoreStateReadOptions,
  MindCoreStateReadCommand,
  MindCoreStateReadOnlyDatabase,
  StateReadScopeOptions,
  RetainedReadScope,
  MindCoreStateReadSnapshotScope,
} from "./mindcore-state-read.types.js";
import { captureMindCoreStateReadWorkerContext } from "./mindcore-state-worker-context.js";

export { isArtifactPreservingStateRead, withArtifactPreservingStateReads };

const REUSE_IMAGE = { reuse: true } as const;
const disposableStateReads = resolveGlobalSingleton(
  Symbol.for("mindcore.disposableStateReads"),
  () => new AsyncLocalStorage<RetainedReadScope[]>(),
);

const stateSnapshotReads = resolveGlobalSingleton(
  Symbol.for("mindcore.stateSnapshotReads"),
  () => new AsyncLocalStorage<MindCoreStateReadSnapshotScope>(),
);

function exitStateReadSnapshot<T>(operation: () => T): T {
  return stateSnapshotReads.exit(() => postgresStateReadSnapshot.exit(operation));
}

function resolveStateReadCallerSignal(): AbortSignal | undefined {
  const signal = getAsyncWorkSignal();
  const snapshot = stateSnapshotReads.getStore();
  // Snapshot drainage closes physical custody; only the caller can cancel an admitted read.
  return snapshot && signal === snapshot.work.signal ? snapshot.callerSignal : signal;
}

/** Scope membership must not materialize private bytes just to select a reader/cache. */
export function hasActiveMindCoreStateDatabaseReadSnapshot(
  options: MindCoreStateDatabaseOptions = {},
): boolean {
  const current = stateSnapshotReads.getStore();
  return current?.active === true && current.path === resolveMindCoreStateReadPath(options);
}

/** Selected live or private source within the enclosing read admission. */
export function getActiveMindCoreStateDatabaseReadSnapshot(
  options: MindCoreStateDatabaseOptions = {},
): Readonly<{ location: string }> | undefined {
  const current = stateSnapshotReads.getStore();
  return current?.path === resolveMindCoreStateReadPath(options) ? current.readSource() : undefined;
}

/** Prepare lazy snapshot bytes without blocking asynchronous discovery callers. */
export async function getActiveMindCoreStateDatabaseReadSnapshotAsync(
  options: MindCoreStateDatabaseOptions = {},
): Promise<Readonly<{ location: string }> | undefined> {
  const current = stateSnapshotReads.getStore();
  if (current?.path !== resolveMindCoreStateReadPath(options)) {
    return undefined;
  }
  // Retain preparation through cancellation/drainage, then recheck read admission
  // before publishing the same identity used by synchronous readers.
  return current.work.track(async () => {
    await current.prepareSource?.();
    resolveStateReadCallerSignal()?.throwIfAborted();
    return getActiveMindCoreStateDatabaseReadSnapshot(options);
  });
}

/** Fork only bytes already owned by this matching report, retaining it until the child settles. */
export async function forkActiveMindCoreStateDatabaseReadSnapshot(
  options: MindCoreStateDatabaseOptions = {},
) {
  const pathname = resolveMindCoreStateReadPath(options);
  const current = stateSnapshotReads.getStore();
  if (current?.path !== pathname) {
    return undefined;
  }
  assertRetainedReadScopeAdmission(pathname, [current]);
  const signal = resolveStateReadCallerSignal();
  signal?.throwIfAborted();
  return current.work.track(() => current.forkSource(signal));
}

/** Retain private inspection bytes or live read admission without redirecting writers. */
export async function withMindCoreStateDatabaseReadSnapshot<T>(
  operation: () => Promise<T>,
  options: StateReadScopeOptions = {},
): Promise<T> {
  const inheritedSignal = resolveStateReadCallerSignal();
  const callerSignal =
    options.signal && inheritedSignal
      ? AbortSignal.any([options.signal, inheritedSignal])
      : (options.signal ?? inheritedSignal);
  callerSignal?.throwIfAborted();
  const postgres = isStatePostgres();
  const pathname = resolveMindCoreStateReadPath(options);
  const current = stateSnapshotReads.getStore();
  if (current?.active && current.path === pathname) {
    return await operation();
  }
  const maintenance = getMindCoreDatabaseMaintenanceScope();
  const live =
    isLiveStateRead() ||
    Boolean(maintenance && hasAdmittedMaintenanceLiveAuthorityReads(maintenance, pathname)) ||
    (options.preferLiveOwner === true &&
      !postgres &&
      hasVerifiedLiveSqliteOwner(pathname, { unknownOwner: "return-false" }));
  const lazy = options.lazy === true && !postgres && !live;
  if (!lazy && !existingPathOrUndefined(pathname)) {
    return await operation();
  }
  const env = options.env ?? process.env;
  const controller = new AbortController();
  let closeSnapshotWork: ((reason: unknown) => void) | undefined;
  const run = async () => {
    const source = await prepareMindCoreStateReadSnapshotSource({
      pathname,
      env,
      postgres,
      lazy,
      controller,
      callerSignal,
      admissionTimeoutMs: options.admissionTimeoutMs,
      allowStartupRollbackRecovery: options.allowStartupRollbackRecovery === true,
      live,
    });
    let readSucceeded = false;
    const snapshot = Object.assign(
      createRetainedReadScope(pathname, source.identity, () => source.cleanup(readSucceeded)),
      {
        readSource: source.readSource,
        prepareSource: source.prepareSource,
        forkSource: source.forkSource,
        recoverRollbackJournal: source.recoverRollbackJournal,
        env,
        callerSignal,
      },
    );
    const bind = () => stateSnapshotReads.run(snapshot, () => bindRetainedReadScope(snapshot));
    const lifecycle = source.postgresSnapshot
      ? postgresStateReadSnapshot.run({ path: pathname, snapshot: source.postgresSnapshot }, bind)
      : bind();
    closeSnapshotWork = lifecycle.abort;
    const closeFromCaller = () => lifecycle.abort(callerSignal?.reason);
    callerSignal?.addEventListener("abort", closeFromCaller, { once: true });
    if (callerSignal?.aborted) {
      closeFromCaller();
    }
    try {
      return await lifecycle.run(async () => {
        controller.signal.throwIfAborted();
        source.assertCurrent();
        const result = await operation();
        readSucceeded = true;
        return result;
      });
    } finally {
      callerSignal?.removeEventListener("abort", closeFromCaller);
    }
  };
  return await retainSnapshotWork(run(), () => {
    controller.abort(new Error("Shared-state snapshot admission closed"));
    closeSnapshotWork?.(controller.signal.reason);
  });
}

/** Startup calls this only after validating config and its current live-owner guard. */
export function recoverMindCoreStateRollbackJournalForStartup(
  options: MindCoreStateDatabaseOptions = {},
): void {
  const pathname = resolveMindCoreStateReadPath(options);
  const current = stateSnapshotReads.getStore();
  if (current?.path === pathname) {
    assertRetainedReadScopeAdmission(pathname, [current]);
    current.recoverRollbackJournal();
  }
}

/** The caller owns this private database and removes its files after the scope closes. */
export async function withDisposableMindCoreStateReads<T>(
  pathname: string,
  operation: () => Promise<T>,
): Promise<T> {
  const resolvedPath = resolveMindCoreStateReadPath({ path: pathname });
  const scope = createRetainedReadScope(
    resolvedPath,
    captureMindCoreStateDatabaseReadAdmission(resolvedPath).identity,
  );
  return await runRetainedReadScope(scope, () =>
    disposableStateReads.run([...(disposableStateReads.getStore() ?? []), scope], operation),
  );
}

function requiresArtifactPreservingSnapshot(pathname: string): boolean {
  // PostgreSQL reads use the admitted connection's read-only transaction, never a copied anchor.
  if (isStatePostgres() || isLiveStateRead()) {
    return false;
  }
  const maintenance = getMindCoreDatabaseMaintenanceScope();
  // Doctor already owns this source and admitted native reads after its backup boundary.
  if (maintenance && hasAdmittedMaintenanceLiveAuthorityReads(maintenance, pathname)) {
    return false;
  }
  // Live owners already hold the WAL family; explicit snapshots select their own source.
  const required =
    isArtifactPreservingStateRead("shared", pathname) &&
    !isUpdateRehearsalPrivateDatabase(pathname, process.env) &&
    !disposableStateReads.getStore()?.some((scope) => scope.active && scope.path === pathname) &&
    !hasVerifiedLiveSqliteOwner(pathname, { unknownOwner: "return-false" });
  if (required) {
    assertStateFileSnapshotAllowed();
  }
  return required;
}

type ScopedRead = ReturnType<typeof openMindCoreStateReadOnlyLocation>;
const synchronousReadSnapshots = resolveGlobalSingleton(
  Symbol.for("mindcore.synchronousStateReadSnapshots"),
  (): { current: Map<string, ScopedRead> | undefined; currentAuthorityPath?: string } => ({
    current: undefined,
  }),
);

/** One synchronous metadata operation shares private bytes, never later admission reads. */
export function withSynchronousArtifactPreservingStateSnapshot<T>(
  operation: () => T,
  options?: { current?: MindCoreStateDatabaseOptions },
): T {
  if (options?.current) {
    // Check inherited admission before selecting fresh bytes for this assertion.
    const pathname = resolveMindCoreStateReadPath(options.current);
    const inherited = synchronousReadSnapshots.current;
    const inheritedAuthority = synchronousReadSnapshots.currentAuthorityPath;
    if (inherited && inheritedAuthority === pathname) {
      // A composite assertion already selected fresh bytes for this database.
      return operation();
    }
    return exitStateReadSnapshot(() => {
      synchronousReadSnapshots.current = undefined;
      synchronousReadSnapshots.currentAuthorityPath = pathname;
      try {
        return withArtifactPreservingStateReads(() =>
          withSynchronousArtifactPreservingStateSnapshot(operation),
        );
      } finally {
        synchronousReadSnapshots.current = inherited;
        synchronousReadSnapshots.currentAuthorityPath = inheritedAuthority;
      }
    });
  }
  if (!isArtifactPreservingStateRead() || synchronousReadSnapshots.current) {
    return operation();
  }
  const readers = new Map<string, ScopedRead>();
  synchronousReadSnapshots.current = readers;
  return runSynchronousReadScope(
    {
      readers,
      leave: () => {
        synchronousReadSnapshots.current = undefined;
      },
    },
    operation,
  );
}

export function resolveMindCoreStateReadPath(options: MindCoreStateDatabaseOptions): string {
  const pathname = resolveDatabasePath(options);
  assertMindCoreStateReadPathCurrent(pathname);
  return pathname;
}

/** Prepared paths still honor the invoking reader and schema owner's live admission. */
export function assertMindCoreStateReadPathCurrent(pathname: string): void {
  const snapshot = stateSnapshotReads.getStore();
  const disposable = disposableStateReads.getStore();
  if (snapshot || disposable?.length) {
    assertRetainedReadScopeAdmission(pathname, [snapshot, ...(disposable ?? [])]);
  }
  isExistingMindCoreStateSchema(pathname);
}

function withMindCoreStateDatabaseReadOnlyIfOpen<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  pathname: string,
  currentAuthority = false,
): ReusedMindCoreStateReadOnlyDatabase<T> {
  const snapshot = stateSnapshotReads.getStore();
  if (snapshot?.active && snapshot.path === pathname) {
    openClawStateDatabaseCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(
      pathname,
      snapshot.env,
    );
    const source = snapshot.readSource();
    if (source) {
      return { reused: true, value: readRetainedStateSnapshot(snapshot, source, operation) };
    }
  }
  if (
    (isArtifactPreservingStateRead("agent", pathname) &&
      (requiresArtifactPreservingSnapshot(pathname) ||
        isUpdateRehearsalPrivateDatabase(pathname, process.env))) ||
    (isStatePostgres() && !currentAuthority)
  ) {
    return { reused: false };
  }
  return withCachedMindCoreStateDatabaseReadOnly(
    operation,
    pathname,
    currentAuthority || synchronousReadSnapshots.currentAuthorityPath === pathname,
  );
}

function withFreshMindCoreStateDatabaseReadOnly<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions,
  pathname: string,
): T {
  const env = options.env ?? process.env;
  openClawStateDatabaseCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(pathname, env);
  if (synchronousReadSnapshots.currentAuthorityPath === pathname) {
    const maintained = withMaintenanceMindCoreStateDatabaseReadOnly(operation, pathname);
    if (maintained.reused) {
      return maintained.value;
    }
  }
  // Offline snapshots preserve source sidecars and caller-held locks.
  // One image per synchronous scope avoids mixed reads; later scopes see later commits.
  const readers = synchronousReadSnapshots.current;
  if (readers && requiresArtifactPreservingSnapshot(pathname)) {
    let opened = readers.get(pathname);
    if (!opened) {
      opened = openMindCoreStateReadOnlyLocation(
        pathname,
        prepareSqliteReadOnlyLocationSync(pathname, undefined, REUSE_IMAGE),
      );
      readers.set(pathname, opened);
    }
    assertStateReadSchema(opened.database.db, pathname);
    const result = operation(opened.database);
    if (isPromiseLike(result)) {
      throw new SqliteCoordinatorError("SQLite metadata snapshot read must remain synchronous");
    }
    return result;
  }
  const prepared = requiresArtifactPreservingSnapshot(pathname)
    ? prepareSqliteReadOnlyLocationSync(pathname, undefined, REUSE_IMAGE)
    : undefined;
  // Maintenance must release readers before replacing store files.
  return withMindCoreStateReadOnlyLocation(
    operation,
    pathname,
    prepared ?? pathname,
    undefined,
    undefined,
    undefined,
    !isMainThread && !getMindCoreDatabaseMaintenanceScope(),
  );
}

/** Read shared state without joining writers; admission inherits artifact preservation. */
export function withMindCoreStateDatabaseReadOnly<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions = {},
): T {
  const pathname = resolveMindCoreStateReadPath(options);
  // Reusing a handle this process already holds keeps row loops cheap: opening
  // and closing a connection per call made shared-state reads scale with row
  // count. An in-flight transaction is skipped so callers never observe
  // uncommitted rows a fresh read-only connection could not have seen.
  if (synchronousReadSnapshots.current?.has(pathname)) {
    return withFreshMindCoreStateDatabaseReadOnly(operation, options, pathname);
  }
  const reused = withMindCoreStateDatabaseReadOnlyIfOpen(operation, pathname);
  if (reused.reused) {
    return reused.value;
  }
  return withFreshMindCoreStateDatabaseReadOnly(operation, options, pathname);
}

/** A missing pathname is not absence while this read owner can serve retained state. */
export function isMindCoreStateDatabaseDefinitelyAbsent(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  try {
    const pathname = resolveMindCoreStateReadPath({ env });
    const snapshot = stateSnapshotReads.getStore();
    if (
      synchronousReadSnapshots.current?.has(pathname) ||
      (snapshot?.active && snapshot.path === pathname && snapshot.readSource()) ||
      openClawStateDatabaseCache.getCachedMindCoreStateDatabase(pathname)?.db.isOpen
    ) {
      return false;
    }
    try {
      lstatSync(pathname);
      return false;
    } catch (error) {
      return hasErrnoCode(error, "ENOENT");
    }
  } catch {
    // Unknown availability retains the normal reader's admission and error behavior.
    return false;
  }
}

/** Read existing shared state while preserving non-missing filesystem failures. */
export function withExistingMindCoreStateDatabaseReadOnly<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions = {},
): T | undefined {
  const pathname = resolveMindCoreStateReadPath(options);
  if (synchronousReadSnapshots.current?.has(pathname)) {
    return withFreshMindCoreStateDatabaseReadOnly(operation, options, pathname);
  }
  const reused = withMindCoreStateDatabaseReadOnlyIfOpen(operation, pathname);
  if (reused.reused) {
    return reused.value;
  }
  const existingPath = existingPathOrUndefined(pathname);
  return existingPath === undefined
    ? undefined
    : withFreshMindCoreStateDatabaseReadOnly(operation, options, existingPath);
}

/**
 * Adopts a command whose producer owns its data until completion. Capture borrowed mutable
 * inputs at that producer, before calling or yielding. Reads otherwise observe committed state.
 */
export function executeExistingMindCoreStateRead<Command extends MindCoreStateReadCommand>(
  options: MindCoreStateDatabaseOptions,
  command: Command,
  readOptions: MindCoreStateReadOptions = {},
): Promise<StateReadReply<Command["type"]> | undefined> {
  const type = command.type;
  const { context, current, live, mapError } = readOptions;
  const receipt: MindCoreStateReadReceipt = { phase: "before-read" };
  let completion: MindCoreStateReadCompletion;
  try {
    context?.admission.assertCurrent();
    const execute = () => startRetainedMindCoreStateRead(options, command, receipt, readOptions);
    // Active writer observations use the retained worker connection, not a new
    // artifact-preserving copy. Admission and canonical close still own it.
    const read = live
      ? () => artifactPreservingReads.run(false, () => exitStateReadSnapshot(execute))
      : current
        ? () => exitStateReadSnapshot(execute)
        : execute;
    completion = runPluginSharedStateWork(() =>
      context?.runInCapturedSchemaScope ? context.runInCapturedSchemaScope(read) : read(),
    );
  } catch (error) {
    throw mapError ? mapError(error, receipt.phase) : error;
  }
  return completion.then((reply) => {
    if (!reply || isStateReadReply(reply, type)) {
      return reply;
    }
    throw new Error(`Unexpected shared-state read reply for ${type}`);
  });
}

function startRetainedMindCoreStateRead(
  options: MindCoreStateDatabaseOptions,
  command: MindCoreStateReadCommand,
  receipt: MindCoreStateReadReceipt,
  {
    context: capturedContext,
    signal,
    current,
    live,
    mapError,
    preferIndependentWarmRead,
    snapshotPreparation,
    onChunk,
    onChunkAsync,
  }: MindCoreStateReadOptions,
): MindCoreStateReadCompletion {
  const currentRead = current || live;
  const pathname = resolveMindCoreStateReadPath(options);
  const inherited = stateSnapshotReads.getStore();
  const snapshot = inherited?.active && inherited.path === pathname ? inherited : undefined;
  const scopes: RetainedReadScope[] = [
    ...(snapshot ? [snapshot] : []),
    ...(disposableStateReads.getStore() ?? []).filter(
      (scope) => scope.active && scope.path === pathname,
    ),
  ];
  const env = snapshot?.env ?? options.env;
  const context = capturedContext ?? captureMindCoreStateReadWorkerContext({ path: pathname, env });
  if (capturedContext) {
    if (context.admission.databasePath !== pathname) {
      throw new Error("Shared-state read context does not match its selected source");
    }
    context.maintenanceScope?.assertAdmission();
    context.admission.assertCurrent();
  }
  const preserveArtifacts = requiresArtifactPreservingSnapshot(pathname);
  const controller = new AbortController();
  // Inspection inherits its deadline; ordinary background reads own explicit cancellation.
  const callerSignal =
    signal ??
    (isArtifactPreservingStateRead() ? resolveStateReadCallerSignal() : snapshot?.callerSignal);
  const readSignal = callerSignal
    ? AbortSignal.any([callerSignal, controller.signal])
    : controller.signal;
  const run = () => {
    const inheritedSource = currentRead
      ? undefined
      : synchronousReadSnapshots.current?.get(pathname)?.snapshotSource?.retain();
    const start = () =>
      startMindCoreStateReadOperation(command, {
        pathname,
        snapshot: inheritedSource ?? snapshot?.readSource(),
        scopes,
        context,
        preserveArtifacts,
        preferIndependentWarmRead,
        snapshotPreparation,
        onChunk,
        onChunkAsync,
        controller,
        signal: readSignal,
        callerSignal,
        receipt,
        mapError,
      });
    if (snapshot?.prepareSource && !inheritedSource) {
      readSignal.throwIfAborted();
      return snapshot.prepareSource().then(
        () => {
          if (readSignal.aborted) {
            throw mapError ? mapError(readSignal.reason, receipt.phase) : readSignal.reason;
          }
          return start();
        },
        (error: unknown) => {
          throw mapError ? mapError(error, receipt.phase) : error;
        },
      );
    }
    return start();
  };
  // Enter the same frames as tracked async work, but keep its retained result independent
  // of the bookkeeping promises used by scope drains.
  const tracked = scopes.reduceRight<() => MindCoreStateReadCompletion>(
    (operation, scope) => () =>
      scope.work.run(() => {
        const completion = operation();
        void scope.work.track(() => completion).catch(() => undefined);
        return completion;
      }),
    run,
  );
  const maintenance = context.maintenanceScope;
  let completion: MindCoreStateReadCompletion | undefined;
  if (maintenance) {
    // Maintenance keeps this captured frame active until the callback's Promise settles.
    void maintenance.run(() => {
      const accepted = tracked();
      completion = accepted;
      return accepted;
    });
  } else {
    completion = tracked();
  }
  if (!completion) {
    throw new Error("Shared-state read maintenance scope did not start its operation");
  }
  void retainSnapshotWork(completion, () =>
    controller.abort(new Error("Shared-state read admission closed")),
  );
  return completion;
}

/** Read existing shared state without creating or updating its SQLite sidecars. */
export function withExistingMindCoreStateDatabaseArtifactPreservingReadOnly<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions = {},
  openStateSchemaReadAdmission?: MindCoreStateSchemaReadAdmission,
): T | undefined {
  if (openStateSchemaReadAdmission) {
    return withExistingMindCoreStateDatabaseCurrentReadOnly(
      operation,
      options,
      openStateSchemaReadAdmission,
    );
  }
  return withArtifactPreservingStateReads(() =>
    withExistingMindCoreStateDatabaseReadOnly(operation, options),
  );
}

/** Publication guards need current rows, never an inherited discovery snapshot. */
export function withExistingMindCoreStateDatabaseCurrentReadOnly<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions & {
    /** Existing host mutation guards may read natively outside worker admission grants. */
    allowNativeRead?: true;
  } = {},
  openStateSchemaReadAdmission?: MindCoreStateSchemaReadAdmission,
): T | undefined {
  const pathname = resolveMindCoreStateReadPath(options);
  return exitStateReadSnapshot(() => {
    // Maintenance admission belongs to a fresh private reader, never a cached writer.
    if (!openStateSchemaReadAdmission) {
      const reused = withMindCoreStateDatabaseReadOnlyIfOpen(operation, pathname, true);
      if (reused.reused) {
        return reused.value;
      }
    }
    if (existingPathOrUndefined(pathname) === undefined) {
      return undefined;
    }
    openClawStateDatabaseCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(
      pathname,
      options.env ?? process.env,
    );
    const directRead =
      (isStatePostgres() || options.allowNativeRead || isLiveStateRead()) &&
      (!isArtifactPreservingStateRead() || isLiveStateRead()) &&
      // Admission still gets a fresh reader. Host guards repeat throughout an
      // update, so they must not copy the whole database for each check.
      (!openStateSchemaReadAdmission || options.allowNativeRead === true);
    if (!directRead) {
      assertStateFileSnapshotAllowed();
    }
    return withMindCoreStateReadOnlyLocation(
      operation,
      pathname,
      directRead ? pathname : prepareSqliteReadOnlyLocationSync(pathname, undefined, REUSE_IMAGE),
      openStateSchemaReadAdmission,
    );
  });
}

/** Preserve source artifacts while allowing the caller to progress during snapshot preparation. */
export function withExistingMindCoreStateDatabaseArtifactPreservingReadOnlyAsync<T>(
  operation: (database: MindCoreStateReadOnlyDatabase) => T,
  options: MindCoreStateDatabaseOptions = {},
): Promise<T | undefined> {
  return withArtifactPreservingStateReads(async () => {
    const pathname = resolveMindCoreStateReadPath(options);
    const snapshot = stateSnapshotReads.getStore();
    if (snapshot?.path === pathname && snapshot.prepareSource && !isStatePostgres()) {
      return snapshot.work.track(async () => {
        await snapshot.prepareSource!();
        resolveStateReadCallerSignal()?.throwIfAborted();
        const reused = withEngineStoreAdmission(() =>
          withMindCoreStateDatabaseReadOnlyIfOpen(operation, pathname),
        );
        return reused.reused ? reused.value : undefined;
      });
    }
    const reused = withEngineStoreAdmission(() =>
      withMindCoreStateDatabaseReadOnlyIfOpen(operation, pathname),
    );
    if (reused.reused) {
      return reused.value;
    }
    if (existingPathOrUndefined(pathname) === undefined) {
      return undefined;
    }
    const env = options.env ?? process.env;
    openClawStateDatabaseCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(pathname, env);
    if (!requiresArtifactPreservingSnapshot(pathname)) {
      return withEngineStoreAdmission(() =>
        withMindCoreStateReadOnlyLocation(operation, pathname, pathname),
      );
    }
    const prepared = await prepareSqliteReadOnlyLocation(pathname, {
      preserveSourceArtifacts: true,
      reuse: true,
    });
    try {
      // Verification can quarantine the live path while the snapshot child is running.
      openClawStateDatabaseCache.assertMindCoreStateDatabaseFreshOpenAllowedAtPath(pathname, env);
    } catch (error) {
      prepared.cleanup();
      throw error;
    }
    return withEngineStoreAdmission(() =>
      withMindCoreStateReadOnlyLocation(operation, pathname, prepared),
    );
  });
}

export function readCurrentMindCoreStateDatabaseContentVersion(
  options: MindCoreStateDatabaseOptions = {},
): string | undefined {
  const pathname = resolveMindCoreStateReadPath(options);
  const env = options.env ?? process.env;
  return exitStateReadSnapshot(() => readAdmittedStateContentVersion(pathname, env));
}

/** Current guards leave discovery snapshots after validating their inherited read admission. */
export function withCurrentMindCoreStateReadScope<T>(
  options: MindCoreStateDatabaseOptions,
  operation: (pathname: string) => T,
): T {
  const pathname = resolveMindCoreStateReadPath(options);
  return exitStateReadSnapshot(() => operation(pathname));
}
