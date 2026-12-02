import type { ConfigWriteNotification } from "../config/io.js";
import type { RuntimeConfigSnapshotRefreshOptions } from "../config/runtime-snapshot.js";
import type { RuntimeConfigWriteApplicationClaim } from "../config/runtime-write-application.js";
import type { ConfigFileSnapshot, MindCoreConfig } from "../config/types.mindcore.js";
import type { PluginInstallRecord } from "../config/types.plugins.js";
import type { GatewayScheduler } from "../infra/gateway-scheduler.js";
import type { GatewayReloadPlan } from "./config-reload-plan.js";
import type { GatewayHotReloadApplication } from "./config-reload-status.types.js";

export type GatewayConfigReloadCandidate = {
  config: MindCoreConfig;
  compareConfig: MindCoreConfig;
  persistedHash: ConfigFileSnapshot["hash"];
  origin: "write" | "file";
  afterWrite?: ConfigWriteNotification["afterWrite"];
  preparedCandidate?: ConfigWriteNotification["preparedCandidate"];
  runtimeRefresh?: RuntimeConfigSnapshotRefreshOptions;
  application?: RuntimeConfigWriteApplicationClaim;
  carriedApplications?: RuntimeConfigWriteApplicationClaim[];
  epoch: number;
  snapshot: ConfigFileSnapshot;
};

export type GatewayConfigReloadTransactionOwnership = {
  isCurrent: () => boolean;
  checkpoint: () => Promise<void>;
  withRestartPreparation: <T>(
    run: (ownership: GatewayConfigReloadTransactionOwnership) => Promise<T>,
  ) => Promise<T>;
  assertInvokerOwned?: () => void;
  markRuntimeCommitted: (runtimeConfig: MindCoreConfig, plan: GatewayReloadPlan) => void;
  commitRuntimeEnv: () => void;
  publishRuntimeEnv: () => void;
  rollbackRuntimeEnv: () => void;
  reapplyRuntimeOverlays: (config: MindCoreConfig) => MindCoreConfig;
  runtimeEnv?: NonNullable<ConfigWriteNotification["preparedCandidate"]>["runtimeEnv"];
  runtimeRefresh?: RuntimeConfigSnapshotRefreshOptions;
};

export type PluginInstallRecords = Record<string, PluginInstallRecord>;

export type GatewayConfigReloaderOptions = {
  scheduler: GatewayScheduler;
  initialConfig: MindCoreConfig;
  initialCompareConfig?: MindCoreConfig;
  initialSnapshotRawHash: string | null;
  initialAuthoredConfig: unknown;
  initialIncludedPaths?: readonly string[];
  initialSnapshotValid: boolean;
  initialSnapshotIssues: ConfigFileSnapshot["issues"];
  /** Keeps watcher-heavy tests immediate without reopening config-level debounce tuning. */
  testDebounceMs?: number;
  /** Per-instance test hook for synchronizing filesystem edits with watcher startup. */
  onWatcherReady?: () => void;
  /** Source acceptance controls ancillary reload owners even when runtime application is off. */
  onReloadEnabledChange?: (enabled: boolean) => void;
  prepareConfigCandidate?: (params: {
    runtimeConfig: MindCoreConfig;
    sourceConfig: MindCoreConfig;
    previousSourceConfig: MindCoreConfig;
  }) => Promise<{
    runtimeConfig: MindCoreConfig;
    compareConfig: MindCoreConfig;
    runtimeEnv?: NonNullable<ConfigWriteNotification["preparedCandidate"]>["runtimeEnv"];
    reapplyRuntimeOverlays?: (config: MindCoreConfig) => MindCoreConfig;
    reapplyCompareOverlays?: (config: MindCoreConfig) => MindCoreConfig;
  }>;
  readSnapshot: (activeSourceConfig: MindCoreConfig) => Promise<ConfigFileSnapshot>;
  /** Pauses restart emission synchronously when a matching disk candidate is observed. */
  onConfigCandidateObserved?: () => void;
  onConfigChange?: (plan: GatewayReloadPlan, nextConfig: MindCoreConfig) => void | Promise<void>;
  /** Publishes runtime state after a hot or no-op config transaction. */
  onConfigApplied?: GatewayConfigReloaderOptions["onConfigChange"];
  /** Runs synchronously when a config transaction publishes its runtime state. */
  onRuntimeConfigCommitted?: (plan: GatewayReloadPlan, nextConfig: MindCoreConfig) => void;
  /** Publishes the resolved source-config revision accepted by the active runtime. */
  onConfigRevisionApplied?: (hash: string) => void;
  /** Reads the same restart owner that fences publication of the applied revision. */
  hasOutstandingGatewayRestart?: () => boolean;
  /** Retires rejected lifecycle work after any newer config transaction is accepted. */
  onConfigAccepted?: (
    nextConfig: MindCoreConfig,
    ownership: GatewayConfigReloadTransactionOwnership,
    sourceConfig: MindCoreConfig,
    acceptance: {
      runtimeApplied: boolean;
      publishSource?: () => Promise<void>;
    },
  ) => void | Promise<void>;
  /** Publishes a newer source snapshot when effective runtime bytes are unchanged. */
  onEffectiveConfigUnchanged?: (
    nextConfig: MindCoreConfig,
    ownership: GatewayConfigReloadTransactionOwnership,
    sourceConfig: MindCoreConfig,
  ) => Promise<{
    rollback: () => Promise<void>;
    /** Runs only when this exact source publication can no longer roll back. */
    commit?: () => void;
  }>;
  /**
   * Fires once per accepted candidate whose persisted content changed —
   * regardless of writer (gateway RPC, agent/CLI config_set, doctor, hand
   * edit) and of whether the runtime applied it. The single notification
   * point for change listeners such as the config.changed broadcast.
   */
  onConfigCandidateCommitted?: (info: {
    path: string;
    persistedHash: string | null;
    changedPaths: readonly string[];
  }) => void;
  onNoopConfigCommit: (
    ...args: Parameters<GatewayConfigReloaderOptions["onHotReload"]>
  ) => Promise<void | GatewayHotReloadApplication>;
  onHotReload: (
    plan: GatewayReloadPlan,
    nextConfig: MindCoreConfig,
    ownership: GatewayConfigReloadTransactionOwnership,
    sourceConfig: MindCoreConfig,
  ) => Promise<GatewayHotReloadApplication>;
  onRestart: (
    ...args: Parameters<GatewayConfigReloaderOptions["onHotReload"]>
  ) => void | Promise<void>;
  /** Keeps one accepted config transaction inside the Gateway work fence. */
  runTransaction?: <T>(run: () => Promise<T>) => Promise<T>;
  promoteSnapshot?: (snapshot: ConfigFileSnapshot, reason: string) => Promise<boolean>;
  initialPluginInstallRecords?: PluginInstallRecords;
  readPluginInstallRecords?: () => Promise<PluginInstallRecords>;
  subscribeToWrites?: (listener: (event: ConfigWriteNotification) => void) => () => void;
  log: {
    info: (msg: string) => void;
    warn: (msg: string) => void;
    error: (msg: string) => void;
  };
  watchPath: string;
};
