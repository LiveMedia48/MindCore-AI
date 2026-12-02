import { createPluginRuntimeStore } from "mindcore/plugin-sdk/runtime-store";
import type { PluginRuntime } from "mindcore/plugin-sdk/runtime-store";

const { setRuntime: setQaChannelRuntime, getRuntime: getQaChannelRuntime } =
  createPluginRuntimeStore<PluginRuntime>({
    pluginId: "qa-channel",
    errorMessage: "QA channel runtime not initialized",
  });

export { getQaChannelRuntime, setQaChannelRuntime };
