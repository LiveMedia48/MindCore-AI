import { describe, expect, it } from "vitest";
import { z } from "zod";
import { OpenAICompatibleAdapter } from "../../src/providers/openai-compatible.js";
import type { ModelRequest } from "../../src/core/types.js";

const request: ModelRequest = {
  model: "test-model",
  messages: [{ role: "user", content: "hello" }],
  tools: []
};

function sse(...events: unknown[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" }
  });
}

describe("OpenAICompatibleAdapter streaming", () => {
  it("requests SSE and emits text deltas in order", async () => {
    let sentBody: Record<string, unknown> | undefined;
    const adapter = new OpenAICompatibleAdapter({
      baseUrl: "https://provider.example/v1",
      fetch: async (_input, init) => {
        sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return sse(
          { choices: [{ delta: { content: "Hello" }, finish_reason: null }] },
          { choices: [{ delta: { content: " world" }, finish_reason: null }] },
          { choices: [{ delta: {}, finish_reason: "stop" }] }
        );
      }
    });

    const events = [];
    for await (const event of adapter.stream(request)) events.push(event);

    expect(sentBody?.stream).toBe(true);
    expect(events).toEqual([
      { type: "delta", content: "Hello" },
      { type: "delta", content: " world" },
      { type: "done", finishReason: "stop" }
    ]);
  });

  it("assembles streamed function tool-call fragments", async () => {
    const adapter = new OpenAICompatibleAdapter({
      baseUrl: "https://provider.example/v1",
      fetch: async () => sse(
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "call-1", function: { name: "math.", arguments: '{"value":' } }] }, finish_reason: null }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "add", arguments: "2}" } }] }, finish_reason: null }] },
        { choices: [{ delta: {}, finish_reason: "tool_calls" }] }
      )
    });

    const events = [];
    const tool = {
      name: "math.add",
      description: "Add",
      inputSchema: z.object({ value: z.number() }),
      execute: async () => "ok"
    };
    for await (const event of adapter.stream({ ...request, tools: [tool] })) events.push(event);

    expect(events.at(-1)).toEqual({
      type: "done",
      finishReason: "tool_calls",
      toolCalls: [{ id: "call-1", name: "math.add", arguments: { value: 2 } }]
    });
  });

  it("reports malformed SSE JSON instead of silently dropping it", async () => {
    const adapter = new OpenAICompatibleAdapter({
      baseUrl: "https://provider.example/v1",
      fetch: async () => new Response("data: {not-json}\n\n", { status: 200 })
    });

    await expect(async () => {
      for await (const _event of adapter.stream(request)) { /* consume stream */ }
    }).rejects.toThrow(/Invalid JSON/);
  });
});
