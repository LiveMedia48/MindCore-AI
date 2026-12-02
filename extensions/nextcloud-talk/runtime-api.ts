// Private runtime barrel for the bundled Nextcloud Talk extension.
// Keep this barrel thin and aligned with the local extension surface.

export type { AllowlistMatch } from "mindcore/plugin-sdk/allow-from";
export type { ChannelGroupContext } from "mindcore/plugin-sdk/channel-contract";
export { logInboundDrop } from "mindcore/plugin-sdk/channel-inbound";
export { createChannelPairingController } from "mindcore/plugin-sdk/channel-pairing";
export type {
  GroupPolicy,
  GroupToolPolicyConfig,
  MindCoreConfig,
} from "mindcore/plugin-sdk/config-contracts";
export {
  GROUP_POLICY_BLOCKED_LABEL,
  resolveAllowlistProviderRuntimeGroupPolicy,
  resolveDefaultGroupPolicy,
  warnMissingProviderGroupPolicyFallbackOnce,
} from "mindcore/plugin-sdk/runtime-group-policy";
export type { OutboundReplyPayload } from "mindcore/plugin-sdk/reply-payload";
export type { PluginRuntime } from "mindcore/plugin-sdk/runtime-store";
export type { RuntimeEnv } from "mindcore/plugin-sdk/runtime";
export { fetchWithSsrFGuard } from "mindcore/plugin-sdk/ssrf-runtime";
export { setNextcloudTalkRuntime } from "./src/runtime.js";
