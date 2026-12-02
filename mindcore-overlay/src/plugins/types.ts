import type { ToolDefinition } from "../core/types.js";

export interface PluginLogger { info(message: string): void; warn(message: string): void; error(message: string): void; }
export interface PluginContext { dataDirectory: string; logger: PluginLogger; registerTool<TInput>(tool: ToolDefinition<TInput>): void; registerCleanup(cleanup: () => void | Promise<void>): void; }
export interface MindCorePlugin { id: string; name: string; version: string; description?: string; setup(context: PluginContext): void | Promise<void>; }
export interface LoadedPlugin { id: string; name: string; version: string; }
export type PluginTool = ToolDefinition<unknown>;
