import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
import {
  readRuntimeConfig as getRuntimeConfig,
  getRuntimeConfigSourceSnapshot,
} from "mindcore/plugin-sdk/runtime-config-snapshot";

export function loadBrowserConfigForRuntimeRefresh(): MindCoreConfig {
  return getRuntimeConfigSourceSnapshot() ?? getRuntimeConfig();
}
