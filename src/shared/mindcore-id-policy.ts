/** Canonical opt-in for MindCore ID runtime and presentation boundaries. */
export function isMindCoreIdEnabled(config: { enabled?: boolean } | undefined): boolean {
  return config?.enabled === true;
}

/** Feature-owned plugin surfaces are absent until their owning feature is enabled. */
export function isMindCoreIdPluginVisible(
  pluginId: string,
  config: { gateway?: { mindcoreId?: { enabled?: boolean } } } | null | undefined,
): boolean {
  return pluginId !== "mindcore-id-access" || isMindCoreIdEnabled(config?.gateway?.mindcoreId);
}

/** A list filter that drops feature-owned plugins while their feature is off. */
export function idFeatureVisible(
  config: Parameters<typeof isMindCoreIdPluginVisible>[1],
): (plugin: { id: string }) => boolean {
  return (plugin) => isMindCoreIdPluginVisible(plugin.id, config);
}
