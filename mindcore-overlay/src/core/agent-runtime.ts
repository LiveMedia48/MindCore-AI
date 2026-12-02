import type { AgentMessage, AgentRunOptions, AgentRunResult, AgentStreamEvent, ModelAdapter, ToolCall } from "./types.js";
import { ToolRegistry } from "./tool-registry.js";

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new Error("Agent run aborted");
}
function maxTurnsFor(value: number | undefined, fallback: number): number {
  const maxTurns = value ?? fallback;
  if (!Number.isInteger(maxTurns) || maxTurns < 1 || maxTurns > 64) throw new Error("maxTurns must be an integer between 1 and 64");
  return maxTurns;
}

export class AgentRuntime {
  constructor(private readonly modelAdapter: ModelAdapter, private readonly tools: ToolRegistry) {}

  async run(options: AgentRunOptions): Promise<AgentRunResult> {
    const maxTurns = maxTurnsFor(options.maxTurns, 8);
    const messages = options.messages.map((message) => ({ ...message }));
    let turns = 0;
    let finishReason: AgentRunResult["finishReason"] = "stop";
    await options.onEvent?.({ type: "run_started", sessionId: options.sessionId });
    try {
      while (turns < maxTurns) {
        abortIfNeeded(options.signal);
        turns += 1;
        const response = await this.modelAdapter.complete({ model: options.model, messages, tools: this.tools.list(), ...(options.signal ? { signal: options.signal } : {}) });
        abortIfNeeded(options.signal);
        messages.push(response.message);
        await options.onEvent?.({ type: "assistant_message", message: response.message });
        finishReason = response.finishReason;
        const calls = response.message.toolCalls ?? [];
        if (finishReason !== "tool_calls" || !calls.length) break;
        await this.#executeToolCalls(calls, messages, options);
      }
      await options.onEvent?.({ type: "run_finished", sessionId: options.sessionId, turns });
      return { messages, turns, finishReason };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await options.onEvent?.({ type: "run_failed", sessionId: options.sessionId, error: message });
      throw error;
    }
  }

  async *stream(options: AgentRunOptions): AsyncGenerator<AgentStreamEvent> {
    const maxTurns = maxTurnsFor(options.maxTurns, 8);
    const messages = options.messages.map((message) => ({ ...message }));
    let turns = 0;
    let finishReason: AgentRunResult["finishReason"] = "stop";
    await options.onEvent?.({ type: "run_started", sessionId: options.sessionId });
    try {
      while (turns < maxTurns) {
        abortIfNeeded(options.signal);
        turns += 1;
        const request = { model: options.model, messages, tools: this.tools.list(), ...(options.signal ? { signal: options.signal } : {}) };
        let content = "";
        let calls: ToolCall[] = [];
        if (this.modelAdapter.stream) {
          for await (const event of this.modelAdapter.stream(request)) {
            abortIfNeeded(options.signal);
            if (event.type === "delta") {
              content += event.content;
              yield { type: "delta", content: event.content };
            } else {
              finishReason = event.finishReason;
              calls = event.toolCalls ?? [];
            }
          }
        } else {
          const response = await this.modelAdapter.complete(request);
          content = response.message.content;
          finishReason = response.finishReason;
          calls = response.message.toolCalls ?? [];
          if (content) yield { type: "delta", content };
        }
        abortIfNeeded(options.signal);
        const assistantMessage: AgentMessage = { role: "assistant", content, ...(calls.length ? { toolCalls: calls } : {}) };
        messages.push(assistantMessage);
        await options.onEvent?.({ type: "assistant_message", message: assistantMessage });
        if (finishReason !== "tool_calls" || !calls.length) break;
        await this.#executeToolCalls(calls, messages, options);
      }
      const result = { messages, turns, finishReason };
      await options.onEvent?.({ type: "run_finished", sessionId: options.sessionId, turns });
      yield { type: "done", result };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await options.onEvent?.({ type: "run_failed", sessionId: options.sessionId, error: message });
      throw error;
    }
  }

  async #executeToolCalls(calls: ToolCall[], messages: AgentMessage[], options: AgentRunOptions): Promise<void> {
    for (const call of calls) {
      abortIfNeeded(options.signal);
      await options.onEvent?.({ type: "tool_started", toolCallId: call.id, name: call.name });
      try {
        const result = await this.tools.execute(call.name, call.arguments, {
          sessionId: options.sessionId,
          ...(options.signal ? { signal: options.signal } : {}),
          ...(options.toolTimeoutMs ? { timeoutMs: options.toolTimeoutMs } : {}),
          ...(options.authorizeTool ? { authorizeTool: options.authorizeTool } : {})
        });
        messages.push({ role: "tool", name: call.name, toolCallId: call.id, content: result });
        await options.onEvent?.({ type: "tool_finished", toolCallId: call.id, name: call.name });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        messages.push({ role: "tool", name: call.name, toolCallId: call.id, content: `Tool error: ${message}` });
        await options.onEvent?.({ type: "tool_failed", toolCallId: call.id, name: call.name, error: message });
      }
    }
  }
}
