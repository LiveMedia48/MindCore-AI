import path from "node:path";

// Gateway startup rewrites these process-wide values. Manual in-process test
// owners must snapshot them so later files never inherit a closed server or stale PATH.
export const GATEWAY_STARTUP_MUTATED_ENV_KEYS = [
  "PATH",
  "MINDCORE_GATEWAY_PORT",
  "MINDCORE_PATH_BOOTSTRAPPED",
] as const;

export const GATEWAY_TEST_ENV_KEYS = [
  "HOME",
  "USERPROFILE",
  ...GATEWAY_STARTUP_MUTATED_ENV_KEYS,
  "MINDCORE_STATE_DIR",
  "MINDCORE_CONFIG_PATH",
  "MINDCORE_AGENT_DIR",
  "MINDCORE_GATEWAY_TOKEN",
  "MINDCORE_SKIP_BROWSER_CONTROL_SERVER",
  "MINDCORE_SKIP_GMAIL_WATCHER",
  "MINDCORE_SKIP_CANVAS_HOST",
  "MINDCORE_BUNDLED_PLUGINS_DIR",
  "MINDCORE_DISABLE_BUNDLED_PLUGINS",
  "MINDCORE_SKIP_CHANNELS",
  "MINDCORE_SKIP_PROVIDERS",
  "MINDCORE_SKIP_CRON",
  "MINDCORE_TEST_MINIMAL_GATEWAY",
] as const;

export const KERNEL_TEST_ENV = {
  MINDCORE_GATEWAY_PASSWORD: undefined,
  MINDCORE_GATEWAY_TOKEN: undefined,
  MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
  MINDCORE_SKIP_CANVAS_HOST: "1",
  MINDCORE_SKIP_CHANNELS: "1",
  MINDCORE_SKIP_CRON: "1",
  MINDCORE_SKIP_GMAIL_WATCHER: "1",
  MINDCORE_SKIP_PROVIDERS: "1",
  MINDCORE_TEST_MINIMAL_GATEWAY: "1",
  VITEST: "1",
};

export function kernelGatewayTestStateOptions(label: string) {
  return {
    label,
    env: {
      ...KERNEL_TEST_ENV,
      VITEST: process.env.VITEST,
      MINDCORE_TEST_MINIMAL_GATEWAY: undefined,
      MINDCORE_DISABLE_BUNDLED_PLUGINS: "1",
    },
  };
}

export function createGatewayBackgroundTestEnv(token: string) {
  return {
    MINDCORE_GATEWAY_TOKEN: token,
    MINDCORE_SKIP_CHANNELS: "1",
    MINDCORE_SKIP_GMAIL_WATCHER: "1",
    MINDCORE_SKIP_CRON: "1",
    MINDCORE_SKIP_CANVAS_HOST: "1",
    MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
    MINDCORE_SKIP_PROVIDERS: "1",
    MINDCORE_DISABLE_BUNDLED_PLUGINS: "1",
  };
}

export function createPluginEnabledGatewayTestEnv() {
  return {
    MINDCORE_TEST_MINIMAL_GATEWAY: undefined,
    MINDCORE_SKIP_CHANNELS: "1",
    MINDCORE_SKIP_GMAIL_WATCHER: "1",
    MINDCORE_SKIP_CRON: "1",
    MINDCORE_SKIP_CANVAS_HOST: "1",
    MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
    MINDCORE_DISABLE_BUNDLED_PLUGINS: undefined,
  };
}

export function createAuthorityGatewayTestEnv() {
  return {
    MINDCORE_TEST_MINIMAL_GATEWAY: undefined,
    MINDCORE_SKIP_CHANNELS: "1",
    MINDCORE_SKIP_CRON: "1",
    MINDCORE_DISABLE_BONJOUR: "1",
    MINDCORE_SKIP_GMAIL_WATCHER: "1",
    MINDCORE_SKIP_CANVAS_HOST: "1",
    MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
    MINDCORE_DISABLE_BUNDLED_PLUGINS: "1",
  };
}

/** Captures values that in-process Gateway startup can mutate. */
export function snapshotGatewayStartupEnv(): Record<string, string | undefined> {
  return Object.fromEntries(GATEWAY_STARTUP_MUTATED_ENV_KEYS.map((key) => [key, process.env[key]]));
}

export function createGatewayArtifactTestEnv(root: string, state: string, configPath: string) {
  return {
    MINDCORE_HOME: root,
    MINDCORE_STATE_DIR: state,
    MINDCORE_CONFIG_PATH: configPath,
    MINDCORE_SKIP_CHANNELS: "1",
    MINDCORE_SKIP_GMAIL_WATCHER: "1",
    MINDCORE_SKIP_CRON: "1",
    MINDCORE_SKIP_CANVAS_HOST: "1",
    MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
    MINDCORE_SKIP_PROVIDERS: "1",
    MINDCORE_DISABLE_BUNDLED_PLUGINS: "0",
    MINDCORE_BUNDLED_PLUGINS_DIR: path.resolve("dist/extensions"),
  };
}

export const PROVIDER_AUTH_INTEGRATION_ENV = {
  MINDCORE_DISABLE_BUNDLED_PLUGINS: "1",
  MINDCORE_BUNDLED_PLUGINS_DIR: undefined,
  MINDCORE_OAUTH_DIR: undefined,
  MINDCORE_GATEWAY_URL: undefined,
  MINDCORE_GATEWAY_PORT: undefined,
  MINDCORE_GATEWAY_TOKEN: undefined,
  MINDCORE_GATEWAY_PASSWORD: undefined,
};

export const MODELS_AUTH_INTEGRATION_ENV = {
  MINDCORE_TEST_MINIMAL_GATEWAY: "0",
  MINDCORE_SKIP_CHANNELS: "1",
  MINDCORE_SKIP_GMAIL_WATCHER: "1",
  MINDCORE_SKIP_CRON: "1",
  MINDCORE_SKIP_CANVAS_HOST: "1",
  MINDCORE_SKIP_BROWSER_CONTROL_SERVER: "1",
  MINDCORE_DISABLE_BUNDLED_PLUGINS: "1",
};

export const WITHOUT_OPENAI_ENV_AUTH = {
  CODEX_API_KEY: undefined,
  CODEX_HOME: "/__mindcore_models_list_test__/codex",
  OPENAI_API_KEY: undefined,
  OPENAI_BASE_URL: undefined,
  OPENAI_OAUTH_TOKEN: undefined,
  CHATGPT_OAUTH_TOKEN: undefined,
} as const;
