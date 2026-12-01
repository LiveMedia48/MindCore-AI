import type { ZodType } from "zod";
export type Role = "system" | "user" | "assistant" | "tool";
export interface ToolCall { id: string; name: string; arguments: unknown; }
export interface AgentMessage { role: Role; content: string; name?: string; toolCallId?: string; toolCalls?: ToolCall[]; }
export interface ModelRequest { model: string; messages: AgentMessage[]; tools: ToolDefinition[]; signal?: AbortSignal; }
export interface ModelResponse { message: AgentMessage; finishReason: "stop" | "tool_calls" | "length" | "error"; }
export type ModelStreamEvent = { type: "delta"; content: string } | { type: "done"; finishReason: ModelResponse["finishReason"]; toolCalls?: ToolCall[] };
export interface ModelAdapter { readonly provider: string; complete(request: ModelRequest): Promise<ModelResponse>; stream?(request: ModelRequest): AsyncIterable<ModelStreamEvent>; }
export interface ToolContext { signal?: AbortSignal; sessionId: string; timeoutMs?: number; authorizeTool?: (tool: ToolDefinition<unknown>, input: unknown, signal?: AbortSignal) => Promise<boolean>; }
export interface ToolDefinition<TInput = unknown> { name: string; description: string; requiresApproval?: boolean; inputSchema: ZodType<TInput>; jsonSchema?: Record<string, unknown>; execute(input: TInput, context: ToolContext): Promise<string>; }
export type AgentEvent =
  | { type: "run_started"; sessionId: string }
  | { type: "assistant_message"; message: AgentMessage }
  | { type: "tool_started"; toolCallId: string; name: string }
  | { type: "tool_finished"; toolCallId: string; name: string }
  | { type: "tool_failed"; toolCallId: string; name: string; error: string }
  | { type: "run_finished"; sessionId: string; turns: number }
  | { type: "run_failed"; sessionId: string; error: string };
export interface AgentRunOptions { sessionId: string; model: string; messages: AgentMessage[]; maxTurns?: number; toolTimeoutMs?: number; signal?: AbortSignal; authorizeTool?: (tool: ToolDefinition<unknown>, input?: unknown, signal?: AbortSignal) => Promise<boolean>; onEvent?: (event: AgentEvent) => void | Promise<void>; }
export interface AgentRunResult { messages: AgentMessage[]; turns: number; finishReason: ModelResponse["finishReason"]; }
export type AgentStreamEvent = { type: "delta"; content: string } | { type: "done"; result: AgentRunResult };
