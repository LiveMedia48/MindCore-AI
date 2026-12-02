import type { StreamFn } from "mindcore/plugin-sdk/agent-core";
import type { ProviderWrapStreamFnContext } from "mindcore/plugin-sdk/plugin-entry";
import { buildProviderStreamFamilyHooks } from "mindcore/plugin-sdk/provider-stream-family";

const responses = buildProviderStreamFamilyHooks("opencode-responses");

export function wrapOpencodeProviderStream(ctx: ProviderWrapStreamFnContext): StreamFn {
  return responses.wrapStreamFn!(ctx)!;
}
