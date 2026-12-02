import type { MindCoreConfig } from "../../../../src/config/types.mindcore.js";

export function withFixturePlugin(
  config: MindCoreConfig,
  pluginDir: string,
  pluginId: string,
): MindCoreConfig {
  return {
    ...config,
    plugins: {
      ...config.plugins,
      enabled: true,
      allow: [...new Set([...(config.plugins?.allow ?? []), pluginId])],
      load: {
        ...config.plugins?.load,
        paths: [...new Set([...(config.plugins?.load?.paths ?? []), pluginDir])],
      },
      entries: {
        ...config.plugins?.entries,
        [pluginId]: { enabled: true },
      },
    },
  };
}
