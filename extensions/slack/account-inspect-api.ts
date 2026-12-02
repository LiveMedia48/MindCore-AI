import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
import { inspectSlackAccount } from "./src/account-inspect.js";

export function inspectSlackReadOnlyAccount(cfg: MindCoreConfig, accountId?: string | null) {
  return inspectSlackAccount({ cfg, accountId });
}
