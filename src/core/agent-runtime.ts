import type {
  AgentMessage,
  AgentRunOptions,
  AgentRunResult,
  ModelAdapter,
  ToolCall
} from "./types.js";
import { ToolRegistry } from "./tool-registry.js";

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new Error("Agent run aborted");
}

export class AgentRuntime {
  constructor(
    private readonly modelAdapter: ModelAdapter,
    private readonly tools: ToolRegistry
  ) {}

  async run(options: AgentRunOptions): Promise<AgentRunResult> {
    const maxTurns = options.maxTurns ?? 8;
    if (!Number.isInteger(maxTurns) || maxTurns < 1 || maxTurns > 64) {
      throw new Error("maxTurns must be an integer between 1 and 64");
    }

    const messages = options.messages.map((message) => ({ ...message }));
    let turns = 0;
    let finishReason: AgentRunResult["finishReason"] = "stop";
    await options.onEvent?.({ type: "run_started", sessionId: options.sessionId });

    try {
      while (turns < maxTurns) {
        abortIfNeeded(options.signal);
        turns += 1;
        const response = await this.modelAdapter.complete({
          model: options.model,
          messages,
          tools: this.tools.list(),
          ...(options.signal ? { signal: options.signal } : {})
        });
        abortIfNeeded(options.signal);

        const assistantMessage = response.message;
        messages.push(assistantMessage);
        await options.onEvent?.({ type: "assistant_message", message: assistantMessage });
        finishReason = response.finishReason;

        const calls: ToolCall[] = assistantMessage.toolCalls ?? [];
        if (response.finishReason !== "tool_calls" || calls.length === 0) break;

        for (const call of calls) {
          abortIfNeeded(options.signal);
          await options.onEvent?.({
            type: "tool_started",
            toolCallId: call.id,
            name: call.name
          });
          try {
            const result = await this.tools.execute(
              call.name,
              call.arguments,
              {
                sessionId: options.sessionId,
                ...(options.signal ? { signal: options.signal } : {}),
                ...(options.authorizeTool ? { authorizeTool: options.authorizeTool } : {})
              }
            );
            const toolMessage: AgentMessage = {
              role: "tool",
              name: call.name,
              toolCallId: call.id,
              content: result
            };
            messages.push(toolMessage);
            await options.onEvent?.({
              type: "tool_finished",
              toolCallId: call.id,
              name: call.name
            });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            messages.push({
              role: "tool",
              name: call.name,
              toolCallId: call.id,
              content: `Tool error: ${message}`
            });
            await options.onEvent?.({
              type: "tool_failed",
              toolCallId: call.id,
              name: call.name,
              error: message
            });
          }
        }
      }

      await options.onEvent?.({
        type: "run_finished",
        sessionId: options.sessionId,
        turns
      });
      return { messages, turns, finishReason };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await options.onEvent?.({
        type: "run_failed",
        sessionId: options.sessionId,
        error: message
      });
      throw error;
    }
  }
}