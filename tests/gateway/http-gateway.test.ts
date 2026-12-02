import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HttpGateway } from "../../src/gateway/http-gateway.js";
import type { ModelAdapter, ModelRequest } from "../../src/core/types.js";
import { FileSessionStore } from "../../src/storage/session-store.js";
import { ToolRegistry } from "../../src/core/tool-registry.js";
import { z } from "zod";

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
    const ui = await fetch(base);
    expect(ui.status).toBe(200);
    expect(ui.headers.get("content-type")).toContain("text/html");
    expect(ui.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await ui.text()).toContain("MindCore AI Control");
    const response = await fetch(`${base}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "Hi" }] }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ object: "chat.completion", choices: [{ message: { content: "Hello from MindCore" } }] });
  });
  it("resumes a persisted session when a client sends a single new user message", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-gateway-session-"));
    const store = new FileSessionStore(directory);
    const seen: ModelRequest[] = [];
    const recordingAdapter: ModelAdapter = {
      provider: "recording",
      complete: async (request) => {
        seen.push({ ...request, messages: request.messages.map((message) => ({ ...message })) });
        return { message: { role: "assistant", content: `reply-${seen.length}` }, finishReason: "stop" };
      }
    };
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter: recordingAdapter, sessionStore: store });
    gateways.push(gateway);
    try {
      const address = await gateway.start();
      const url = `http://127.0.0.1:${address.port}/v1/chat/completions`;
      const sendTurn = (content: string) => fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session_id: "persist-session", messages: [{ role: "user", content }] })
      });
      const first = await sendTurn("first question");
      expect(first.status).toBe(200);
      expect((await first.json()).session_id).toBe("persist-session");
      const second = await sendTurn("follow-up question");
      expect(second.status).toBe(200);
      expect(seen[1]?.messages.map((message) => message.content)).toEqual(["first question", "reply-1", "follow-up question"]);
      expect((await store.read("persist-session")).map((message) => message.content)).toEqual(["first question", "reply-1", "follow-up question", "reply-2"]);
      const base = `http://127.0.0.1:${address.port}`;
      const listed = await fetch(`${base}/v1/sessions`);
      expect(await listed.json()).toMatchObject({ total: 1, data: [{ id: "persist-session", message_count: 4 }] });
      const detail = await fetch(`${base}/v1/sessions/persist-session`);
      expect((await detail.json()).messages).toHaveLength(4);
      expect((await fetch(`${base}/v1/sessions/persist-session`, { method: "DELETE" })).status).toBe(204);
      expect(await store.read("persist-session")).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  it("rejects session files that are symbolic links", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-session-symlink-"));
    const target = join(directory, "outside.txt");
    const link = join(directory, "linked.jsonl");
    const store = new FileSessionStore(directory);
    try {
      await writeFile(target, "protected");
      try { await symlink(target, link); } catch { return; }
      await expect(store.read("linked")).rejects.toThrow();
      await expect(store.append("linked", { role: "user", content: "should not write" })).rejects.toThrow();
      expect(await (await import("node:fs/promises")).readFile(target, "utf8")).toBe("protected");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  it("serializes concurrent requests for the same persistent session", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-session-lock-"));
    const store = new FileSessionStore(directory);
    const requestLengths: number[] = [];
    const delayedAdapter: ModelAdapter = {
      provider: "delayed",
      complete: async (request) => {
        requestLengths.push(request.messages.length);
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { message: { role: "assistant", content: `reply-${requestLengths.length}` }, finishReason: "stop" };
      }
    };
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter: delayedAdapter, sessionStore: store });
    gateways.push(gateway);
    try {
      const address = await gateway.start();
      const url = `http://127.0.0.1:${address.port}/v1/chat/completions`;
      const sendTurn = (content: string) => fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ session_id: "shared-session", messages: [{ role: "user", content }] })
      });
      const responses = await Promise.all([sendTurn("concurrent A"), sendTurn("concurrent B")]);
      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      expect(requestLengths.sort((a, b) => a - b)).toEqual([1, 3]);
      expect(await store.read("shared-session")).toHaveLength(4);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  it("lists the configured model through the OpenAI models endpoint", async () => {
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mindcore-test-model", adapter });
    gateways.push(gateway);
    const address = await gateway.start();
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/models`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ object: "list", data: [{ id: "mindcore-test-model", owned_by: "mindcore" }] });
  });
  it("pauses sensitive tools for a gateway approval and resumes after approval", async () => {
    const tools = new ToolRegistry();
    let executed = false;
    tools.register({
      name: "approved.task",
      description: "Perform a protected test operation",
      requiresApproval: true,
      inputSchema: z.object({ value: z.string() }),
      execute: async ({ value }) => { executed = true; return "executed " + value; }
    });
    let calls = 0;
    const approvalAdapter: ModelAdapter = {
      provider: "approval-test",
      complete: async () => {
        calls += 1;
        if (calls === 1) return {
          message: { role: "assistant", content: "", toolCalls: [{ id: "call-1", name: "approved.task", arguments: { value: "42" } }] },
          finishReason: "tool_calls"
        };
        return { message: { role: "assistant", content: "Protected operation complete" }, finishReason: "stop" };
      }
    };
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter: approvalAdapter, tools });
    gateways.push(gateway);
    const address = await gateway.start();
    const base = `http://127.0.0.1:${address.port}`;
    const chatPromise = fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Run protected operation" }] })
    });
    let approval: { id: string; toolName: string; input: unknown } | undefined;
    for (let attempt = 0; attempt < 50 && !approval; attempt += 1) {
      const response = await fetch(`${base}/v1/approvals`);
      const body = await response.json() as { data: Array<{ id: string; toolName: string; input: unknown }> };
      approval = body.data[0];
      if (!approval) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(approval).toMatchObject({ toolName: "approved.task", input: { value: "42" } });
    const decision = await fetch(`${base}/v1/approvals/${approval!.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ approved: true })
    });
    expect(decision.status).toBe(200);
    const response = await chatPromise;
    expect(response.status).toBe(200);
    expect((await response.json()).choices[0].message.content).toBe("Protected operation complete");
    expect(executed).toBe(true);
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
    expect((await fetch(`http://127.0.0.1:${address.port}/v1/sessions`)).status).toBe(401);
    expect((await fetch(`http://127.0.0.1:${address.port}/v1/models`)).status).toBe(401);
    expect((await fetch(`http://127.0.0.1:${address.port}/v1/approvals`)).status).toBe(401);
  });
  it("enforces the configured per-client request limit", async () => {
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter, rateLimitPerMinute: 1 }); gateways.push(gateway);
    const address = await gateway.start();
    const url = `http://127.0.0.1:${address.port}/v1/chat/completions`;
    const options = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "Hi" }] }) };
    expect((await fetch(url, options)).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${address.port}/v1/models`)).status).toBe(429);
    expect((await fetch(url, options)).status).toBe(429);
  });
  it("records approval decisions and exposes a bounded authenticated audit history", async () => {
    const tools = new ToolRegistry();
    tools.register({
      name: "audit.task",
      description: "An auditable operation",
      requiresApproval: true,
      inputSchema: z.object({ target: z.string() }),
      execute: async () => "done"
    });
    let call = 0;
    const auditAdapter: ModelAdapter = {
      provider: "audit-test",
      complete: async () => {
        call += 1;
        if (call === 1) return { message: { role: "assistant", content: "", toolCalls: [{ id: "audit-call", name: "audit.task", arguments: { target: "file.txt" } }] }, finishReason: "tool_calls" };
        return { message: { role: "assistant", content: "Finished" }, finishReason: "stop" };
      }
    };
    const gateway = new HttpGateway({ host: "127.0.0.1", port: 0, model: "mock", adapter: auditAdapter, tools, authToken: "audit-secret" });
    gateways.push(gateway);
    const address = await gateway.start();
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { authorization: "Bearer audit-secret", "content-type": "application/json" };
    const chat = fetch(`${base}/v1/chat/completions`, { method: "POST", headers, body: JSON.stringify({ session_id: "audit-session", messages: [{ role: "user", content: "Do it" }] }) });
    let pending: { id: string } | undefined;
    for (let attempt = 0; attempt < 50 && !pending; attempt += 1) {
      const response = await fetch(`${base}/v1/approvals`, { headers });
      pending = (await response.json() as { data: Array<{ id: string }> }).data[0];
      if (!pending) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(pending).toBeDefined();
    expect((await fetch(`${base}/v1/approvals/history`, { headers })).status).toBe(200);
    const decision = await fetch(`${base}/v1/approvals/${pending!.id}`, { method: "POST", headers, body: JSON.stringify({ approved: false }) });
    expect(decision.status).toBe(200);
    await chat;
    const history = await fetch(`${base}/v1/approvals/history?limit=10`, { headers });
    expect(await history.json()).toMatchObject({ data: [{ sessionId: "audit-session", toolName: "audit.task", input: { target: "file.txt" }, outcome: "denied" }] });
    expect((await fetch(`${base}/v1/approvals/history?limit=101`, { headers })).status).toBe(400);
    expect((await fetch(`${base}/v1/approvals/history`)).status).toBe(401);
  });
});
