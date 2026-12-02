import type { PluginCompatRecord } from "./types.js";

/**
 * JavaScript-only SDK facades are not typed contracts, but published plugins link these names;
 * the contract test asserts each surface stays exported from its packaged subpath.
 */
export const PLUGIN_SDK_PRIVATE_RUNTIME_EXPORT_COMPAT_RECORD = {
  code: "plugin-sdk-private-runtime-shipped-exports",
  status: "deprecated",
  owner: "sdk",
  deprecated: "2026-10-15",
  warningStarts: "2026-10-15",
  removeAfter: "2027-01-15",
  replacement:
    "Import the helper from a typed public SDK subpath that exports it, or keep a plugin-local copy; these JavaScript-only runtime facades are not a typed third-party contract",
  docsPath: "/plugins/sdk-migration/compatibility-policy#private-runtime-facade-exports",
  surfaces: [
    "mindcore/plugin-sdk/acp-runtime.getAcpRuntimeBackend",
    "mindcore/plugin-sdk/approval-reaction-runtime.readApprovalReactionDeliveryMetadata",
    "mindcore/plugin-sdk/fetch-runtime.hasEnvHttpProxyConfigured",
    "mindcore/plugin-sdk/image-generation-core.resolveAgentModelPrimaryValue",
    "mindcore/plugin-sdk/image-generation-core.resolveApiKeyForProvider",
    "mindcore/plugin-sdk/memory-core-host-engine-embeddings.fetchRemoteEmbeddingVectors",
    "mindcore/plugin-sdk/memory-core-host-engine-embeddings.listMemoryEmbeddingProviders",
    "mindcore/plugin-sdk/memory-core-host-engine-storage.chunkMarkdown",
    "mindcore/plugin-sdk/memory-core-host-engine-storage.ensureDir",
    "mindcore/plugin-sdk/memory-core-host-runtime-files.listMemoryFiles",
    "mindcore/plugin-sdk/memory-core-host-runtime-files.normalizeExtraMemoryPaths",
    "mindcore/plugin-sdk/poll-runtime.resolvePollMaxSelections",
    "mindcore/plugin-sdk/provider-stream.createOpenRouterSystemCacheWrapper",
    "mindcore/plugin-sdk/provider-stream.resolveMoonshotThinkingType",
    "mindcore/plugin-sdk/provider-web-fetch.enablePluginInConfig",
    "mindcore/plugin-sdk/provider-web-fetch.jsonResult",
    "mindcore/plugin-sdk/provider-web-fetch.withTrustedWebToolsEndpoint",
    "mindcore/plugin-sdk/provider-web-fetch.wrapExternalContent",
    "mindcore/plugin-sdk/provider-web-fetch.wrapWebContent",
    "mindcore/plugin-sdk/provider-web-search.DEFAULT_TIMEOUT_SECONDS",
    "mindcore/plugin-sdk/provider-web-search.markdownToText",
    "mindcore/plugin-sdk/provider-web-search.setScopedCredentialValue",
    "mindcore/plugin-sdk/provider-web-search.setTopLevelCredentialValue",
    "mindcore/plugin-sdk/retry-runtime.createRateLimitRetryRunner",
    "mindcore/plugin-sdk/speech.readResponseTextLimited",
    "mindcore/plugin-sdk/speech.truncateErrorDetail",
    "mindcore/plugin-sdk/thread-bindings-runtime.resolveThreadBindingConversationIdFromBindingId",
    "mindcore/plugin-sdk/thread-bindings-runtime.resolveThreadBindingFarewellText",
    "mindcore/plugin-sdk/thread-bindings-runtime.resolveThreadBindingLifecycle",
  ],
  diagnostics: [
    "TypeScript @deprecated annotations and the private runtime shipped-export contract test",
  ],
} as const satisfies PluginCompatRecord;
