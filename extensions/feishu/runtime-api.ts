// Keep this barrel thin and generic-only.

export type {
  ChannelGroupContext,
  ChannelMessageActionName,
  ChannelMeta,
  ChannelOutboundAdapter,
  ChannelPlugin,
  HistoryEntry,
  MindCoreConfig,
  MindCorePluginApi,
  OutboundIdentity,
  PluginRuntime,
  ReplyPayload,
} from "mindcore/plugin-sdk/core";
export type { MindCoreConfig as ClawdbotConfig } from "mindcore/plugin-sdk/core";
export type RuntimeEnv = {
  log: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  exit: (code: number) => void;
};
export {
  evaluateSupplementalContextVisibility,
  resolveChannelContextVisibilityMode,
} from "mindcore/plugin-sdk/context-visibility-runtime";
export { normalizeAgentId } from "mindcore/plugin-sdk/routing";
export { setFeishuRuntime } from "./src/runtime.js";
