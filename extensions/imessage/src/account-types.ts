import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";

export type IMessageAccountConfig = Omit<
  NonNullable<NonNullable<MindCoreConfig["channels"]>["imessage"]>,
  "accounts" | "defaultAccount"
>;
