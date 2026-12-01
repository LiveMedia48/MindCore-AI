import type { ToolDefinition, ToolContext } from "./types.js";
import { ToolPolicy } from "./tool-policy.js";

export class ToolRegistry {
  constructor(private readonly policy = new ToolPolicy()) {}

  readonly #tools = new Map<string, ToolDefinition<unknown>>();

  register<TInput>(tool: ToolDefinition<TInput>): void {
    if (!/^[a-z][a-z0-9_.-]{1,63}$/i.test(tool.name)) {
      throw new Error(`Invalid tool name: ${tool.name}`);
    }
    if (this.#tools.has(tool.name)) {
      throw new Error(`Tool already registered: ${tool.name}`);
    }
    this.#tools.set(tool.name, tool as ToolDefinition<unknown>);
  }

  unregister(name: string): boolean { return this.#tools.delete(name); }

  list(): ToolDefinition<unknown>[] {
    return [...this.#tools.values()];
  }

  async execute(name: string, input: unknown, context: ToolContext): Promise<string> {
    const tool = this.#tools.get(name);
    if (!tool) throw new Error(`Unknown tool: ${name}`);
    const decision = this.policy.evaluate(tool);
    if (!decision.allowed) throw new Error(`Tool "${name}" denied: ${decision.reason ?? "policy denied"}`);
    const parsed = tool.inputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`Invalid input for tool "${name}": ${parsed.error.message}`);
    }
    if (context.signal?.aborted) {
      throw context.signal.reason ?? new Error("Tool execution aborted");
    }
    if (decision.requiresApproval) {
      if (!context.authorizeTool) throw new Error(`Tool "${name}" requires explicit approval`);
      if (!(await context.authorizeTool(tool, parsed.data, context.signal))) throw new Error(`Tool "${name}" was not approved`);
    }
    if (context.signal?.aborted) throw context.signal.reason ?? new Error("Tool execution aborted");
    const timeoutMs = context.timeoutMs ?? 30_000;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 600_000) throw new Error("Tool timeout must be an integer between 1 and 600000ms");
    const timeoutController = new AbortController();
    const timeout = setTimeout(() => timeoutController.abort(new Error(`Tool "${name}" timed out after ${timeoutMs}ms`)), timeoutMs);
    const signal = context.signal ? AbortSignal.any([context.signal, timeoutController.signal]) : timeoutController.signal;
    let onAbort: (() => void) | undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(signal.reason ?? new Error("Tool execution aborted"));
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    });
    try {
      return await Promise.race([tool.execute(parsed.data, { ...context, signal }), aborted]);
    } finally {
      clearTimeout(timeout);
      if (onAbort) signal.removeEventListener("abort", onAbort);
    }
  }
}