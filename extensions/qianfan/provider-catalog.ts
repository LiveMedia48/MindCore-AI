import { buildManifestModelProviderConfig } from "mindcore/plugin-sdk/provider-catalog-shared";
import type { ModelProviderConfig } from "mindcore/plugin-sdk/provider-model-shared";
import manifest from "./mindcore.plugin.json" with { type: "json" };

export const QIANFAN_BASE_URL = "https://qianfan.baidubce.com/v2";
export const QIANFAN_DEFAULT_MODEL_ID = "deepseek-v4-pro";

export function buildQianfanProvider(): ModelProviderConfig {
  return buildManifestModelProviderConfig({
    providerId: "qianfan",
    catalog: manifest.modelCatalog.providers.qianfan,
  });
}
