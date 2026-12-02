import type { DecisionProviderV2 } from "mindcore/plugin-sdk/decisions";
import { createLazyRuntimeModule } from "mindcore/plugin-sdk/lazy-runtime";

const loadRuntime = createLazyRuntimeModule(() => import("./decision-provider.runtime.js"));

export function buildOpenAIDecisionProvider(): DecisionProviderV2 {
  return {
    id: "openai",
    contractVersion: 2,
    async evaluate(batch, context) {
      context.signal.throwIfAborted();
      const { evaluateOpenAIDecision } = await loadRuntime();
      context.signal.throwIfAborted();
      return evaluateOpenAIDecision(batch, context);
    },
  };
}
