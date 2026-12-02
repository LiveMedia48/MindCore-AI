import { createMindCoreTestState } from "../test-utils/mindcore-test-state.js";
import type { GatewayServerOptions } from "./server-public.js";

export async function createStartupTestState(
  label: string,
  env: Record<string, string | undefined> = {
    MINDCORE_GATEWAY_PASSWORD: undefined,
    MINDCORE_GATEWAY_TOKEN: undefined,
  },
) {
  const state = await createMindCoreTestState({
    label,
    layout: "home",
    env: {
      MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
      MINDCORE_SKIP_CANVAS_HOST: "1",
      MINDCORE_SKIP_CHANNELS: "1",
      MINDCORE_SKIP_CRON: "1",
      MINDCORE_SKIP_GMAIL_WATCHER: "1",
      MINDCORE_SKIP_PROVIDERS: "1",
      MINDCORE_TEST_MINIMAL_GATEWAY: "1",
      VITEST: "1",
      ...env,
    },
  });
  return Object.assign(state, { [Symbol.asyncDispose]: state.cleanup });
}

export function gatewayStartupOptions(token: string): GatewayServerOptions {
  return {
    auth: { mode: "token", token },
    bind: "loopback",
    controlUiEnabled: false,
    sidecarStartup: "defer",
  };
}
