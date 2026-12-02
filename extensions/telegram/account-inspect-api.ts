import type { MindCoreConfig } from "./runtime-api.js";
import { inspectTelegramAccount } from "./src/account-inspect.js";

export function inspectTelegramReadOnlyAccount(cfg: MindCoreConfig, accountId?: string | null) {
  return inspectTelegramAccount({ cfg, accountId });
}
