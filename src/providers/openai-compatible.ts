import { z } from "zod";
import type { AgentMessage, ModelAdapter, ModelRequest, ModelResponse, ToolCall } from "../core/types.js";

const responseSchema = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullable().optional(),
    message: z.object({
      content: z.union([z.string(), z.array(z.unknown()), z.null()]).optional(),
      tool_calls: z.array(z.object({ id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }) })).optional()
    })
  })).min(1)
});

export interface OpenAICompatibleOptions { baseUrl: string; apiKey?: string; timeoutMs?: number; fetch?: typeof fetch; }

export class OpenAICompatibleAdapter implements ModelAdapter {
  readonly provider = "openai-compatible";
  readonly #baseUrl: string;
  readonly #apiKey: string | undefined;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;
  constructor(options: OpenAICompatibleOptions) {
    const url = new URL(options.baseUrl);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") throw new Error("Model endpoint must use HTTPS unless it is localhost");
    this.#baseUrl = url.toString().replace(/\/$/, "");
    this.#apiKey = options.apiKey;
    this.#timeoutMs = options.timeoutMs ?? 120_000;
    this.#fetch = options.fetch ?? fetch;
  }
  async complete(request: ModelRequest): Promise<ModelResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error("Model request timed out")), this.#timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, controller.signal]) : controller.signal;
    try {
      const body: Record<string, unknown> = {
        model: request.model,
        messages: request.messages.map((message) => ({ role: message.role, content: message.content, ...(message.name ? { name: message.name } : {}), ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}), ...(message.toolCalls?.length ? { tool_calls: message.toolCalls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments) } })) } : {}) }))
      };
      if (request.tools.length) {
        body.tools = request.tools.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: z.toJSONSchema(tool.inputSchema) } }));
        body.tool_choice = "auto";
      }
      const response = await this.#fetch(`${this.#baseUrl}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", ...(this.#apiKey ? { authorization: `Bearer ${this.#apiKey}` } : {}) }, body: JSON.stringify(body), signal });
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
      return { message, finishReason: toolCalls.length ? "tool_calls" : choice.finish_reason === "length" ? "length" : "stop" };
    } finally { clearTimeout(timeout); }
  }
}
