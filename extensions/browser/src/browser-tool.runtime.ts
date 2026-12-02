import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
import { resolveOptionalIntegerOption } from "mindcore/plugin-sdk/number-runtime";
import { readRuntimeConfig as getRuntimeConfig } from "mindcore/plugin-sdk/runtime-config-snapshot";

export function resolveRuntimeImageSanitization(
  getConfig: () => MindCoreConfig = getRuntimeConfig,
): { maxDimensionPx: number } | undefined {
  const maxDimensionPx = resolveOptionalIntegerOption(
    getConfig().agents?.defaults?.imageMaxDimensionPx,
    { min: 1 },
  );
  if (maxDimensionPx === undefined) {
    return undefined;
  }
  return { maxDimensionPx };
}
