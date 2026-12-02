// Private runtime barrel for the bundled Microsoft Teams extension.
// Keep this barrel thin and aligned with the local extension surface.

export { DEFAULT_ACCOUNT_ID } from "mindcore/plugin-sdk/account-id";
export { mergeAllowlist, summarizeMapping } from "mindcore/plugin-sdk/allow-from";
export type {
  BaseProbeResult,
  ChannelDirectoryEntry,
  ChannelGroupContext,
  ChannelMessageActionName,
  ChannelOutboundAdapter,
} from "mindcore/plugin-sdk/channel-contract";
export type { ChannelPlugin } from "mindcore/plugin-sdk/channel-core";
export { logTypingFailure } from "mindcore/plugin-sdk/channel-outbound";
export { createChannelPairingController } from "mindcore/plugin-sdk/channel-pairing";
export { createChannelMessageReplyPipeline } from "mindcore/plugin-sdk/channel-outbound";
export {
  PAIRING_APPROVED_MESSAGE,
  buildProbeChannelStatusSummary,
  createDefaultChannelRuntimeState,
} from "mindcore/plugin-sdk/channel-status";
export {
  buildChannelKeyCandidates,
  normalizeChannelSlug,
  resolveChannelEntryMatchWithFallback,
  resolveNestedAllowlistDecision,
} from "mindcore/plugin-sdk/channel-targets";
export type {
  GroupToolPolicyConfig,
  MSTeamsChannelConfig,
  MSTeamsCloudName,
  MSTeamsConfig,
  MSTeamsReplyStyle,
  MSTeamsTeamConfig,
  MarkdownTableMode,
  MindCoreConfig,
} from "mindcore/plugin-sdk/config-contracts";
export { isDangerousNameMatchingEnabled } from "mindcore/plugin-sdk/dangerous-name-runtime";
export { resolveDefaultGroupPolicy } from "mindcore/plugin-sdk/runtime-group-policy";
export {
  detectMime,
  extensionForMime,
  extractOriginalFilename,
  getFileExtension,
} from "mindcore/plugin-sdk/media-runtime";
export { resolveChannelMediaMaxBytes } from "mindcore/plugin-sdk/account-helpers";
export { loadOutboundMediaFromUrl } from "mindcore/plugin-sdk/outbound-media";
// Deprecated media-legacy-projection surface; the re-export stays until the
// compat record's removeAfter window expires (deleted in retirement PR 4).
export { buildMediaPayload } from "mindcore/plugin-sdk/reply-payload";
export type { ReplyPayload } from "mindcore/plugin-sdk/reply-payload";
export type { PluginRuntime } from "mindcore/plugin-sdk/runtime-store";
export type { RuntimeEnv } from "mindcore/plugin-sdk/runtime";
export type { SsrFPolicy } from "mindcore/plugin-sdk/ssrf-runtime";
export { fetchWithSsrFGuard } from "mindcore/plugin-sdk/ssrf-runtime";
export { normalizeStringEntries } from "mindcore/plugin-sdk/string-normalization-runtime";
export { chunkTextForOutbound } from "mindcore/plugin-sdk/text-chunking";
export { DEFAULT_WEBHOOK_MAX_BODY_BYTES } from "mindcore/plugin-sdk/webhook-ingress";
export { setMSTeamsRuntime } from "./src/runtime.js";
