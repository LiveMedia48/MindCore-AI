import { afterEach, expect, it, vi } from "vitest";
import { getGatewayToolCallerIdentity } from "../agents/tools/gateway-caller-context.js";
import { resolveToolsMcpAgentId, resolveToolsMcpSessionContext } from "./agent-session-env.js";
import { resolveMindCoreToolsForMcp } from "./mindcore-tools-serve.js";
const { callGatewayTool } = vi.hoisted(() => ({ callGatewayTool: vi.fn() }));
vi.mock("../config/config.js", async (original) => ({
  ...(await original<typeof import("../config/config.js")>()),
  getRuntimeConfig: () => ({ agents: { ownership: "explicit", entries: { main: {}, work: {} } } }),
}));
vi.mock("../agents/tools/gateway.js", async (original) => ({
  ...(await original<typeof import("../agents/tools/gateway.js")>()),
  callGatewayTool,
}));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

it("carries the private argv owner and exact logical key into the real automations tool", async () => {
  const agentId = resolveToolsMcpAgentId(["--mindcore-agent-id", "work"]);
  expect(resolveToolsMcpSessionContext({ agentId, agentSessionKey: "global" })).toEqual({
    agentId: "work",
    sessionKey: "global",
  });
  vi.stubEnv("MINDCORE_TOOLS_MCP_AGENT_SESSION_KEY", "global");
  const [tool] = await resolveMindCoreToolsForMcp({ agentId });
  callGatewayTool.mockImplementationOnce(async () => {
    expect(getGatewayToolCallerIdentity()).toMatchObject({
      agentId: "work",
      sessionKey: "global",
    });
    return { enabled: true };
  });
  await tool!.execute("owner-proof", { action: "status" });
  expect(callGatewayTool).toHaveBeenCalledOnce();
  vi.stubEnv("MINDCORE_TOOLS_MCP_AGENT_SESSION_KEY", "agent:work:main");
  await expect(resolveMindCoreToolsForMcp({ agentId: "main" })).rejects.toThrow(
    "matching explicit",
  );
});

it("rejects missing or duplicate private argv owners", () => {
  expect(() => resolveToolsMcpAgentId(["--mindcore-agent-id"])).toThrow("requires one");
  expect(() =>
    resolveToolsMcpAgentId(["--mindcore-agent-id", "work", "--mindcore-agent-id", "main"]),
  ).toThrow("requires one");
});
