import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AgentRuntime } from "../../src/core/agent-runtime.js";
import { ToolRegistry } from "../../src/core/tool-registry.js";
import type { ModelAdapter, ModelRequest, ModelResponse } from "../../src/core/types.js";

function adapter(responses: ModelResponse[]): ModelAdapter {
  return { provider: "test", complete: vi.fn(async (_request: ModelRequest) => {
    const response = responses.shift(); if (!response) throw new Error("No mock response left"); return response;
  }) };
}

describe("AgentRuntime", () => {
  it("returns a normal assistant response", async () => {
    const model = adapter([{ message: { role: "assistant", content: "Hello" }, finishReason: "stop" }]);
    const runtime = new AgentRuntime(model, new ToolRegistry());
    const result = await runtime.run({ sessionId: "test", model: "mock", messages: [{ role: "user", content: "Hi" }] });
    expect(result.messages.at(-1)?.content).toBe("Hello");
    expect(result.turns).toBe(1);
  });
  it("executes a tool call and continues the model loop", async () => {
    const model = adapter([
      { message: { role: "assistant", content: "", toolCalls: [{ id: "call-1", name: "math.add", arguments: { a: 2, b: 3 } }] }, finishReason: "tool_calls" },
      { message: { role: "assistant", content: "The answer is 5." }, finishReason: "stop" }
    ]);
    const tools = new ToolRegistry();
    tools.register({ name: "math.add", description: "Add numbers", inputSchema: z.object({ a: z.number(), b: z.number() }), execute: async ({ a, b }) => String(a + b) });
    const result = await new AgentRuntime(model, tools).run({ sessionId: "test", model: "mock", messages: [{ role: "user", content: "2+3" }] });
    expect(result.messages.some((message) => message.role === "tool" && message.content === "5")).toBe(true);
    expect(result.messages.at(-1)?.content).toBe("The answer is 5.");
    expect(result.turns).toBe(2);
  });
  it("rejects invalid turn limits", async () => {
    const runtime = new AgentRuntime(adapter([]), new ToolRegistry());
    await expect(runtime.run({ sessionId: "test", model: "mock", messages: [], maxTurns: 0 })).rejects.toThrow(/maxTurns/);
  });
});
