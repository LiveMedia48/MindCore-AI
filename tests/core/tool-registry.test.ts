import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ToolRegistry } from "../../src/core/tool-registry.js";

describe("ToolRegistry", () => {
  it("registers and executes a schema-validated tool", async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: "math.add",
      description: "Add two numbers",
      inputSchema: z.object({ a: z.number(), b: z.number() }),
      execute: async ({ a, b }) => String(a + b)
    });

    await expect(
      registry.execute("math.add", { a: 2, b: 3 }, { sessionId: "test" })
    ).resolves.toBe("5");
  });

  it("rejects invalid tool input", async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: "math.add",
      description: "Add two numbers",
      inputSchema: z.object({ a: z.number(), b: z.number() }),
      execute: async ({ a, b }) => String(a + b)
    });

    await expect(
      registry.execute("math.add", { a: "2", b: 3 }, { sessionId: "test" })
    ).rejects.toThrow(/Invalid input/);
  });

  it("rejects duplicate tool names", () => {
    const registry = new ToolRegistry();
    const tool = {
      name: "echo",
      description: "Echo input",
      inputSchema: z.string(),
      execute: async (value: string) => value
    };
    registry.register(tool);
    expect(() => registry.register(tool)).toThrow(/already registered/);
  });
});