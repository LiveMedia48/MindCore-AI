import type { MindCoreConfig } from "../../config/types.mindcore.js";

export function createReplyAgentDefaults(workspace: string) {
  return {
    workspace,
    skipBootstrap: true,
    model: { primary: "mock-openai/gpt-5.6-luna" },
    models: { "mock-openai/gpt-5.6-luna": { agentRuntime: { id: "mindcore" as const } } },
  };
}

export function withVerboseDefault(config: MindCoreConfig) {
  return { ...config, agents: { defaults: { verboseDefault: "on" as const } } };
}
