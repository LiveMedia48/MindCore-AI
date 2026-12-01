import { z } from "zod";
import { AgentRuntime } from "./agent-runtime.js";
import type { AgentMessage, AgentRunResult, ToolContext, ToolDefinition } from "./types.js";

export interface AgentDefinition { id: string; name: string; description: string; model: string; systemPrompt: string; runtime: AgentRuntime; }
export interface AgentTask { agentId: string; task: string; sessionId: string; maxTurns?: number; authorizeTool?: (tool: ToolDefinition<unknown>, input?: unknown, signal?: AbortSignal) => Promise<boolean>; }
export type AgentTaskResult = { agentId: string; sessionId: string; ok: true; result: AgentRunResult } | { agentId: string; sessionId: string; ok: false; error: string };
export interface ParallelAgentOptions { maxConcurrency?: number; signal?: AbortSignal; }
export interface AgentHandoffOptions { allowedAgentIds: string[]; maxHandoffs?: number; maxDepth?: number; requiresApproval?: boolean; }
const handoffInputSchema = z.object({ agentId: z.string().min(2).max(64), task: z.string().trim().min(1).max(20_000) });

export class AgentCoordinator {
  readonly #agents = new Map<string, AgentDefinition>();
  register(agent: AgentDefinition): void {
    if (!/^[a-z][a-z0-9-]{1,63}$/.test(agent.id)) throw new Error(`Invalid agent id: ${agent.id}`);
    if (this.#agents.has(agent.id)) throw new Error(`Agent already registered: ${agent.id}`);
    this.#agents.set(agent.id, agent);
  }
  list(): Array<Pick<AgentDefinition, "id" | "name" | "description" | "model">> {
    return [...this.#agents.values()].map(({ id, name, description, model }) => ({ id, name, description, model }));
  }
  async runTask(task: AgentTask, signal?: AbortSignal): Promise<AgentRunResult> {
    const agent = this.#agents.get(task.agentId);
    if (!agent) throw new Error(`Unknown agent: ${task.agentId}`);
    if (!task.task.trim()) throw new Error("Agent task cannot be empty");
    const messages: AgentMessage[] = [{ role: "system", content: agent.systemPrompt }, { role: "user", content: task.task }];
    return agent.runtime.run({ sessionId: task.sessionId, model: agent.model, messages, ...(task.maxTurns !== undefined ? { maxTurns: task.maxTurns } : {}), ...(signal ? { signal } : {}), ...(task.authorizeTool ? { authorizeTool: task.authorizeTool } : {}) });
  }
  createHandoffTool(options: AgentHandoffOptions): ToolDefinition<{ agentId: string; task: string }> {
    const allowed = new Set(options.allowedAgentIds);
    if (!allowed.size) throw new Error("At least one allowed agent ID is required for handoffs");
    for (const id of allowed) if (!this.#agents.has(id)) throw new Error(`Unknown allowed handoff agent: ${id}`);
    const maxHandoffs = options.maxHandoffs ?? 3;
    if (!Number.isInteger(maxHandoffs) || maxHandoffs < 1 || maxHandoffs > 16) throw new Error("maxHandoffs must be between 1 and 16");
    const maxDepth = options.maxDepth ?? 2;
    if (!Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 8) throw new Error("maxDepth must be between 1 and 8");
    const handoffCounts = new Map<string, number>();
    return {
      name: "agents.handoff",
      description: "Delegate a bounded task to one approved specialist agent and return its result to the supervising agent.",
      requiresApproval: options.requiresApproval ?? true,
      inputSchema: handoffInputSchema,
      execute: async ({ agentId, task }, context: ToolContext) => {
        if (!allowed.has(agentId)) throw new Error(`Agent is not allowed for handoff: ${agentId}`);
        const depth = (context.sessionId.match(/:handoff:/g) ?? []).length;
        if (depth >= maxDepth) throw new Error("Maximum nested agent handoff depth reached");
        const handoffCount = handoffCounts.get(context.sessionId) ?? 0;
        if (handoffCount >= maxHandoffs) throw new Error("Handoff limit reached for this supervisor run");
        if (handoffCounts.size >= 10_000 && !handoffCounts.has(context.sessionId)) {
          const oldestSession = handoffCounts.keys().next().value;
          if (oldestSession) handoffCounts.delete(oldestSession);
        }
        handoffCounts.set(context.sessionId, handoffCount + 1);
        const sessionId = `${context.sessionId}:handoff:${handoffCount + 1}`;
        const result = await this.runTask({ agentId, task, sessionId, ...(context.authorizeTool ? { authorizeTool: context.authorizeTool } : {}) }, context.signal);
        const reply = [...result.messages].reverse().find((message) => message.role === "assistant" && !message.toolCalls?.length);
        if (!reply) throw new Error(`Agent ${agentId} returned no final assistant response`);
        return `Specialist ${agentId} result:\n${reply.content}`;
      }
    };
  }
  async runParallel(tasks: AgentTask[], options: ParallelAgentOptions = {}): Promise<AgentTaskResult[]> {
    const maxConcurrency = options.maxConcurrency ?? 4;
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 16) throw new Error("maxConcurrency must be between 1 and 16");
    const results = new Array<AgentTaskResult>(tasks.length);
    let nextIndex = 0;
    const worker = async (): Promise<void> => {
      while (true) {
        const index = nextIndex++;
        if (index >= tasks.length) return;
        const task = tasks[index]!;
        try {
          if (options.signal?.aborted) throw options.signal.reason ?? new Error("Agent coordination aborted");
          const result = await this.runTask(task, options.signal);
          results[index] = { agentId: task.agentId, sessionId: task.sessionId, ok: true, result };
        } catch (error) {
          results[index] = { agentId: task.agentId, sessionId: task.sessionId, ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(maxConcurrency, tasks.length) }, () => worker()));
    return results;
  }
}
