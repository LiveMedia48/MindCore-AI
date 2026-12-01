import { describe, expect, it } from "vitest";
import { AgentCoordinator } from "../../src/core/agent-coordinator.js";
import { AgentRuntime } from "../../src/core/agent-runtime.js";
import { ToolRegistry } from "../../src/core/tool-registry.js";
import type { ModelAdapter, ModelRequest } from "../../src/core/types.js";

function runtime(reply: string): AgentRuntime {
  const adapter: ModelAdapter = { provider: "test", complete: async (_request: ModelRequest) => ({ message: { role: "assistant", content: reply }, finishReason: "stop" }) };
  return new AgentRuntime(adapter, new ToolRegistry());
}

describe("AgentCoordinator", () => {
  it("runs registered agents independently", async () => {
    const coordinator = new AgentCoordinator();
    coordinator.register({ id: "researcher", name: "Researcher", description: "Find facts", model: "mock", systemPrompt: "Research carefully", runtime: runtime("research result") });
    coordinator.register({ id: "writer", name: "Writer", description: "Write clearly", model: "mock", systemPrompt: "Write clearly", runtime: runtime("draft result") });
    const results = await coordinator.runParallel([{ agentId: "researcher", task: "Research X", sessionId: "r1" }, { agentId: "writer", task: "Draft X", sessionId: "w1" }], { maxConcurrency: 2 });
    expect(results.map((result) => result.ok)).toEqual([true, true]);
    expect(results[0]).toMatchObject({ ok: true, result: { messages: [{ content: "Research carefully" }, { content: "Research X" }, { content: "research result" }] } });
  });
  it("lets a supervisor hand off to an approved specialist", async () => {
    const coordinator = new AgentCoordinator();
    coordinator.register({ id: "researcher", name: "Researcher", description: "Research tasks", model: "mock", systemPrompt: "You are a careful researcher", runtime: runtime("Verified research result") });
    const tools = new ToolRegistry();
    const handoff = coordinator.createHandoffTool({ allowedAgentIds: ["researcher"], maxHandoffs: 2 });
    expect(handoff.requiresApproval).toBe(true);
    tools.register(handoff);
    const responses = [
      { message: { role: "assistant" as const, content: "", toolCalls: [{ id: "handoff-1", name: "agents.handoff", arguments: { agentId: "researcher", task: "Research the topic" } }] }, finishReason: "tool_calls" as const },
      { message: { role: "assistant" as const, content: "Final answer based on specialist work" }, finishReason: "stop" as const }
    ];
    const supervisorAdapter: ModelAdapter = {
      provider: "supervisor-test",
      complete: async (_request: ModelRequest) => {
        const response = responses.shift();
        if (!response) throw new Error("No supervisor response remains");
        return response;
      }
    };
    coordinator.register({ id: "supervisor", name: "Supervisor", description: "Coordinates specialists", model: "mock", systemPrompt: "Delegate work to specialists when needed", runtime: new AgentRuntime(supervisorAdapter, tools) });
    const result = await coordinator.runTask({
      agentId: "supervisor",
      task: "Complete the research task",
      sessionId: "supervisor-session",
      authorizeTool: async () => true
    });
    expect(result.messages.some((message) => message.role === "tool" && message.content.includes("Verified research result"))).toBe(true);
    expect(result.messages.at(-1)?.content).toBe("Final answer based on specialist work");
  });
  it("enforces a maximum nested handoff depth", async () => {
    const coordinator = new AgentCoordinator();
    coordinator.register({ id: "researcher", name: "Researcher", description: "Research tasks", model: "mock", systemPrompt: "Research", runtime: runtime("done") });
    const handoff = coordinator.createHandoffTool({ allowedAgentIds: ["researcher"], maxDepth: 1 });
    const tools = new ToolRegistry();
    tools.register(handoff);
    await expect(tools.execute("agents.handoff", { agentId: "researcher", task: "Nested work" }, {
      sessionId: "root:handoff:1",
      authorizeTool: async () => true
    })).rejects.toThrow(/Maximum nested agent handoff depth/);
  });
  it("reports unknown agents as task errors", async () => {
    const coordinator = new AgentCoordinator();
    const results = await coordinator.runParallel([{ agentId: "missing", task: "Do work", sessionId: "x" }]);
    expect(results[0]).toMatchObject({ ok: false, error: "Unknown agent: missing" });
  });
});
