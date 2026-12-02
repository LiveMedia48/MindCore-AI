import { defineSingleProviderPluginEntry } from "mindcore/plugin-sdk/provider-entry";
import { buildProviderReplayFamilyHooks } from "mindcore/plugin-sdk/provider-model-shared";
import { applyParticleConfig } from "./onboard.js";
import manifest from "./mindcore.plugin.json" with { type: "json" };

export default defineSingleProviderPluginEntry({
  id: "particle",
  name: "Particle Provider",
  description: "Particle model provider",
  manifest,
  provider: {
    label: "Particle",
    docsPath: "/providers/particle",
    manifestAuth: { applyConfig: applyParticleConfig },
    catalog: { liveModelDiscovery: true, discoveryMode: "strict" },
    ...buildProviderReplayFamilyHooks({ family: "openai-compatible" }),
  },
});
