// Private runtime barrel for the bundled Twitch extension.
// Keep this barrel thin and aligned with the local extension surface.

export type {
  ChannelAccountSnapshot,
  ChannelCapabilities,
  ChannelGatewayContext,
  ChannelLogSink,
  ChannelMessageActionAdapter,
  ChannelMessageActionContext,
  ChannelMeta,
  ChannelOutboundAdapter,
  ChannelOutboundContext,
  ChannelResolveKind,
  ChannelResolveResult,
  ChannelStatusAdapter,
} from "mindcore/plugin-sdk/channel-contract";
export type { ChannelPlugin } from "mindcore/plugin-sdk/channel-core";
export type { OutboundDeliveryResult } from "mindcore/plugin-sdk/channel-send-result";
export type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
export type { RuntimeEnv } from "mindcore/plugin-sdk/runtime";
export type { WizardPrompter } from "mindcore/plugin-sdk/setup";
