import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import type { ChannelAdapter, ChannelInboundMessage, ChannelMessageHandler } from "./types.js";

const webhookMessageSchema = z.object({
  messageId: z.string().min(1).max(128),
  userId: z.string().min(1).max(128),
  chatId: z.string().min(1).max(128),
  text: z.string().min(1).max(10_000),
  timestamp: z.number().int().positive()
}).strict();

interface PendingReply { response: ServerResponse; timer: ReturnType<typeof setTimeout>; controller: AbortController; }

export interface WebhookChannelOptions {
  secret: string;
  allowedUserIds: string[];
  host?: string;
  port?: number;
  path?: string;
  allowRemote?: boolean;
  maxBodyBytes?: number;
  requestTimeoutMs?: number;
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  if (response.writableEnded || response.destroyed) return;
  const body = JSON.stringify(value);
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(body), "cache-control": "no-store", "x-content-type-options": "nosniff" });
  response.end(body);
}

async function readRawBody(request: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) throw new Error("Request body too large");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export class WebhookChannel implements ChannelAdapter {
  readonly id = "webhook";
  get address(): AddressInfo | null { return this.#server.listening ? this.#server.address() as AddressInfo : null; }
  readonly #host: string;
  readonly #port: number;
  readonly #path: string;
  readonly #secret: string;
  readonly #allowedUserIds: Set<string>;
  readonly #maxBodyBytes: number;
  readonly #requestTimeoutMs: number;
  readonly #server: Server;
  readonly #pending = new Map<string, PendingReply>();
  readonly #seen = new Map<string, number>();
  #running = false;

  constructor(options: WebhookChannelOptions) {
    if (options.secret.length < 32 || options.secret.length > 512) throw new Error("Webhook secret must contain 32 to 512 characters");
    this.#secret = options.secret;
    this.#allowedUserIds = new Set(options.allowedUserIds);
    if (!this.#allowedUserIds.size || [...this.#allowedUserIds].some((id) => !id.trim() || id.length > 128)) throw new Error("Webhook allowedUserIds must be a non-empty allowlist");
    this.#host = options.host ?? "127.0.0.1";
    this.#port = options.port ?? 8787;
    this.#path = options.path ?? "/mindcore/webhook";
    if (!this.#path.startsWith("/") || this.#path.includes("?") || this.#path.includes("#")) throw new Error("Webhook path must be an absolute path without query or fragment");
    const loopback = this.#host === "127.0.0.1" || this.#host === "localhost" || this.#host === "::1";
    if (!loopback && !options.allowRemote) throw new Error("Remote webhook binding requires allowRemote=true");
    this.#maxBodyBytes = options.maxBodyBytes ?? 65_536;
    this.#requestTimeoutMs = options.requestTimeoutMs ?? 120_000;
    if (!Number.isInteger(this.#maxBodyBytes) || this.#maxBodyBytes < 1024 || this.#maxBodyBytes > 1_048_576) throw new Error("maxBodyBytes must be between 1024 and 1048576");
    if (!Number.isInteger(this.#requestTimeoutMs) || this.#requestTimeoutMs < 1000 || this.#requestTimeoutMs > 120_000) throw new Error("requestTimeoutMs must be between 1000 and 120000");
    this.#server = createServer((request, response) => { void this.#handle(request, response); });
    this.#server.headersTimeout = 15_000;
    this.#server.requestTimeout = 30_000;
    this.#server.keepAliveTimeout = 5_000;
  }

  async start(handler: ChannelMessageHandler): Promise<void> {
    if (this.#running) throw new Error("Webhook channel is already running");
    this.#running = true;
    this.#handler = handler;
    try {
      await new Promise<void>((resolveStart, reject) => {
        this.#server.once("error", reject);
        this.#server.listen(this.#port, this.#host, () => { this.#server.off("error", reject); resolveStart(); });
      });
    } catch (error) {
      this.#running = false;
      this.#handler = undefined;
      throw error;
    }
  }

  #handler: ChannelMessageHandler | undefined;

  async stop(): Promise<void> {
    this.#running = false;
    for (const [id, pending] of this.#pending) {
      clearTimeout(pending.timer);
      pending.controller.abort(new Error("Webhook channel stopped"));
      sendJson(pending.response, 503, { error: { message: "Webhook channel stopped" } });
      this.#pending.delete(id);
    }
    if (this.#server.listening) await new Promise<void>((resolveClose, reject) => this.#server.close((error) => error ? reject(error) : resolveClose()));
    this.#handler = undefined;
  }

  async send(conversationId: string, text: string): Promise<void> {
    const pending = this.#pending.get(conversationId);
    if (!pending) throw new Error("Webhook reply request is no longer pending");
    clearTimeout(pending.timer);
    this.#pending.delete(conversationId);
    sendJson(pending.response, 200, { reply: text });
  }

  async #handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.method === "GET" && request.url === "/health") { sendJson(response, 200, { status: "ok", channel: this.id }); return; }
    if (request.method !== "POST" || request.url !== this.#path) { sendJson(response, 404, { error: { message: "Not found" } }); return; }
    if (!(request.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) { sendJson(response, 415, { error: { message: "Content-Type must be application/json" } }); return; }
    if (!this.#running || !this.#handler) { sendJson(response, 503, { error: { message: "Webhook channel is not running" } }); return; }
    try {
      const timestampHeader = request.headers["x-mindcore-timestamp"];
      const signatureHeader = request.headers["x-mindcore-signature"];
      if (typeof timestampHeader !== "string" || typeof signatureHeader !== "string" || !/^\d{10}$/.test(timestampHeader)) {
        sendJson(response, 401, { error: { message: "Missing or invalid webhook signature headers" } }); return;
      }
      const timestamp = Number(timestampHeader);
      if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) { sendJson(response, 401, { error: { message: "Webhook timestamp is outside the allowed window" } }); return; }
      const raw = await readRawBody(request, this.#maxBodyBytes);
      const expected = Buffer.from("sha256=" + createHmac("sha256", this.#secret).update(timestampHeader + "." ).update(raw).digest("hex"));
      const supplied = Buffer.from(signatureHeader);
      if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) { sendJson(response, 401, { error: { message: "Invalid webhook signature" } }); return; }
      let parsedBody: unknown;
      try { parsedBody = JSON.parse(raw.toString("utf8")); } catch { sendJson(response, 400, { error: { message: "Webhook body must be valid JSON" } }); return; }
      const parsed = webhookMessageSchema.safeParse(parsedBody);
      if (!parsed.success) { sendJson(response, 400, { error: { message: "Invalid webhook message", details: parsed.error.issues } }); return; }
      const message = parsed.data;
      if (Math.abs(timestamp - message.timestamp) > 300) { sendJson(response, 401, { error: { message: "Body timestamp does not match signed timestamp" } }); return; }
      if (!this.#allowedUserIds.has(message.userId)) { sendJson(response, 403, { error: { message: "Webhook sender is not allowed" } }); return; }
      const now = Date.now();
      for (const [id, expiry] of this.#seen) if (expiry <= now) this.#seen.delete(id);
      if (this.#seen.has(message.messageId)) { sendJson(response, 409, { error: { message: "Duplicate webhook message" } }); return; }
      if (this.#seen.size >= 10_000) { sendJson(response, 503, { error: { message: "Webhook replay cache is at capacity" } }); return; }
      this.#seen.set(message.messageId, now + 300_000);
      const controller = new AbortController();
      const timer = setTimeout(() => {
        this.#pending.delete(message.messageId);
        controller.abort(new Error("Webhook response timed out"));
        sendJson(response, 504, { error: { message: "Agent response timed out" } });
      }, this.#requestTimeoutMs);
      this.#pending.set(message.messageId, { response, timer, controller });
      response.once("close", () => {
        const pending = this.#pending.get(message.messageId);
        if (pending && !response.writableEnded) {
          clearTimeout(pending.timer);
          this.#pending.delete(message.messageId);
          controller.abort(new Error("Webhook client disconnected"));
        }
      });
      const sessionSuffix = message.chatId.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 120);
      const inbound: ChannelInboundMessage = {
        channelId: this.id,
        channelMessageId: message.messageId,
        conversationId: message.messageId,
        senderId: message.userId,
        text: message.text,
        timestamp: message.timestamp,
        signal: controller.signal,
        metadata: { chatId: message.chatId, sessionId: "webhook-" + (sessionSuffix || "default") }
      };
      await this.#handler(inbound);
      if (this.#pending.has(message.messageId)) {
        const pending = this.#pending.get(message.messageId)!;
        clearTimeout(pending.timer);
        this.#pending.delete(message.messageId);
        response.writeHead(204, { "cache-control": "no-store" });
        response.end();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = message === "Request body too large" ? 413 : 500;
      sendJson(response, status, { error: { message } });
    }
  }
}
