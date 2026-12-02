import type { MindCoreConfig } from "../config/types.mindcore.js";

const DEFAULT_REMOTE_MODEL_CATALOG_URL = "https://catalog.mindcore.ai/models/v3/catalog.json";
// Released clients stored downloads from these defaults. Until the first v3 download lands,
// an upgraded default install keeps serving that catalog, including offline.
const RETIRED_DEFAULT_REMOTE_MODEL_CATALOG_URLS: ReadonlySet<string> = new Set([
  "https://catalog.mindcore.ai/models/v1/catalog.json",
  "https://catalog.mindcore.ai/models/v2/catalog.json",
]);

export function isRemoteModelCatalogRefreshEnabled(config: MindCoreConfig): boolean {
  return config.models?.catalogRefresh?.enabled !== false;
}

export function resolveRemoteCatalogUrl(config: MindCoreConfig): string {
  return config.models?.catalogRefresh?.url?.trim() || DEFAULT_REMOTE_MODEL_CATALOG_URL;
}

/** Whether a catalog downloaded from `sourceUrl` may serve the configured source. */
export function isRemoteCatalogSourceActive(config: MindCoreConfig, sourceUrl: string): boolean {
  const url = resolveRemoteCatalogUrl(config);
  return (
    sourceUrl === url ||
    (url === DEFAULT_REMOTE_MODEL_CATALOG_URL &&
      RETIRED_DEFAULT_REMOTE_MODEL_CATALOG_URLS.has(sourceUrl))
  );
}
