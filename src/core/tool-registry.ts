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
      if (!(await context.authorizeTool(tool))) throw new Error(`Tool "${name}" was not approved`);
    }
    if (context.signal?.aborted) throw context.signal.reason ?? new Error("Tool execution aborted");
    return tool.execute(parsed.data, context);
  }
}