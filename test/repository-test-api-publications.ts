import path from "node:path";
import { normalizeModuleId } from "vite/module-runner";

// Exact source publications, not a naming convention. Keep symbol and string keys
// distinct; override stores and production singletons have separate lifecycle owners.
const publications: Record<string, string | symbol> = {
  "extensions/google/vertex-adc.ts": Symbol.for("mindcore.google.vertexAdcTestApi"),
  "src/agents/agent-hooks/compaction-safeguard.ts": Symbol.for(
    "mindcore.compactionSafeguardTestApi",
  ),
  "src/agents/auth-profiles/mutation-lineage.ts": Symbol.for(
    "mindcore.runtimeAuthSnapshotsTestApi",
  ),
  "src/agents/auth-profiles/usage.ts": Symbol.for("mindcore.authProfileUsageTestApi"),
  "src/agents/bash-process-registry.ts": Symbol.for("mindcore.bashProcessRegistryTestApi"),
  "src/agents/mcp-ui-resource.ts": Symbol.for("mindcore.mcpUiResourceTestApi"),
  "src/agents/prepared-model-runtime.ts": Symbol.for("mindcore.preparedModelRuntimeTestApi"),
  "src/agents/session-suspension.ts": Symbol.for("mindcore.sessionSuspensionTestApi"),
  "src/agents/subagents/registry/subagent-registry.ts": Symbol.for(
    "mindcore.subagentRegistryTestApi",
  ),
  "src/agents/workspace-legacy-state.ts": Symbol.for("mindcore.workspaceLegacyStateTestApi"),
  "src/agents/worktrees/run-lease.ts": Symbol.for("mindcore.worktreeRunLeaseTestApi"),
  "src/auto-reply/usage-bar/template.ts": Symbol.for("mindcore.usageBarTemplateTestApi"),
  "src/cli/gateway-cli/run.ts": Symbol.for("mindcore.gatewayRunTestApi"),
  "src/commands/doctor-auth-migration-receipts.ts": Symbol.for(
    "mindcore.authProfileMigrationReceiptsTestApi",
  ),
  "src/commands/doctor/shared/codex-native-assets.ts": Symbol.for(
    "mindcore.codexNativeAssetsTestApi",
  ),
  "src/commands/doctor/shared/codex-route-session-repair.ts": Symbol.for(
    "mindcore.codexRouteSessionRepairTestApi",
  ),
  "src/cron/service/active-run-cancellation.ts": Symbol.for("mindcore.activeCronTaskRunTestApi"),
  "src/cron/session-reaper.ts": Symbol.for("mindcore.cronSessionReaperTestApi"),
  "src/flows/doctor-health-contributions.ts": Symbol.for(
    "mindcore.doctorHealthContributionsTestApi",
  ),
  "src/infra/exec-approvals-sqlite.ts": Symbol.for("mindcore.execApprovalsStoreTestApi"),
  "src/logging/diagnostic-run-activity.ts": Symbol.for("mindcore.diagnosticRunActivityTestApi"),
  "src/logging/secret-redaction-registry.ts": Symbol.for("mindcore.secretRedactionRegistryTestApi"),
  "src/node-host/plugin-node-host.ts": Symbol.for("mindcore.nodeHostPluginTestApi"),
  "src/plugins/memory-runtime.ts": Symbol.for("mindcore.memoryRuntimeTestApi"),
  "src/sessions/session-controller.stop.ts": Symbol.for("mindcore.sessionControllerTestApi"),
  "src/sessions/session-controller.storage.ts": Symbol.for("mindcore.sessionControllerTestApi"),
  "src/sessions/session-upstream-monitor.ts": Symbol.for("mindcore.sessionUpstreamMonitorTestApi"),
  "src/skills/runtime/remote-skills.ts": Symbol.for("mindcore.remoteNodeSkillsTestApi"),
  "src/talk/client-voice-session.ts": Symbol.for("mindcore.clientVoiceSessionTestApi"),
};

// Vite's EvaluatedModuleNode.file is a normalized, query-free filesystem path.
// Store only paths and keys: this table must never retain published API values.
export const repositoryTestApiPublications: ReadonlyMap<string, string | symbol> = new Map(
  Object.entries(publications).map(([source, key]) => [
    normalizeModuleId(path.resolve(import.meta.dirname, "..", source)),
    key,
  ]),
);
