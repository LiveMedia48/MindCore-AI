import { z } from "zod";
import type { AgentMessage, ModelAdapter, ModelRequest, ModelResponse, ModelStreamEvent, ToolCall } from "../core/types.js";

const responseSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullable().optional(),
    message: z.object({
      content: z.union([z.string(), z.array(z.unknown()), z.null()]).optional(),
      tool_calls: z.array(z.object({ id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }) })).optional()
    })
  })).min(1)
});

export interface OpenAICompatibleOptions { baseUrl: string; apiKey?: string; timeoutMs?: number; maxRetries?: number; retryBaseDelayMs?: number; fetch?: typeof fetch; }

const retryableStatus = new Set([408, 429, 500, 502, 503, 504]);

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason ?? new Error("Model request aborted"));
  return new Promise<void>((resolveDelay, rejectDelay) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolveDelay();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      rejectDelay(signal.reason ?? new Error("Model request aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function requestMessages(request: ModelRequest): unknown[] {
  return request.messages.map((message) => ({
    role: message.role,
    content: message.content,
    ...(message.name ? { name: message.name } : {}),
    ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}),
    ...(message.toolCalls?.length ? { tool_calls: message.toolCalls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments) } })) } : {})
  }));
}

function finishReason(value: unknown): ModelResponse["finishReason"] {
  if (value === "length") return "length";
  if (value === "tool_calls") return "tool_calls";
  return "stop";
}

export class OpenAICompatibleAdapter implements ModelAdapter {
  readonly provider = "openai-compatible";
  readonly #baseUrl: string;
  readonly #apiKey: string | undefined;
  readonly #timeoutMs: number;
  readonly #maxRetries: number;
  readonly #retryBaseDelayMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: OpenAICompatibleOptions) {
    const url = new URL(options.baseUrl);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") throw new Error("Model endpoint must use HTTPS unless it is localhost");
    this.#baseUrl = url.toString().replace(/\/$/, "");
    this.#apiKey = options.apiKey;
    this.#timeoutMs = options.timeoutMs ?? 120_000;
    this.#maxRetries = options.maxRetries ?? 2;
    this.#retryBaseDelayMs = options.retryBaseDelayMs ?? 250;
    if (!Number.isInteger(this.#maxRetries) || this.#maxRetries < 0 || this.#maxRetries > 5) throw new Error("maxRetries must be between 0 and 5");
    if (!Number.isInteger(this.#retryBaseDelayMs) || this.#retryBaseDelayMs < 1 || this.#retryBaseDelayMs > 5_000) throw new Error("retryBaseDelayMs must be between 1 and 5000");
    this.#fetch = options.fetch ?? fetch;
  }

  async #fetchWithRetry(url: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
    for (let attempt = 0; attempt <= this.#maxRetries; attempt += 1) {
      try {
        const response = await this.#fetch(url, { ...init, signal });
        if (!retryableStatus.has(response.status) || attempt === this.#maxRetries) return response;
        await response.body?.cancel().catch(() => undefined);
      } catch (error) {
        if (signal.aborted || attempt === this.#maxRetries) throw signal.reason ?? error;
      }
      await waitForRetry(Math.min(this.#retryBaseDelayMs * 2 ** attempt, 5_000), signal);
    }
    throw new Error("Model provider retry loop exhausted");
  }

  async complete(request: ModelRequest): Promise<ModelResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error("Model request timed out")), this.#timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal;
    try {
      const body: Record<string, unknown> = { model: request.model, messages: requestMessages(request) };
      if (request.tools.length) {
        body.tools = request.tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.jsonSchema ?? z.toJSONSchema(tool.inputSchema) } }));
        body.tool_choice = "auto";
      }
      const response = await this.#fetchWithRetry(`${this.#baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(this.#apiKey ? { authorization: `Bearer ${this.#apiKey}` } : {}) },
        body: JSON.stringify(body)
      }, signal);
      const raw: unknown = await response.json();
      if (!response.ok) throw new Error(`Model provider request failed: HTTP ${response.status} ${JSON.stringify(raw)}`);
      const parsed = responseSchema.parse(raw);
      const choice = parsed.choices[0]!;
      const toolCalls: ToolCall[] = (choice.message.tool_calls ?? []).map((call) => {
        let args: unknown;
        try { args = JSON.parse(call.function.arguments); } catch { throw new Error(`Invalid JSON in provider tool call ${call.id}`); }
        return { id: call.id, name: call.function.name, arguments: args };
      });
      const content = typeof choice.message.content === "string" ? choice.message.content : choice.message.content == null ? "" : JSON.stringify(choice.message.content);
      const message: AgentMessage = { role: "assistant", content, ...(toolCalls.length ? { toolCalls } : {}) };
      return { message, finishReason: toolCalls.length ? "tool_calls" : finishReason(choice.finish_reason) };
    } finally {
      clearTimeout(timeout);
    }
  }

  async *stream(request: ModelRequest): AsyncGenerator<ModelStreamEvent> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error("Model stream timed out")), this.#timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const body: Record<string, unknown> = { model: request.model, messages: requestMessages(request), stream: true };
      if (request.tools.length) {
        body.tools = request.tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: z.toJSONSchema(tool.inputSchema) } }));
        body.tool_choice = "auto";
      }
      const response = await this.#fetchWithRetry(`${this.#baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream", ...(this.#apiKey ? { authorization: `Bearer ${this.#apiKey}` } : {}) },
        body: JSON.stringify(body)
      }, signal);
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Model provider stream failed: HTTP ${response.status} ${detail.slice(0, 2000)}`);
      }
      if (!response.body) throw new Error("Model provider returned an empty streaming response");
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let content = "";
      let finalReason: ModelResponse["finishReason"] = "stop";
      const toolFragments = new Map<number, { id: string; name: string; arguments: string }>();

      const processEvent = (block: string): ModelStreamEvent[] => {
        const data = block.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
        if (!data || data === "[DONE]") return [];
        let payload: unknown;
        try { payload = JSON.parse(data); } catch { throw new Error("Invalid JSON in model streaming event"); }
        if (!payload || typeof payload !== "object") return [];
        const choices = (payload as { choices?: unknown }).choices;
        if (!Array.isArray(choices) || !choices.length || !choices[0] || typeof choices[0] !== "object") return [];
        const choice = choices[0] as { delta?: { content?: unknown; tool_calls?: unknown[] }; finish_reason?: unknown };
        const output: ModelStreamEvent[] = [];
        const delta = choice.delta;
        if (typeof delta?.content === "string" && delta.content.length) {
          content += delta.content;
          output.push({ type: "delta", content: delta.content });
        }
        for (const rawCall of delta?.tool_calls ?? []) {
          if (!rawCall || typeof rawCall !== "object") continue;
          const call = rawCall as { index?: number; id?: string; function?: { name?: string; arguments?: string } };
          const index = Number.isInteger(call.index) ? call.index! : 0;
          const current = toolFragments.get(index) ?? { id: "", name: "", arguments: "" };
          if (call.id) current.id = call.id;
          if (call.function?.name) current.name += call.function.name;
          if (call.function?.arguments) current.arguments += call.function.arguments;
          toolFragments.set(index, current);
        }
        if (typeof choice.finish_reason === "string") finalReason = finishReason(choice.finish_reason);
        return output;
      };

      while (true) {
        if (signal.aborted) throw signal.reason ?? new Error("Model stream aborted");
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        let boundary = buffer.search(/\r?\n\r?\n/);
        while (boundary >= 0) {
          const match = buffer.slice(0, boundary);
          const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)?.[0] ?? "\n\n";
          buffer = buffer.slice(boundary + separator.length);
          for (const event of processEvent(match)) yield event;
          boundary = buffer.search(/\r?\n\r?\n/);
        }
        if (done) break;
      }
      if (buffer.trim()) for (const event of processEvent(buffer)) yield event;
      const toolCalls: ToolCall[] = [...toolFragments.entries()].sort(([a], [b]) => a - b).map(([index, call]) => {
        if (!call.id || !call.name) throw new Error(`Incomplete streamed tool call at index ${index}`);
        let args: unknown;
        try { args = JSON.parse(call.arguments || "{}"); } catch { throw new Error(`Invalid JSON in streamed tool call ${call.id}`); }
        return { id: call.id, name: call.name, arguments: args };
      });
      yield { type: "done", finishReason: toolCalls.length ? "tool_calls" : finalReason, ...(toolCalls.length ? { toolCalls } : {}) };
    } finally {
      if (reader) {
        try { await reader.cancel(); } catch { /* stream already closed */ }
        reader.releaseLock();
      }
      clearTimeout(timeout);
    }
  }
}
