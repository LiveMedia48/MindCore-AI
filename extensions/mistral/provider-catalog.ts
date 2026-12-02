import { buildManifestModelProviderConfig } from "mindcore/plugin-sdk/provider-catalog-shared";
import type { ModelProviderConfig } from "mindcore/plugin-sdk/provider-model-shared";
import manifest from "./mindcore.plugin.json" with { type: "json" };

export function buildMistralProvider(): ModelProviderConfig {
  return buildManifestModelProviderConfig({
    providerId: "mistral",
    catalog: manifest.modelCatalog.providers.mistral,
  });
}
