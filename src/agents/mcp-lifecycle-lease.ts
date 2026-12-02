import type { MindCoreStateDatabaseOptions } from "../state/mindcore-state-db.js";
import {
  withMindCoreStateLeaseAsync,
  type MindCoreStateAsyncLeaseContext,
} from "../state/mindcore-state-lease.js";
import { captureMindCoreStateWorkerContext } from "../state/mindcore-state-worker-context.js";

const MCP_LIFECYCLE_LEASE_SCOPE = "core:claw-mcp-lifecycle";
const MCP_LIFECYCLE_LEASE_MS = 5 * 60_000;
const MCP_LIFECYCLE_WAIT_MS = 10 * 60_000;

type McpLifecycleLeaseOptions = Pick<MindCoreStateDatabaseOptions, "env" | "path">;

/** Serialize ownership decisions and global config mutations for one MCP server. */
export async function withMcpLifecycleLease<T>(
  name: string,
  options: McpLifecycleLeaseOptions,
  run: (lease: MindCoreStateAsyncLeaseContext) => Promise<T>,
): Promise<T> {
  return await withMindCoreStateLeaseAsync(
    {
      scope: MCP_LIFECYCLE_LEASE_SCOPE,
      key: name.trim(),
      leaseMs: MCP_LIFECYCLE_LEASE_MS,
      waitMs: MCP_LIFECYCLE_WAIT_MS,
      leaseLabel: "Template MCP lifecycle lease",
      operationLabel: "templates.mcp.lifecycle.lease",
    },
    captureMindCoreStateWorkerContext(options),
    run,
  );
}
