import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";

type SignalChannelConfig = Exclude<NonNullable<MindCoreConfig["channels"]>["signal"], undefined>;

export type SignalAccountConfig = Omit<SignalChannelConfig, "accounts" | "defaultAccount">;

export type SignalTransportConfig = NonNullable<SignalChannelConfig["transport"]>;
