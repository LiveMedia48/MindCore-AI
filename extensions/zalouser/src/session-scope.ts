import type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";

export function resolveZalouserDmSessionScope(config: MindCoreConfig) {
  const configured = config.session?.dmScope;
  return configured === "main" || !configured ? "per-channel-peer" : configured;
}
