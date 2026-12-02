import type { MindCoreConfig } from "../../config/types.mindcore.js";

/** Commits a non-interactive onboard config update with pending plugin records handled first. */
export async function commitNonInteractiveOnboardConfig(params: {
  nextConfig: MindCoreConfig;
  baseConfig: MindCoreConfig;
  baseHash?: string;
  reset?: boolean;
}): Promise<MindCoreConfig> {
  const { writeWizardConfigFile } = await import("../../wizard/setup.shared.js");
  // Ordinary onboard reruns must preserve existing agents.entries / bindings.
  // Only explicit --reset may allow a config size drop; see mindcore#84692.
  return (
    await writeWizardConfigFile(params.nextConfig, {
      mergeBase: params.baseConfig,
      allowConfigSizeDrop: params.reset === true,
      ...(params.baseHash !== undefined ? { baseHash: params.baseHash } : {}),
    })
  ).nextConfig;
}
