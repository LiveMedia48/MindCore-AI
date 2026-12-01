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
  it("streams assistant deltas and returns the accumulated result", async () => {
    const model: ModelAdapter = {
      provider: "stream-test",
      complete: async () => { throw new Error("complete should not be called"); },
      async *stream() {
        yield { type: "delta" as const, content: "Hello" };
        yield { type: "delta" as const, content: " stream" };
        yield { type: "done" as const, finishReason: "stop" as const };
      }
    };
    const events = [];
    const lifecycleEvents: string[] = [];
    for await (const event of new AgentRuntime(model, new ToolRegistry()).stream({
      sessionId: "stream-test",
      model: "mock",
      messages: [{ role: "user", content: "Hi" }],
      onEvent: (event) => { lifecycleEvents.push(event.type); }
    })) events.push(event);

    expect(events.slice(0, 2)).toEqual([{ type: "delta", content: "Hello" }, { type: "delta", content: " stream" }]);
    expect(events.at(-1)).toMatchObject({ type: "done", result: { turns: 1, messages: [{ role: "user" }, { role: "assistant", content: "Hello stream" }] } });
    expect(lifecycleEvents).toEqual(["run_started", "assistant_message", "run_finished"]);
  });
  it("streams through tool calls and continues to a final assistant response", async () => {
    let modelTurn = 0;
    const model: ModelAdapter = {
      provider: "stream-tool-test",
      complete: async () => { throw new Error("complete should not be called"); },
      async *stream() {
        modelTurn += 1;
        if (modelTurn === 1) {
          yield { type: "done" as const, finishReason: "tool_calls" as const, toolCalls: [{ id: "call-stream-1", name: "math.double", arguments: { value: 6 } }] };
        } else {
          yield { type: "delta" as const, content: "12" };
          yield { type: "done" as const, finishReason: "stop" as const };
        }
      }
    };
    const tools = new ToolRegistry();
    tools.register({ name: "math.double", description: "Double a number", inputSchema: z.object({ value: z.number() }), execute: async ({ value }) => String(value * 2) });
    const events = [];
    for await (const event of new AgentRuntime(model, tools).stream({
      sessionId: "stream-tool-test",
      model: "mock",
      messages: [{ role: "user", content: "Double 6" }]
    })) events.push(event);
    expect(modelTurn).toBe(2);
    expect(events).toContainEqual({ type: "delta", content: "12" });
    const finalEvent = events.at(-1);
    expect(finalEvent?.type).toBe("done");
    if (finalEvent?.type === "done") {
      expect(finalEvent.result.finishReason).toBe("stop");
      expect(finalEvent.result.messages).toContainEqual({ role: "tool", name: "math.double", content: "12", toolCallId: "call-stream-1" });
      expect(finalEvent.result.messages.at(-1)).toMatchObject({ role: "assistant", content: "12" });
    }
  });
  it("rejects invalid turn limits", async () => {
    const runtime = new AgentRuntime(adapter([]), new ToolRegistry());
    await expect(runtime.run({ sessionId: "test", model: "mock", messages: [], maxTurns: 0 })).rejects.toThrow(/maxTurns/);
  });
});
