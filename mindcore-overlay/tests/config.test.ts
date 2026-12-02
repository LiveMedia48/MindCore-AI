import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";

describe("parseConfig", () => {
  it("applies safe defaults", () => {
    const config = parseConfig({ provider: { baseUrl: "https://api.example.com/v1", model: "model-x" } });
    expect(config.runtime.maxTurns).toBe(12); expect(config.security.allowRemoteGateway).toBe(false);
  });
  it("rejects invalid model endpoints", () => {
    expect(() => parseConfig({ provider: { baseUrl: "not-a-url", model: "x" } })).toThrow();
  });
});
