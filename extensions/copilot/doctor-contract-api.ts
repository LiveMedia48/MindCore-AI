// Session-route ownership is static manifest metadata; no config fields are retired.
import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";

type LegacyConfigRule = {
  path: string[];
  message: string;
  match: (value: unknown) => boolean;
};

export const legacyConfigRules: LegacyConfigRule[] = [];

export function normalizeCompatibilityConfig({ cfg }: { cfg: MindCoreConfig }): {
  config: MindCoreConfig;
  changes: string[];
} {
  return { config: cfg, changes: [] };
}
