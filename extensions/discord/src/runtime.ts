import type { PluginRuntime } from "mindcore/plugin-sdk/channel-core";
import { createPluginRuntimeStore } from "mindcore/plugin-sdk/runtime-store";

export const {
  setRuntime: setDiscordRuntime,
  tryGetRuntime: getOptionalDiscordRuntime,
  getRuntime: getDiscordRuntime,
} = createPluginRuntimeStore<PluginRuntime>({
  pluginId: "discord",
  errorMessage: "Discord runtime not initialized",
});
