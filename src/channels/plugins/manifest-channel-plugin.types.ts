import type { MindCoreConfig } from "../../config/types.mindcore.js";
import type { ChannelConfigSchema } from "./types.config.js";

type ManifestChannelAccount = {
  accountId: string;
  name?: string;
  config: Record<string, unknown>;
};

/** Metadata adapters expose account inspection without loading channel runtime contracts. */
export type ManifestChannelPlugin = {
  id: string;
  meta: {
    id: string;
    label: string;
    selectionLabel: string;
    detailLabel?: string;
    systemImage?: string;
    docsPath: string;
    blurb: string;
    preferOver?: readonly string[];
  };
  capabilities: { chatTypes: ["direct"] };
  commands?: {
    nativeCommandsAutoEnabled?: boolean;
    nativeSkillsAutoEnabled?: boolean;
  };
  configSchema?: ChannelConfigSchema;
  config: {
    listAccountIds: (cfg: MindCoreConfig) => string[];
    defaultAccountId: (cfg: MindCoreConfig) => string;
    resolveAccount: (cfg: MindCoreConfig, accountId?: string | null) => ManifestChannelAccount;
    isEnabled: (account: ManifestChannelAccount, cfg: MindCoreConfig) => boolean;
    isConfigured: (account: ManifestChannelAccount, cfg: MindCoreConfig) => boolean;
    hasConfiguredState: (params: { cfg: MindCoreConfig; env?: NodeJS.ProcessEnv }) => boolean;
  };
};
