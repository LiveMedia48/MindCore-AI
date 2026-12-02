import type { MindCoreConfig } from "../../config/types.js";

export type DirectoryConfigParams = {
  cfg: MindCoreConfig;
  accountId?: string | null;
  query?: string | null;
  limit?: number | null;
};
