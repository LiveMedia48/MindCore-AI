import { AgentRuntime } from "./agent-runtime.js";
import type { AgentMessage, AgentRunResult } from "./types.js";

export interface AgentDefinition { id: string; name: string; description: string; model: string; systemPrompt: string; runtime: AgentRuntime; }
export interface AgentTask { agentId: string; task: string; sessionId: string; maxTurns?: number; }
export type AgentTaskResult = { agentId: string; sessionId: string; ok: true; result: AgentRunResult } | { agentId: string; sessionId: string; ok: false; error: string };
export interface ParallelAgentOptions { maxConcurrency?: number; signal?: AbortSignal; }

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
    return agent.runtime.run({ sessionId: task.sessionId, model: agent.model, messages, ...(task.maxTurns !== undefined ? { maxTurns: task.maxTurns } : {}), ...(signal ? { signal } : {}) });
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
