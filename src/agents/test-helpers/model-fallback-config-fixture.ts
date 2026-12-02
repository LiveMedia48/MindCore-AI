/** Model-selection config fixtures for fallback and off-catalog routes. */
import type { MindCoreConfig } from "../../config/types.mindcore.js";

export function createFixtureRouteModels(): MindCoreConfig["models"] {
  return {
    providers: {
      "fixture-route": {
        api: "openai-responses",
        baseUrl: "https://fixture.invalid/v1",
        models: [],
      },
    },
  };
}

export function makeModelFallbackCfg(overrides: Partial<MindCoreConfig> = {}): MindCoreConfig {
  return {
    agents: {
      defaults: {
        model: {
          primary: "openai/gpt-4.1-mini",
          fallbacks: ["anthropic/claude-haiku-3-5"],
        },
      },
    },
    ...overrides,
  } as MindCoreConfig;
}

export function createModelFallbackConfig(primary: string, fallbacks: string[]): MindCoreConfig {
  return {
    agents: {
      defaults: {
        model: { primary, fallbacks },
      },
    },
  };
}

export function createFixtureProviderModels(baseUrl: string): MindCoreConfig["models"] {
  return { providers: { fixture: { api: "openai-completions", baseUrl, models: [] } } };
}
