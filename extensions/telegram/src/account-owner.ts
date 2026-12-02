import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
import { resolveAgentRoute } from "mindcore/plugin-sdk/routing";

export function resolveTelegramAccountOwnerAgentId(params: {
  cfg: MindCoreConfig;
  accountId?: string | null;
}): string {
  const { cfg, accountId } = params;
  return resolveAgentRoute({ cfg, channel: "telegram", accountId }).agentId;
}
