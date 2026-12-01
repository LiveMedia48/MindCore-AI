import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ToolPolicy } from "../../src/core/tool-policy.js";
import { ToolRegistry } from "../../src/core/tool-registry.js";

describe("ToolPolicy", () => {
  const tool = { name: "files.read", description: "Read a file", inputSchema: z.string(), execute: async (value: string) => value };
  it("denies tools outside an allowlist", () => {
    const policy = new ToolPolicy({ allow: ["math.add"] });
    expect(policy.evaluate(tool).allowed).toBe(false);
  });
  it("gives deny rules precedence", () => {
    const policy = new ToolPolicy({ allow: ["files.read"], deny: ["files.read"] });
    expect(policy.evaluate(tool)).toMatchObject({ allowed: false });
  });
  it("can require approval for every tool", async () => {
    const registry = new ToolRegistry(new ToolPolicy({ requireApprovalForAll: true }));
    registry.register(tool);
    await expect(registry.execute("files.read", "README.md", { sessionId: "test" })).rejects.toThrow(/requires explicit approval/);
  });
});
