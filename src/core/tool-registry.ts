import type { ToolDefinition, ToolContext } from "./types.js";

export class ToolRegistry {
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

  list(): ToolDefinition<unknown>[] {
    return [...this.#tools.values()];
  }

  async execute(name: string, input: unknown, context: ToolContext): Promise<string> {
    const tool = this.#tools.get(name);
    if (!tool) throw new Error(`Unknown tool: ${name}`);
    const parsed = tool.inputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(`Invalid input for tool "${name}": ${parsed.error.message}`);
    }
    if (context.signal?.aborted) {
      throw context.signal.reason ?? new Error("Tool execution aborted");
    }
    if (tool.requiresApproval) {
      if (!context.authorizeTool) throw new Error(`Tool "${name}" requires explicit approval`);
      if (!(await context.authorizeTool(tool))) throw new Error(`Tool "${name}" was not approved`);
    }
    if (context.signal?.aborted) throw context.signal.reason ?? new Error("Tool execution aborted");
    return tool.execute(parsed.data, context);
  }
}