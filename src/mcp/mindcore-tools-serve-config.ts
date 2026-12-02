/**
 * Shared contract between the mindcore-tools MCP stdio entry and the callers
 * that inject it into CLI harness runs. Keep this module free of MCP SDK and
 * tool-runtime imports so CLI-runner prepare paths can build server configs
 * without loading the server.
 */
import { normalizeCsvOrLooseStringList } from "@openclaw/normalization-core/string-normalization";
import type { SystemAgentToolOptions } from "../agents/tools/system-agent-tool.js";
import { resolveMindCorePackageRootSync } from "../infra/mindcore-root.js";
import { resolvePackageRuntimeProcessEntrypointUrl } from "../infra/runtime-process-package-url.js";
import { resolveRuntimeWorkerArgv } from "../infra/runtime-worker-url.js";
import type { BundleMcpConfig } from "../plugins/bundle-mcp.types.js";

export const MINDCORE_TOOLS_MCP_TOOLS_ENV = "MINDCORE_TOOLS_MCP_TOOLS";
export const MINDCORE_TOOLS_MCP_SYSTEM_AGENT_SURFACE_ENV =
  "MINDCORE_TOOLS_MCP_SYSTEM_AGENT_SURFACE";
export const MINDCORE_TOOLS_MCP_SYSTEM_AGENT_APPROVAL_ARMED_ENV =
  "MINDCORE_TOOLS_MCP_SYSTEM_AGENT_APPROVAL_ARMED";
export const MINDCORE_TOOLS_MCP_SYSTEM_AGENT_PROPOSAL_ENV =
  "MINDCORE_TOOLS_MCP_SYSTEM_AGENT_PROPOSAL";
// Delegation and chat consent are mutually exclusive. Keep both in the existing
// per-turn transport value so native transcript resume identity stays stable.
const APPROVAL_ARMED_OPERATOR_ONLY_VALUE = "operator-only";

const MINDCORE_TOOLS_MCP_TOOL_IDS = ["cron", "mindcore"] as const;
export type MindCoreToolsMcpToolId = (typeof MINDCORE_TOOLS_MCP_TOOL_IDS)[number];

function isMindCoreToolsMcpToolId(value: string): value is MindCoreToolsMcpToolId {
  return (MINDCORE_TOOLS_MCP_TOOL_IDS as readonly string[]).includes(value);
}

/** Parse the served tool selection; the default stays cron for acpx bridges. */
export function resolveMindCoreToolsMcpToolSelection(
  env: NodeJS.ProcessEnv = process.env,
): MindCoreToolsMcpToolId[] {
  const raw = env[MINDCORE_TOOLS_MCP_TOOLS_ENV]?.trim();
  if (!raw) {
    return ["cron"];
  }
  const entries = normalizeCsvOrLooseStringList(raw);
  const selection = entries.filter(isMindCoreToolsMcpToolId);
  if (selection.length === 0 || selection.length !== entries.length) {
    throw new Error(
      `${MINDCORE_TOOLS_MCP_TOOLS_ENV} must be a comma list of: ${MINDCORE_TOOLS_MCP_TOOL_IDS.join(", ")}`,
    );
  }
  return selection;
}

/** Parse the MindCore surface for served mindcore tools; defaults to cli. */
export function resolveMindCoreToolsMcpSystemAgentSurface(
  env: NodeJS.ProcessEnv = process.env,
): SystemAgentToolOptions["surface"] {
  const raw = env[MINDCORE_TOOLS_MCP_SYSTEM_AGENT_SURFACE_ENV]?.trim();
  if (!raw || raw === "cli") {
    return "cli";
  }
  if (raw === "gateway") {
    return "gateway";
  }
  throw new Error(`${MINDCORE_TOOLS_MCP_SYSTEM_AGENT_SURFACE_ENV} must be "cli" or "gateway"`);
}

/**
 * Reconstruct per-turn approval state for the served mindcore tool. The
 * stdio server runs out of process, so the host passes the armed bit and the
 * pending proposal hash through env; the host mirrors transitions back from
 * tool events (see mirrorSystemAgentToolStateFromEvents in agent-turn.ts).
 */
export function resolveMindCoreToolsMcpSystemAgentApproval(env: NodeJS.ProcessEnv = process.env): {
  approvalArmed: boolean;
  proposalRef: { current?: string };
  operatorApprovalOnly?: boolean;
} {
  const pendingProposal = env[MINDCORE_TOOLS_MCP_SYSTEM_AGENT_PROPOSAL_ENV]?.trim();
  const armedValue = env[MINDCORE_TOOLS_MCP_SYSTEM_AGENT_APPROVAL_ARMED_ENV]?.trim();
  return {
    approvalArmed: armedValue === "1",
    proposalRef: pendingProposal ? { current: pendingProposal } : {},
    ...(armedValue === APPROVAL_ARMED_OPERATOR_ONLY_VALUE ? { operatorApprovalOnly: true } : {}),
  };
}

function resolveMindCoreToolsServeCommand(): { command: string; args: string[] } {
  const packageRoot = resolveMindCorePackageRootSync({
    argv1: process.argv[1],
    moduleUrl: import.meta.url,
    cwd: process.cwd(),
  });
  if (!packageRoot) {
    throw new Error("mindcore-tools MCP: could not resolve the MindCore package root");
  }
  return {
    command: process.execPath,
    args: resolveRuntimeWorkerArgv(
      resolvePackageRuntimeProcessEntrypointUrl("mindcoreToolsServe", packageRoot),
    ),
  };
}

/**
 * MindCore CLI-harness runs get exactly one MCP server: this stdio entry
 * serving the ring-zero mindcore tool. The server keeps the "mindcore" name
 * so backend tool pre-approvals (e.g. Claude's --allowedTools mcp__mindcore__*)
 * apply without per-backend argument surgery.
 */
export function buildSystemAgentToolsMcpServerConfig(
  options: SystemAgentToolOptions,
): BundleMcpConfig {
  const entry = resolveMindCoreToolsServeCommand();
  const pendingProposal = options.proposalRef?.current;
  return {
    mcpServers: {
      mindcore: {
        command: entry.command,
        args: options.agentId
          ? [...entry.args, "--mindcore-agent-id", options.agentId]
          : entry.args,
        env: {
          [MINDCORE_TOOLS_MCP_TOOLS_ENV]: "mindcore" satisfies MindCoreToolsMcpToolId,
          [MINDCORE_TOOLS_MCP_SYSTEM_AGENT_SURFACE_ENV]: options.surface,
          // Per-turn approval state travels with the per-run MCP config; the
          // host mirrors proposal transitions back from tool events.
          ...(options.operatorApprovalOnly === true
            ? {
                [MINDCORE_TOOLS_MCP_SYSTEM_AGENT_APPROVAL_ARMED_ENV]:
                  APPROVAL_ARMED_OPERATOR_ONLY_VALUE,
              }
            : options.approvalArmed === true
              ? { [MINDCORE_TOOLS_MCP_SYSTEM_AGENT_APPROVAL_ARMED_ENV]: "1" }
              : {}),
          ...(pendingProposal
            ? { [MINDCORE_TOOLS_MCP_SYSTEM_AGENT_PROPOSAL_ENV]: pendingProposal }
            : {}),
        },
      },
    },
  };
}
