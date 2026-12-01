import { describe, expect, it } from "vitest";
import { OpenAICompatibleAdapter } from "../../src/providers/openai-compatible.js";
import type { ModelRequest } from "../../src/core/types.js";

const request: ModelRequest = { model: "test-model", messages: [{ role: "user", content: "hello" }], tools: [] };

describe("OpenAICompatibleAdapter", () => {
  it("normalizes a chat completion response", async () => {
    const adapter = new OpenAICompatibleAdapter({ baseUrl: "https://provider.example/v1", fetch: async () => new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "hello back" } }] }), { status: 200 }) });
    await expect(adapter.complete(request)).resolves.toMatchObject({ message: { role: "assistant", content: "hello back" }, finishReason: "stop" });
  });
  it("retries transient provider status codes with bounded backoff", async () => {
    let calls = 0;
    const adapter = new OpenAICompatibleAdapter({
      baseUrl: "https://provider.example/v1",
      maxRetries: 1,
      retryBaseDelayMs: 1,
      fetch: async () => {
        calls += 1;
        if (calls === 1) return new Response("temporary unavailable", { status: 503 });
        return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "recovered" } }] }), { status: 200 });
      }
    });
    await expect(adapter.complete(request)).resolves.toMatchObject({ message: { content: "recovered" } });
    expect(calls).toBe(2);
  });

  it("retries transient network errors but does not retry permanent client errors", async () => {
    let networkCalls = 0;
    const networkAdapter = new OpenAICompatibleAdapter({
      baseUrl: "https://provider.example/v1",
      maxRetries: 1,
      retryBaseDelayMs: 1,
      fetch: async () => {
        networkCalls += 1;
        if (networkCalls === 1) throw new Error("socket reset");
        return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "network recovered" } }] }), { status: 200 });
      }
    });
    await expect(networkAdapter.complete(request)).resolves.toMatchObject({ message: { content: "network recovered" } });
    expect(networkCalls).toBe(2);

    let clientCalls = 0;
    const clientAdapter = new OpenAICompatibleAdapter({
      baseUrl: "https://provider.example/v1",
      maxRetries: 3,
      retryBaseDelayMs: 1,
      fetch: async () => { clientCalls += 1; return new Response(JSON.stringify({ error: "invalid request" }), { status: 400 }); }
    });
    await expect(clientAdapter.complete(request)).rejects.toThrow(/HTTP 400/);
    expect(clientCalls).toBe(1);
  });

  it("cancels a retry delay when the caller aborts", async () => {
    const controller = new AbortController();
    const adapter = new OpenAICompatibleAdapter({
      baseUrl: "https://provider.example/v1",
      maxRetries: 2,
      retryBaseDelayMs: 1_000,
      fetch: async () => new Response("busy", { status: 503 })
    });
    const pending = adapter.complete({ ...request, signal: controller.signal });
    setTimeout(() => controller.abort(new Error("cancel retry")), 10);
    await expect(pending).rejects.toThrow("cancel retry");
  });

  it("rejects insecure non-loopback endpoints", () => {
    expect(() => new OpenAICompatibleAdapter({ baseUrl: "http://provider.example/v1" })).toThrow(/HTTPS/);
  });
  it("parses function tool calls", async () => {
    const adapter = new OpenAICompatibleAdapter({ baseUrl: "https://provider.example/v1", fetch: async () => new Response(JSON.stringify({ choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "call-1", function: { name: "math.add", arguments: "null" } }] } }] }), { status: 200 }) });
    const result = await adapter.complete(request);
    expect(result.finishReason).toBe("tool_calls");
    expect(result.message.toolCalls?.[0]).toMatchObject({ id: "call-1", name: "math.add", arguments: null });
  });
});
