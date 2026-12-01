import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ToolRegistry } from "../../src/core/tool-registry.js";
import { PluginManager } from "../../src/plugins/plugin-manager.js";

describe("PluginManager", () => {
  it("registers and removes plugin tools with plugin lifecycle", async () => {
    const tools = new ToolRegistry();
    const manager = new PluginManager(tools, "./plugin-data", { info: vi.fn(), warn: vi.fn(), error: vi.fn() });
    await manager.load({ id: "test-plugin", name: "Test", version: "1.0.0", setup: ({ registerTool }) => registerTool({ name: "test.echo", description: "Echo", inputSchema: z.string(), execute: async (value) => value }) });
    expect(tools.list().map((tool) => tool.name)).toContain("test.echo");
    expect(await manager.unload("test-plugin")).toBe(true);
    expect(tools.list()).toHaveLength(0);
  });
  it("rolls back tools if plugin setup fails", async () => {
    const tools = new ToolRegistry();
    const manager = new PluginManager(tools, "./plugin-data");
    await expect(manager.load({ id: "broken-plugin", name: "Broken", version: "1", setup: ({ registerTool }) => { registerTool({ name: "broken.tool", description: "Broken", inputSchema: z.string(), execute: async (value) => value }); throw new Error("setup failed"); } })).rejects.toThrow(/setup failed/);
    expect(tools.list()).toHaveLength(0);
  });
});
