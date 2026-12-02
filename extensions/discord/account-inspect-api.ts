import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
import { inspectDiscordAccount } from "./src/account-inspect.js";

export function inspectDiscordReadOnlyAccount(cfg: MindCoreConfig, accountId?: string | null) {
  return inspectDiscordAccount({ cfg, accountId });
}
