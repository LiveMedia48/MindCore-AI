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

  it("requires explicit approval for sensitive tools", async () => {
    const registry = new ToolRegistry();
    registry.register({ name: "system.run", description: "Run a command", requiresApproval: true, inputSchema: z.string(), execute: async (value) => value });
    await expect(registry.execute("system.run", "whoami", { sessionId: "test" })).rejects.toThrow(/requires explicit approval/);
    await expect(registry.execute("system.run", "whoami", { sessionId: "test", authorizeTool: async () => false })).rejects.toThrow(/not approved/);
    await expect(registry.execute("system.run", "whoami", { sessionId: "test", authorizeTool: async () => true })).resolves.toBe("whoami");
  });

  it("passes validated arguments to the approval callback", async () => {
    const registry = new ToolRegistry();
    registry.register({ name: "file.write", description: "Write a file", requiresApproval: true, inputSchema: z.object({ path: z.string() }), execute: async ({ path }) => path });
    let approvedInput: unknown;
    await expect(registry.execute("file.write", { path: "safe.txt" }, {
      sessionId: "test",
      authorizeTool: async (_tool, input) => { approvedInput = input; return true; }
    })).resolves.toBe("safe.txt");
    expect(approvedInput).toEqual({ path: "safe.txt" });
  });

  it("aborts a tool that exceeds its configured timeout", async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: "slow.task",
      description: "Wait until cancelled",
      inputSchema: z.string(),
      execute: async (_value, context) => await new Promise<string>((_resolve, reject) => {
        context.signal?.addEventListener("abort", () => reject(context.signal?.reason), { once: true });
      })
    });
    await expect(registry.execute("slow.task", "work", { sessionId: "test", timeoutMs: 10 })).rejects.toThrow(/timed out after 10ms/);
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