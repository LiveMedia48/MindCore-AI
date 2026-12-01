import { describe, expect, it } from "vitest";
import { configFilePath, validateSavedConfig } from "../src/setup-wizard.js";

describe("advanced setup configuration", () => {
  it("uses a configurable absolute config path", () => {
    const previous = process.env.MINDCORE_CONFIG;
    process.env.MINDCORE_CONFIG = "./test-mindcore-config.json";
    try {
      expect(configFilePath()).toMatch(/test-mindcore-config\.json$/);
      expect(configFilePath()).toMatch(/^\//);
    } finally {
      if (previous === undefined) delete process.env.MINDCORE_CONFIG;
      else process.env.MINDCORE_CONFIG = previous;
    }
  });

  it("validates persisted setup values with the runtime schema", () => {
    const config = validateSavedConfig({
      dataDir: "./.mindcore",
      logLevel: "info",
      provider: { kind: "openai-compatible", baseUrl: "http://localhost:11434/v1", apiKeyEnv: "OPENAI_API_KEY", model: "qwen2.5" },
      runtime: { maxTurns: 16, toolTimeoutMs: 45000 },
      security: { requireToolApproval: true, allowRemoteGateway: false }
    });
    expect(config.provider.model).toBe("qwen2.5");
    expect(config.runtime.maxTurns).toBe(16);
    expect(config.security.requireToolApproval).toBe(true);
  });

  it("rejects invalid persisted setup values", () => {
    expect(() => validateSavedConfig({ provider: { baseUrl: "bad", model: "" } })).toThrow();
  });
});
