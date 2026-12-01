import { afterEach, describe, expect, it } from "vitest";
import { HttpGateway } from "../../src/gateway/http-gateway.js";
import type { ModelAdapter, ModelRequest } from "../../src/core/types.js";

const adapter: ModelAdapter = { provider: "test", complete: async (_request: ModelRequest) => ({ message: { role: "assistant", content: "Hello from MindCore" }, finishReason: "stop" }) };
const gateways: HttpGateway[] = [];
afterEach(async () => { await Promise.all(gateways.splice(0).map((gateway) => gateway.close())); });

describe("HttpGateway", () => {
  it("serves health and OpenAI-compatible chat completions", async () => {
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter }); gateways.push(gateway);
    const address = await gateway.start();
    const base = `http://127.0.0.1:${address.port}`;
    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);
    const response = await fetch(`${base}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "Hi" }] }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ object: "chat.completion", choices: [{ message: { content: "Hello from MindCore" } }] });
  });
  it("serves OpenAI-compatible SSE streaming responses", async () => {
    const streamingAdapter: ModelAdapter = {
      provider: "stream-test",
      complete: async () => { throw new Error("complete should not be called"); },
      async *stream(_request: ModelRequest) {
        yield { type: "delta" as const, content: "Hello" };
        yield { type: "delta" as const, content: " live" };
        yield { type: "done" as const, finishReason: "stop" as const };
      }
    };
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter: streamingAdapter }); gateways.push(gateway);
    const address = await gateway.start();
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stream: true, messages: [{ role: "user", content: "Hi" }] })
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const body = await response.text();
    expect(body).toContain('"content":"Hello"');
    expect(body).toContain('"content":" live"');
    expect(body).toContain("data: [DONE]");
  });
  it("requires a token for remote binding", () => {
    expect(() => new HttpGateway({ host: "0.0.0.0", model: "mock", adapter, allowRemote: true })).toThrow(/auth token/);
  });
  it("rejects unauthorized requests when a token is configured", async () => {
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter, authToken: "secret-token" }); gateways.push(gateway);
    const address = await gateway.start();
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "Hi" }] }) });
    expect(response.status).toBe(401);
  });
  it("enforces the configured per-client request limit", async () => {
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter, rateLimitPerMinute: 1 }); gateways.push(gateway);
    const address = await gateway.start();
    const url = `http://127.0.0.1:${address.port}/v1/chat/completions`;
    const options = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "Hi" }] }) };
    expect((await fetch(url, options)).status).toBe(200);
    expect((await fetch(url, options)).status).toBe(429);
  });
});
