# Model Context Protocol (MCP)

MindCore has an initial MCP stdio client and tool bridge.

## CLI usage

Set the executable and its argument array, then inspect the tools and start an interactive session:

```bash
export MINDCORE_MCP_COMMAND=node
export MINDCORE_MCP_ARGS='["./trusted-mcp-server.js"]'
pnpm dev mcp
pnpm dev chat
```

The chat command connects the configured server and registers its tools. With tool approval enabled, MindCore prompts before each call. The CLI currently supports one configured stdio server per process.

## Library usage

```ts
import { ToolRegistry } from "./src/core/tool-registry.js";
import { McpStdioClient } from "./src/mcp/stdio-client.js";
import { registerMcpTools } from "./src/mcp/tool-bridge.js";

const client = new McpStdioClient({
  command: "node",
  args: ["./trusted-mcp-server.js"],
  requestTimeoutMs: 30_000
});

await client.connect();
const registry = new ToolRegistry();
const unregister = await registerMcpTools("local-tools", client, registry);

// The agent runtime can now receive these registered tools.
const availableTools = registry.list();

// On shutdown:
unregister();
await client.close();
```

The client starts the configured executable directly with `shell: false`, performs MCP initialization, lists tools, and sends tool calls over newline-delimited JSON-RPC stdio. Request timeouts, abort notifications, response-size limits, and process cleanup are included.

## Security boundary

An MCP server executable runs as a child process with the operating-system permissions of MindCore. Only configure commands and arguments from sources you trust. Environment variables are inherited by default; pass only trusted server configuration and avoid exposing unrelated secrets. MCP tool descriptions and results are untrusted data. The tool bridge validates supported JSON Schema keywords before registering tools and validates arguments again at execution time. Tool policy and approval checks still apply through MindCore's ToolRegistry.

## Current limitations

- Initial transport is local stdio only; HTTP/SSE and Streamable HTTP transports are not implemented.
- No automatic server discovery or configuration UI/CLI yet.
- The bridge supports a deliberately limited JSON Schema subset and fails closed on unsupported keywords; it does not implement every JSON Schema composition or reference feature.
- Server process isolation is not a sandbox. A configured MCP server can access the host as its operating-system user.
- Resource, prompt, sampling, roots, elicitation, and notification APIs are not implemented yet; this bridge currently focuses on tools/list and tools/call.
