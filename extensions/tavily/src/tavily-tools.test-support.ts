import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
import type { MindCorePluginToolContext } from "mindcore/plugin-sdk/plugin-entry";
import type { MindCorePluginApi } from "mindcore/plugin-sdk/plugin-runtime";
import { createTestPluginApi } from "mindcore/plugin-sdk/plugin-test-api";
import tavilyPlugin from "../index.js";

export function captureTavilyTools(config: MindCoreConfig = {}) {
  const registeredTools = new Map<string, Parameters<MindCorePluginApi["registerTool"]>[0]>();
  tavilyPlugin.register(
    createTestPluginApi({
      config,
      registerTool(tool, opts) {
        if (opts?.name) {
          registeredTools.set(opts.name, tool);
        }
      },
    }),
  );
  return (name: string, context: MindCorePluginToolContext = { config }) => {
    const factory = registeredTools.get(name);
    if (typeof factory !== "function") {
      throw new Error("Expected Tavily tools to register as runtime-context factories");
    }
    const tool = factory(context);
    if (Array.isArray(tool) || !tool) {
      throw new Error("Expected single Tavily tool definitions");
    }
    return tool;
  };
}
