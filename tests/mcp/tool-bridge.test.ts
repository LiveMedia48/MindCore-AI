import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ToolRegistry } from "../../src/core/tool-registry.js";
import { McpStdioClient } from "../../src/mcp/stdio-client.js";
import { registerMcpTools } from "../../src/mcp/tool-bridge.js";

const serverScript = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const request = JSON.parse(line);
  if (request.id === undefined) return;
  let result = {};
  if (request.method === "initialize") result = { protocolVersion: "2025-03-26", capabilities: {}, serverInfo: { name: "test-server", version: "1" } };
  else if (request.method === "tools/list") result = { tools: [{ name: "multiply", description: "Multiply numbers", inputSchema: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } }, required: ["a", "b"], additionalProperties: false } }] };
  else if (request.method === "tools/call") result = { content: [{ type: "text", text: String(request.params.arguments.a * request.params.arguments.b) }] };
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }) + "\n");
});
`;

describe("MCP tool bridge", () => {
  it("registers MCP tools with schema validation and cleanup", async () => {
    const client = new McpStdioClient({ command: process.execPath, args: ["-e", serverScript] });
    await client.connect();
    const registry = new ToolRegistry();
    const cleanup = await registerMcpTools("local", client, registry);
    expect(registry.list()[0]?.jsonSchema).toMatchObject({ type: "object", required: ["a", "b"] });
    await expect(registry.execute("mcp.local.multiply", { a: 6, b: 7 }, { sessionId: "mcp-test" })).resolves.toBe("42");
    await expect(registry.execute("mcp.local.multiply", { a: "6", b: 7 }, { sessionId: "mcp-test" })).rejects.toThrow(/must be a finite number/);
    cleanup();
    await expect(registry.execute("mcp.local.multiply", { a: 6, b: 7 }, { sessionId: "mcp-test" })).rejects.toThrow(/Unknown tool/);
    await client.close();
  });
});
