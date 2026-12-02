import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import { AgentRuntime } from "../core/agent-runtime.js";
import { ToolRegistry } from "../core/tool-registry.js";
import type { ModelAdapter, AgentMessage } from "../core/types.js";
import type { FileSessionStore } from "../storage/session-store.js";
import type { FileApprovalAuditStore } from "../storage/approval-audit-store.js";
import { CONTROL_UI_HTML } from "./control-ui.js";
import { ApprovalBroker } from "./approval-broker.js";

const chatRequestSchema = z.object({
  model: z.string().min(1).optional(),
  session_id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/).optional(),
  messages: z.array(z.object({ role: z.enum(["system", "user", "assistant", "tool"]), content: z.string(), name: z.string().optional(), tool_call_id: z.string().optional() })).min(1).max(256),
  max_turns: z.number().int().min(1).max(64).optional(),
  stream: z.boolean().optional()
});
export interface HttpGatewayOptions { host?: string; port?: number; model: string; adapter: ModelAdapter; tools?: ToolRegistry; authToken?: string; allowRemote?: boolean; maxBodyBytes?: number; maxTurns?: number; toolTimeoutMs?: number; rateLimitPerMinute?: number; sessionStore?: FileSessionStore; approvalAuditStore?: FileApprovalAuditStore; }

function send(response: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}): void {
  const body = JSON.stringify(value);
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(body), "cache-control": "no-store", ...headers });
  response.end(body);
}
function writeSse(response: ServerResponse, value: unknown): Promise<void> {
  if (response.write(`data: ${JSON.stringify(value)}\n\n`)) return Promise.resolve();
  return new Promise((resolveWrite) => response.once("drain", resolveWrite));
}
async function readBody(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) throw new Error("Request body too large");
    chunks.push(buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new Error("Request body must be valid JSON"); }
}

export class HttpGateway {
  readonly #server: Server;
  readonly #approvalBroker: ApprovalBroker;
  readonly #rateBuckets = new Map<string, { windowStart: number; count: number }>();
  readonly #options: Required<Pick<HttpGatewayOptions, "host" | "port" | "maxBodyBytes" | "maxTurns" | "rateLimitPerMinute">> & HttpGatewayOptions;
  constructor(options: HttpGatewayOptions) {
    const host = options.host ?? "127.0.0.1";
    const rateLimit = options.rateLimitPerMinute ?? 60;
    if (!Number.isInteger(rateLimit) || rateLimit < 1 || rateLimit > 10000) throw new Error("rateLimitPerMinute must be between 1 and 10000");
    const loopback = host === "127.0.0.1" || host === "localhost" || host === "::1";
    if (!loopback && (!options.allowRemote || !options.authToken)) throw new Error("Remote gateway binding requires allowRemote=true and an auth token");
    this.#options = { ...options, host, port: options.port ?? 3333, maxBodyBytes: options.maxBodyBytes ?? 1_048_576, maxTurns: options.maxTurns ?? 12, rateLimitPerMinute: rateLimit };
    this.#approvalBroker = new ApprovalBroker(120_000, options.approvalAuditStore ? (record) => options.approvalAuditStore!.append(record) : undefined);
    this.#server = createServer((request, response) => { void this.#handle(request, response); });
    this.#server.requestTimeout = 30_000;
    this.#server.headersTimeout = 15_000;
    this.#server.keepAliveTimeout = 5_000;
  }
  async start(): Promise<AddressInfo> {
    await new Promise<void>((resolveStart, reject) => {
      this.#server.once("error", reject);
      this.#server.listen(this.#options.port, this.#options.host, () => { this.#server.off("error", reject); resolveStart(); });
    });
    return this.#server.address() as AddressInfo;
  }
  async close(): Promise<void> {
    this.#approvalBroker.close();
    await this.#approvalBroker.flush();
    if (this.#server.listening) {
      await new Promise<void>((resolveClose, reject) => this.#server.close((error) => error ? reject(error) : resolveClose()));
    }
  }
  #authorized(request: IncomingMessage): boolean {
    if (!this.#options.authToken) return true;
    const authorization = request.headers.authorization ?? "";
    const supplied = authorization.startsWith("Bearer ") ? Buffer.from(authorization.slice(7)) : Buffer.alloc(0);
    const expected = Buffer.from(this.#options.authToken);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  }
  #sessionLocks = new Map<string, Promise<void>>();

  async #withSessionLock<T>(sessionId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.#sessionLocks.get(sessionId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolveLock) => { release = resolveLock; });
    this.#sessionLocks.set(sessionId, current);
    await previous;
    try { return await operation(); }
    finally {
      release();
      if (this.#sessionLocks.get(sessionId) === current) this.#sessionLocks.delete(sessionId);
    }
  }
  #consumeRateLimit(clientKey: string, now: number): 429 | 503 | 0 {
    const bucket = this.#rateBuckets.get(clientKey);
    if (bucket) {
      if (now - bucket.windowStart >= 60_000) {
        this.#rateBuckets.set(clientKey, { windowStart: now, count: 1 });
        return 0;
      }
      if (bucket.count >= this.#options.rateLimitPerMinute) return 429;
      bucket.count += 1;
      return 0;
    }
    if (this.#rateBuckets.size >= 4096) {
      for (const [key, value] of this.#rateBuckets) {
        if (now - value.windowStart >= 60_000) this.#rateBuckets.delete(key);
      }
      if (this.#rateBuckets.size >= 4096) return 503;
    }
    this.#rateBuckets.set(clientKey, { windowStart: now, count: 1 });
    return 0;
  }
  async #handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      if (request.method === "GET" && url.pathname === "/health") { send(response, 200, { status: "ok", service: "MindCore AI" }); return; }
      if (request.method === "GET" && url.pathname === "/") {
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-length": Buffer.byteLength(CONTROL_UI_HTML),
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
        });
        response.end(CONTROL_UI_HTML);
        return;
      }
      if (!this.#authorized(request)) { send(response, 401, { error: { message: "Unauthorized" } }); return; }
      const clientKey = request.socket.remoteAddress ?? "unknown";
      const limitStatus = this.#consumeRateLimit(clientKey, Date.now());
      if (limitStatus) {
        send(response, limitStatus, { error: { message: limitStatus === 429 ? "Rate limit exceeded" : "Gateway rate limiter is at capacity" } });
        return;
      }
      if (request.method === "GET" && url.pathname === "/v1/sessions") {
        if (!this.#options.sessionStore) { send(response, 503, { error: { message: "Persistent sessions are not configured" } }); return; }
        const ids = await this.#options.sessionStore.list();
        const sessions = await Promise.all(ids.slice(-100).map(async (id) => ({ id, message_count: (await this.#options.sessionStore!.read(id)).length })));
        send(response, 200, { object: "list", total: ids.length, data: sessions });
        return;
      }
      const sessionMatch = url.pathname.match(/^\/v1\/sessions\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,127})$/);
      if (sessionMatch && request.method === "GET") {
        if (!this.#options.sessionStore) { send(response, 503, { error: { message: "Persistent sessions are not configured" } }); return; }
        const sessionId = sessionMatch[1]!;
        const messages = await this.#withSessionLock(sessionId, () => this.#options.sessionStore!.readRecent(sessionId));
        if (!messages.length) { send(response, 404, { error: { message: "Session not found" } }); return; }
        send(response, 200, { session_id: sessionId, messages });
        return;
      }
      if (sessionMatch && request.method === "DELETE") {
        if (!this.#options.sessionStore) { send(response, 503, { error: { message: "Persistent sessions are not configured" } }); return; }
        const deleted = await this.#withSessionLock(sessionMatch[1]!, () => this.#options.sessionStore!.delete(sessionMatch[1]!));
        if (!deleted) { send(response, 404, { error: { message: "Session not found" } }); return; }
        response.writeHead(204, { "cache-control": "no-store" });
        response.end();
        return;
      }
      if (request.method === "GET" && url.pathname === "/v1/approvals") {
        send(response, 200, { object: "list", data: this.#approvalBroker.list() });
        return;
      }
      if (request.method === "GET" && url.pathname === "/v1/approvals/history") {
        const requestedLimit = Number(url.searchParams.get("limit") ?? "100");
        if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100) {
          send(response, 400, { error: { message: "limit must be an integer between 1 and 100" } });
          return;
        }
        try {
          await this.#approvalBroker.flush();
          const data = this.#options.approvalAuditStore ? await this.#options.approvalAuditStore.readRecent(requestedLimit) : this.#approvalBroker.history(requestedLimit);
          send(response, 200, { object: "list", data });
        } catch {
          send(response, 503, { error: { message: "Approval audit history is temporarily unavailable" } });
        }
        return;
      }
      const approvalMatch = url.pathname.match(/^\/v1\/approvals\/([a-f0-9-]{36})$/i);
      if (approvalMatch && request.method === "POST") {
        const decision = z.object({ approved: z.boolean() }).strict().parse(await readBody(request, this.#options.maxBodyBytes));
        const id = approvalMatch[1]!;
        if (!this.#approvalBroker.decide(id, decision.approved)) { send(response, 404, { error: { message: "Approval is no longer pending" } }); return; }
        send(response, 200, { id, approved: decision.approved });
        return;
      }
      if (request.method === "GET" && url.pathname === "/v1/models") {
        send(response, 200, { object: "list", data: [{ id: this.#options.model, object: "model", created: 0, owned_by: "mindcore" }] });
        return;
      }
      if (request.method !== "POST" || url.pathname !== "/v1/chat/completions") { send(response, 404, { error: { message: "Not found" } }); return; }
      const input = chatRequestSchema.parse(await readBody(request, this.#options.maxBodyBytes));
      const model = input.model ?? this.#options.model;
      const sessionId = input.session_id ?? `gateway-${randomUUID()}`;
      await this.#withSessionLock(sessionId, async () => {
      const suppliedMessages: AgentMessage[] = input.messages.map((message) => ({ role: message.role, content: message.content, ...(message.name ? { name: message.name } : {}), ...(message.tool_call_id ? { toolCallId: message.tool_call_id } : {}) }));
      const persisted = this.#options.sessionStore ? await this.#options.sessionStore.readRecent(sessionId) : [];
      const isSingleTurn = suppliedMessages.length === 1 && suppliedMessages[0]?.role === "user";
      const messages = isSingleTurn && persisted.length ? [...persisted, ...suppliedMessages] : suppliedMessages;
      const latestUser = [...suppliedMessages].reverse().find((message) => message.role === "user");
      const persistTurn = async (reply: AgentMessage): Promise<void> => {
        if (!this.#options.sessionStore) return;
        if (latestUser) await this.#options.sessionStore.append(sessionId, latestUser);
        await this.#options.sessionStore.append(sessionId, reply);
      };
      const runtime = new AgentRuntime(this.#options.adapter, this.#options.tools ?? new ToolRegistry());

      if (input.stream) {
        const id = `chatcmpl-${randomUUID()}`;
        const created = Math.floor(Date.now() / 1000);
        const controller = new AbortController();
        response.once("close", () => { if (!response.writableEnded) controller.abort(new Error("Client disconnected")); });
        response.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no", "x-mindcore-session-id": sessionId });
        try {
          await writeSse(response, { id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }] });
          for await (const event of runtime.stream({ sessionId, model, messages, maxTurns: input.max_turns ?? this.#options.maxTurns, ...(this.#options.toolTimeoutMs ? { toolTimeoutMs: this.#options.toolTimeoutMs } : {}), authorizeTool: (tool, input, signal) => this.#approvalBroker.request(tool, input, sessionId, signal), signal: controller.signal })) {
            if (event.type === "delta") {
              await writeSse(response, { id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: { content: event.content }, finish_reason: null }] });
            } else {
              const reply = [...event.result.messages].reverse().find((message) => message.role === "assistant" && !message.toolCalls?.length);
              if (reply) await persistTurn(reply);
              await writeSse(response, { id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: {}, finish_reason: event.result.finishReason === "length" ? "length" : "stop" }] });
            }
          }
          response.end("data: [DONE]\n\n");
        } catch (error) {
          if (!response.destroyed) {
            await writeSse(response, { error: { message: error instanceof Error ? error.message : String(error) } });
            response.end("data: [DONE]\n\n");
          }
        }
        return;
      }

      const result = await runtime.run({ sessionId, model, messages, maxTurns: input.max_turns ?? this.#options.maxTurns, ...(this.#options.toolTimeoutMs ? { toolTimeoutMs: this.#options.toolTimeoutMs } : {}), authorizeTool: (tool, input, signal) => this.#approvalBroker.request(tool, input, sessionId, signal) });
      const reply = [...result.messages].reverse().find((message) => message.role === "assistant" && !message.toolCalls?.length);
      if (!reply) { send(response, 502, { error: { message: "Agent run produced no final assistant response" } }); return; }
      await persistTurn(reply);
      send(response, 200, { id: `chatcmpl-${randomUUID()}`, object: "chat.completion", created: Math.floor(Date.now() / 1000), model, session_id: sessionId, choices: [{ index: 0, message: { role: "assistant", content: reply.content }, finish_reason: result.finishReason === "length" ? "length" : "stop" }] }, { "x-mindcore-session-id": sessionId });
      });
    } catch (error) {
      if (response.headersSent) { if (!response.destroyed) response.end(); return; }
      const message = error instanceof Error ? error.message : String(error);
      const status = message === "Request body too large" ? 413 : error instanceof z.ZodError ? 400 : 400;
      send(response, status, { error: { message } });
    }
  }
}
