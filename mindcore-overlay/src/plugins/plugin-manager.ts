import type { ToolRegistry } from "../core/tool-registry.js";
import type { ToolDefinition } from "../core/types.js";
import type { PluginContext, PluginLogger, MindCorePlugin, LoadedPlugin } from "./types.js";

const defaultLogger: PluginLogger = { info: (message) => console.info(message), warn: (message) => console.warn(message), error: (message) => console.error(message) };

export class PluginManager {
  readonly #loaded = new Map<string, { plugin: MindCorePlugin; cleanups: Array<() => void | Promise<void>> }>();
  constructor(private readonly tools: ToolRegistry, private readonly dataDirectory: string, private readonly logger: PluginLogger = defaultLogger) {}
  list(): LoadedPlugin[] { return [...this.#loaded.values()].map(({ plugin }) => ({ id: plugin.id, name: plugin.name, version: plugin.version })); }
  async load(plugin: MindCorePlugin): Promise<void> {
    if (!/^[a-z][a-z0-9-]{1,63}$/.test(plugin.id)) throw new Error(`Invalid plugin id: ${plugin.id}`);
    if (this.#loaded.has(plugin.id)) throw new Error(`Plugin already loaded: ${plugin.id}`);
    const cleanups: Array<() => void | Promise<void>> = [];
    const context: PluginContext = {
      dataDirectory: this.dataDirectory, logger: this.logger,
      registerTool: <TInput>(tool: ToolDefinition<TInput>) => { this.tools.register(tool); cleanups.push(() => { this.tools.unregister(tool.name); }); },
      registerCleanup: (cleanup) => cleanups.push(cleanup)
    };
    try {
      await plugin.setup(context);
      this.#loaded.set(plugin.id, { plugin, cleanups });
      this.logger.info(`Plugin loaded: ${plugin.id}@${plugin.version}`);
    } catch (error) {
      const cleanupErrors: unknown[] = [];
      for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch (cleanupError) { cleanupErrors.push(cleanupError); } }
      if (cleanupErrors.length) throw new AggregateError([error, ...cleanupErrors], `Plugin setup and rollback failed: ${plugin.id}`);
      throw error;
    }
  }
  async unload(id: string): Promise<boolean> {
    const loaded = this.#loaded.get(id);
    if (!loaded) return false;
    this.#loaded.delete(id);
    const errors: unknown[] = [];
    for (const cleanup of [...loaded.cleanups].reverse()) { try { await cleanup(); } catch (error) { errors.push(error); } }
    if (errors.length) throw new AggregateError(errors, `Plugin cleanup failed: ${id}`);
    this.logger.info(`Plugin unloaded: ${id}`);
    return true;
  }
}
