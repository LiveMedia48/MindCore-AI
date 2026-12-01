import { describe, expect, it } from "vitest";
import { McpStdioClient } from "../../src/mcp/stdio-client.js";

const serverScript = String.raw`
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const request = JSON.parse(line);
  if (request.id === undefined) return;
  let result = {};
  if (request.method === "initialize") result = { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "test-server", version: "1.0.0" } };
  else if (request.method === "tools/list") result = { tools: [{ name: "echo", description: "Echo text", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false } }] };
  else if (request.method === "tools/call") result = { content: [{ type: "text", text: request.params.arguments.text }] };
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }) + "\n");
});
`;

describe("McpStdioClient", () => {
  it("initializes a stdio server, lists tools, and calls a tool", async () => {
    const client = new McpStdioClient({ command: process.execPath, args: ["-e", serverScript], requestTimeoutMs: 3000 });
    await client.connect();
    const tools = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(["echo"]);
    const result = await client.callTool("echo", { text: "hello MCP" }) as { content: Array<{ text: string }> };
    expect(result.content[0]?.text).toBe("hello MCP");
    await client.close();
  });

  it("rejects use before connection", async () => {
    const client = new McpStdioClient({ command: process.execPath, args: ["-e", "process.exit(0)"] });
    await expect(client.listTools()).rejects.toThrow(/not connected/);
    await client.close();
  });
});
