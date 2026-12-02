import { warnPluginSdkDeprecation } from "../plugins/sdk-deprecation.js";
import { assembleMindCoreCodingTools } from "./agent-tools.assembly.js";
import type { PluginCodingToolsOptions } from "./agent-tools.options.js";
import { prepareCodingToolAssembly } from "./agent-tools.preparation-sync.js";
import type { AnyAgentTool } from "./agent-tools.types.js";
import { resolveSessionToolListingClientCaps } from "./mindcore-tools.client-caps.js";
import { withLegacySessionCapabilityRead } from "./subagents/spawn/subagent-session-store-legacy.js";

export {
  createMindCoreCodingToolsAsync,
  createMindCoreCodingToolsInternalAsync,
} from "./agent-tools.async.js";

/** @deprecated Use createMindCoreCodingToolsInternalAsync for runtime construction. */
export function createMindCoreCodingToolsInternal(
  ...args: Parameters<typeof assembleMindCoreCodingTools>
): AnyAgentTool[] {
  return withLegacySessionCapabilityRead(() => {
    const [options, ...rest] = args;
    const listingClientCaps =
      options?.listingClientCaps ?? resolveSessionToolListingClientCaps(options ?? {});
    return prepareCodingToolAssembly(
      assembleMindCoreCodingTools({ ...options, listingClientCaps }, ...rest),
    );
  });
}

/** @deprecated Use createMindCoreCodingToolsAsync to prepare policy through the worker. Supported through 2026-12-31. Removal in the first January 2027 stable release. */
export function createMindCoreCodingTools(options?: PluginCodingToolsOptions): AnyAgentTool[] {
  warnPluginSdkDeprecation({
    family: "tool-surface",
    method: "createMindCoreCodingTools",
    replacement: "await createMindCoreCodingToolsAsync()",
  });
  return createMindCoreCodingToolsInternal({
    ...options,
    unverifiedExecutionPolicy: true,
    readDelegationConfig: undefined,
  });
}
