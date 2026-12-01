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
  it("reports unknown agents as task errors", async () => {
    const coordinator = new AgentCoordinator();
    const results = await coordinator.runParallel([{ agentId: "missing", task: "Do work", sessionId: "x" }]);
    expect(results[0]).toMatchObject({ ok: false, error: "Unknown agent: missing" });
  });
});
