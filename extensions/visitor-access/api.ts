import type { MindCorePluginApi } from "mindcore/plugin-sdk/plugin-entry";

export {
  buildPluginConfigSchema,
  definePluginEntry,
  type AnyAgentTool,
  type MindCorePluginApi,
  type MindCorePluginToolContext,
  type PluginLogger,
} from "mindcore/plugin-sdk/plugin-entry";
export type { PluginStateKeyedStore } from "mindcore/plugin-sdk/plugin-state-runtime";
export { createPluginRuntimeStore, type PluginRuntime } from "mindcore/plugin-sdk/runtime-store";

export type PluginGatewayAccessAuthority = NonNullable<
  ReturnType<Parameters<MindCorePluginApi["registerGatewayAccessPolicy"]>[0]["authorize"]>
>;
