import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";

export type WhatsAppAccountConfig = NonNullable<
  NonNullable<NonNullable<MindCoreConfig["channels"]>["whatsapp"]>["accounts"]
>[string];
