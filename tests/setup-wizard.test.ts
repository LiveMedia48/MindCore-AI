import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configFilePath, saveConfig, validateSavedConfig } from "../src/setup-wizard.js";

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

  it("writes setup atomically and keeps the previous profile as a backup", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-setup-"));
    const file = join(directory, "config.json");
    const profile = (model: string) => ({
      dataDir: "./.mindcore",
      logLevel: "info",
      provider: { kind: "openai-compatible", baseUrl: "http://localhost:11434/v1", apiKeyEnv: "OPENAI_API_KEY", model },
      runtime: { maxTurns: 12, toolTimeoutMs: 30000 },
      security: { requireToolApproval: true, allowRemoteGateway: false }
    });
    try {
      await saveConfig(profile("model-one"), file);
      await saveConfig(profile("model-two"), file);
      const current = JSON.parse(await readFile(file, "utf8")) as { provider: { model: string } };
      const backup = JSON.parse(await readFile(file + ".bak", "utf8")) as { provider: { model: string } };
      expect(current.provider.model).toBe("model-two");
      expect(backup.provider.model).toBe("model-one");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("rejects invalid persisted setup values", () => {
    expect(() => validateSavedConfig({ provider: { baseUrl: "bad", model: "" } })).toThrow();
  });
});
