import { describe, expect, it } from "vitest";
import { OpenAICompatibleAdapter } from "../../src/providers/openai-compatible.js";
import type { ModelRequest } from "../../src/core/types.js";

const request: ModelRequest = { model: "test-model", messages: [{ role: "user", content: "hello" }], tools: [] };

describe("OpenAICompatibleAdapter", () => {
  it("normalizes a chat completion response", async () => {
    const adapter = new OpenAICompatibleAdapter({ baseUrl: "https://provider.example/v1", fetch: async () => new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "hello back" } }] }), { status: 200 }) });
    await expect(adapter.complete(request)).resolves.toMatchObject({ message: { role: "assistant", content: "hello back" }, finishReason: "stop" });
  });
  it("rejects insecure non-loopback endpoints", () => {
    expect(() => new OpenAICompatibleAdapter({ baseUrl: "http://provider.example/v1" })).toThrow(/HTTPS/);
  });
  it("parses function tool calls", async () => {
    const adapter = new OpenAICompatibleAdapter({ baseUrl: "https://provider.example/v1", fetch: async () => new Response(JSON.stringify({ choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "call-1", function: { name: "math.add", arguments: "{\\"a\\":2}" } }] } }] }), { status: 200 }) });
    const result = await adapter.complete(request);
    expect(result.finishReason).toBe("tool_calls");
    expect(result.message.toolCalls?.[0]).toMatchObject({ id: "call-1", name: "math.add", arguments: { a: 2 } });
  });
}
