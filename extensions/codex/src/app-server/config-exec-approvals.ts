import {
  execPolicy,
  type EmbeddedRunAttemptParamsV2,
} from "mindcore/plugin-sdk/agent-harness-runtime";
import { resolveAgentConfig } from "mindcore/plugin-sdk/agent-scope-runtime";
import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
import {
  resolveExecApprovalsFromFile,
  type ExecApprovalsFile,
} from "mindcore/plugin-sdk/exec-approvals-runtime";
import type {
  MindCoreExecApprovalFloorsForCodexAppServer,
  MindCoreExecMode,
  MindCoreExecPolicyForCodexAppServer,
} from "./config-contracts.js";
import { readExecAsk, readExecSecurity, readRecord } from "./config-utils.js";

export function resolveMindCoreExecPolicyForCodexAppServer(params: {
  permissionMode?: EmbeddedRunAttemptParamsV2["permissionMode"];
  execOverrides?: {
    mode?: unknown;
    security?: unknown;
    ask?: unknown;
  };
  approvals?: ExecApprovalsFile;
  config?: MindCoreConfig;
  agentId?: string;
}): MindCoreExecPolicyForCodexAppServer {
  if (params.permissionMode === "full") {
    return resolveMindCoreExecPolicy({ mode: "full" });
  }
  const globalExec = readRecord(params.config?.tools?.exec);
  const globalPolicy = applyMindCoreExecPolicyLayer(
    resolveMindCoreExecPolicy({ mode: "full" }, false),
    globalExec,
  );
  const agentId = params.agentId?.trim();
  const agentExec = agentId
    ? readRecord(resolveAgentConfig(params.config ?? {}, agentId)?.tools?.exec)
    : undefined;
  const basePolicy = applyMindCoreExecPolicyLayer(globalPolicy, agentExec);
  const overridePolicy = applyMindCoreExecPolicyLayer(basePolicy, params.execOverrides);
  const approvalFloors = params.approvals
    ? resolveExecApprovalsFromFile({
        file: params.approvals,
        agentId: params.agentId,
        overrides: { security: overridePolicy.security, ask: overridePolicy.ask },
      }).agent
    : undefined;
  if (!approvalFloors) {
    return overridePolicy;
  }
  const nextSecurity = approvalFloors.security
    ? execPolicy.minSecurity(overridePolicy.security, approvalFloors.security)
    : overridePolicy.security;
  const nextAsk = approvalFloors.ask
    ? execPolicy.maxAsk(overridePolicy.ask, approvalFloors.ask)
    : overridePolicy.ask;
  if (nextSecurity === overridePolicy.security && nextAsk === overridePolicy.ask) {
    return overridePolicy;
  }
  return resolveMindCoreExecPolicy({ security: nextSecurity, ask: nextAsk });
}

function applyMindCoreExecPolicyLayer(
  base: MindCoreExecPolicyForCodexAppServer,
  exec?: { mode?: unknown; security?: unknown; ask?: unknown },
): MindCoreExecPolicyForCodexAppServer {
  if (!exec) {
    return base;
  }
  const mode = readExecMode(exec.mode);
  if (mode !== undefined) {
    return resolveMindCoreExecPolicy({ mode });
  }
  const security = readExecSecurity(exec.security);
  const ask = readExecAsk(exec.ask);
  if (security === undefined && ask === undefined) {
    return base;
  }
  return resolveMindCoreExecPolicy({ security: security ?? base.security, ask: ask ?? base.ask });
}

function resolveMindCoreExecPolicy(
  policy: MindCoreExecApprovalFloorsForCodexAppServer & { mode?: MindCoreExecMode },
  touched = true,
): MindCoreExecPolicyForCodexAppServer {
  const { mode, security, ask } = execPolicy.resolveExecModePolicy({
    mode: policy.mode,
    security: policy.security ?? "full",
    ask: policy.ask ?? "off",
  });
  return { mode, security, ask, touched };
}

function readExecMode(value: unknown): MindCoreExecMode | undefined {
  return value === "deny" ||
    value === "allowlist" ||
    value === "ask" ||
    value === "auto" ||
    value === "full"
    ? value
    : undefined;
}
