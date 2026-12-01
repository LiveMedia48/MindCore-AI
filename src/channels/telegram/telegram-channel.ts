import type { ChannelAdapter, ChannelInboundMessage, ChannelMessageHandler } from "../types.js";

interface TelegramUser { id: number; }
interface TelegramChat { id: number; }
interface TelegramMessage { message_id: number; date: number; text?: string; chat: TelegramChat; from?: TelegramUser; }
interface TelegramUpdate { update_id: number; message?: TelegramMessage; }
interface TelegramApiResponse<T> { ok: boolean; result?: T; description?: string; }

export interface TelegramChannelOptions {
  token: string;
  apiBaseUrl?: string;
  pollTimeoutSeconds?: number;
  requestTimeoutMs?: number;
  allowedUserIds?: string[];
  fetch?: typeof fetch;
}

export class TelegramChannel implements ChannelAdapter {
  readonly id = "telegram";
  readonly #baseUrl: string;
  readonly #pollTimeoutSeconds: number;
  readonly #requestTimeoutMs: number;
  readonly #fetch: typeof fetch;
  readonly #token: string;
  readonly #allowedUserIds: Set<string>;
  #controller: AbortController | undefined;
  #loop: Promise<void> | undefined;
  #running = false;
  #offset = 0;

  constructor(options: TelegramChannelOptions) {
    if (!options.token.trim() || options.token.length > 512) throw new Error("A valid Telegram bot token is required");
    this.#token = options.token;
    this.#allowedUserIds = new Set(options.allowedUserIds ?? []);
    if ([...this.#allowedUserIds].some((id) => !/^\\d+$/.test(id))) throw new Error("allowedUserIds must contain numeric Telegram user IDs");
    this.#baseUrl = (options.apiBaseUrl ?? "https://api.telegram.org").replace(/\/$/, "");
    const parsed = new URL(this.#baseUrl);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
      throw new Error("Telegram API endpoint must use HTTPS unless it is localhost");
    }
    this.#pollTimeoutSeconds = options.pollTimeoutSeconds ?? 25;
    this.#requestTimeoutMs = options.requestTimeoutMs ?? 35_000;
    if (!Number.isInteger(this.#pollTimeoutSeconds) || this.#pollTimeoutSeconds < 1 || this.#pollTimeoutSeconds > 50) throw new Error("pollTimeoutSeconds must be between 1 and 50");
    if (!Number.isInteger(this.#requestTimeoutMs) || this.#requestTimeoutMs < 1000 || this.#requestTimeoutMs > 120_000) throw new Error("requestTimeoutMs must be between 1000 and 120000");
    this.#fetch = options.fetch ?? fetch;
  }

  async start(handler: ChannelMessageHandler): Promise<void> {
    if (this.#running) throw new Error("Telegram channel is already running");
    this.#running = true;
    this.#controller = new AbortController();
    this.#loop = this.#poll(handler, this.#controller.signal);
  }

  async stop(): Promise<void> {
    this.#running = false;
    this.#controller?.abort(new Error("Telegram channel stopped"));
    await this.#loop;
    this.#loop = undefined;
    this.#controller = undefined;
  }

  async send(conversationId: string, text: string): Promise<void> {
    if (!/^[-]?\d+$/.test(conversationId)) throw new Error("Invalid Telegram conversation id");
    if (!text.trim()) throw new Error("Cannot send an empty Telegram message");
    await this.#api("sendMessage", { chat_id: conversationId, text });
  }

  async #api<T>(method: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(this.#requestTimeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await this.#fetch(`${this.#baseUrl}/bot${this.#token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: requestSignal
    });
    const payload = await response.json() as TelegramApiResponse<T>;
    if (!response.ok || !payload.ok) throw new Error(`Telegram API ${method} failed: ${payload.description ?? `HTTP ${response.status}`}`);
    return payload.result as T;
  }

  async #poll(handler: ChannelMessageHandler, signal: AbortSignal): Promise<void> {
    let retryDelayMs = 1000;
    while (this.#running && !signal.aborted) {
      try {
        const updates = await this.#api<TelegramUpdate[]>("getUpdates", {
          offset: this.#offset,
          timeout: this.#pollTimeoutSeconds,
          allowed_updates: ["message"]
        }, signal);
        for (const update of updates) {
          if (signal.aborted) break;
          const message = update.message;
          if (message?.text && message.from && this.#allowedUserIds.has(String(message.from.id))) {
            const inbound: ChannelInboundMessage = {
              channelId: this.id,
              channelMessageId: String(message.message_id),
              conversationId: String(message.chat.id),
              senderId: String(message.from.id),
              text: message.text,
              timestamp: message.date,
              signal,
              metadata: { updateId: update.update_id }
            };
            await handler(inbound);
          }
          this.#offset = Math.max(this.#offset, update.update_id + 1);
        }
        retryDelayMs = 1000;
      } catch (error) {
        if (signal.aborted) break;
        await new Promise<void>((resolveDelay) => {
          const onAbort = () => {
            clearTimeout(timer);
            signal.removeEventListener("abort", onAbort);
            resolveDelay();
          };
          const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort);
            resolveDelay();
          }, retryDelayMs);
          signal.addEventListener("abort", onAbort, { once: true });
        });
        retryDelayMs = Math.min(retryDelayMs * 2, 30_000);
      }
    }
  }
}
