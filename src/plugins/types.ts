import type { ToolRegistry } from "../core/tool-registry.js";
import type { ToolDefinition } from "../core/types.js";

export interface PluginLogger { info(message: string): void; warn(message: string): void; error(message: string): void; }
export interface PluginContext { tools: ToolRegistry; dataDirectory: string; logger: PluginLogger; registerCleanup(cleanup: () => void | Promise<void>): void; }
export interface MindCorePlugin { id: string; name: string; version: string; description?: string; setup(context: PluginContext): void | Promise<void>; }
export interface LoadedPlugin { id: string; name: string; version: string; }
export type PluginTool = ToolDefinition<unknown>;
