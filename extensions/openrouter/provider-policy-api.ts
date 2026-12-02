import type { ProviderDefaultThinkingPolicyContext } from "mindcore/plugin-sdk/plugin-entry";
import { resolveOpenRouterThinkingProfile } from "./thinking-policy.js";

export function resolveThinkingProfile(params: ProviderDefaultThinkingPolicyContext) {
  return resolveOpenRouterThinkingProfile(params.modelId, params);
}
