import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { captureEnv, deleteTestEnvValue, setTestEnvValue } from "../test-utils/env.js";
import { GATEWAY_STARTUP_MUTATED_ENV_KEYS } from "./test-helpers.env.js";

export const GATEWAY_TEST_ENV_KEYS = [
  "HOME",
  ...GATEWAY_STARTUP_MUTATED_ENV_KEYS,
  "MINDCORE_STATE_DIR",
  "MINDCORE_CONFIG_PATH",
  "MINDCORE_GATEWAY_TOKEN",
  "MINDCORE_TEST_GATEWAY_OVERRIDE_TOKEN",
  "MINDCORE_TEST_RUNTIME_OVERRIDE_TOKEN",
  "MINDCORE_TEST_MINIMAL_GATEWAY",
  "MINDCORE_SKIP_CHANNELS",
  "MINDCORE_SKIP_GMAIL_WATCHER",
  "MINDCORE_SKIP_CRON",
  "MINDCORE_SKIP_CANVAS_HOST",
  "MINDCORE_SKIP_BROWSER_CONTROL_SERVER",
  "MINDCORE_SKIP_PROVIDERS",
  "MINDCORE_BUNDLED_PLUGINS_DIR",
  "MINDCORE_DISABLE_BUNDLED_PLUGINS",
] as const;

async function createEmptyBundledPluginsDir(tempHome: string): Promise<string> {
  const bundledPluginsDir = path.join(tempHome, "mindcore-test-empty-bundled-plugins");
  await fs.mkdir(bundledPluginsDir, { recursive: true });
  return bundledPluginsDir;
}

export async function createGatewayConfigPath(tempHome: string): Promise<string> {
  const configPath = path.join(tempHome, ".mindcore", "mindcore.json");
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  return configPath;
}

export async function removeGatewayTempHome(tempHome: string): Promise<void> {
  await fs.rm(tempHome, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 50,
  });
}

export async function setupGatewayTempHome(params: { prefix: string; minimalGateway?: boolean }) {
  const envSnapshot = captureEnv([...GATEWAY_TEST_ENV_KEYS]);

  const tempHome = await fs.mkdtemp(path.join(os.tmpdir(), params.prefix));
  await fs.mkdir(path.join(tempHome, ".mindcore"), { mode: 0o700 });
  setTestEnvValue("HOME", tempHome);
  setTestEnvValue("MINDCORE_STATE_DIR", path.join(tempHome, ".mindcore"));
  deleteTestEnvValue("MINDCORE_CONFIG_PATH");
  setTestEnvValue("MINDCORE_SKIP_CHANNELS", "1");
  setTestEnvValue("MINDCORE_SKIP_GMAIL_WATCHER", "1");
  setTestEnvValue("MINDCORE_SKIP_CRON", "1");
  setTestEnvValue("MINDCORE_SKIP_CANVAS_HOST", "1");
  setTestEnvValue("MINDCORE_SKIP_BROWSER_CONTROL_SERVER", "1");
  setTestEnvValue("MINDCORE_SKIP_PROVIDERS", "1");
  if (params.minimalGateway) {
    setTestEnvValue("MINDCORE_TEST_MINIMAL_GATEWAY", "1");
  } else {
    deleteTestEnvValue("MINDCORE_TEST_MINIMAL_GATEWAY");
  }

  const workspaceDir = path.join(tempHome, "mindcore");
  await fs.mkdir(workspaceDir, { recursive: true });
  setTestEnvValue("MINDCORE_BUNDLED_PLUGINS_DIR", await createEmptyBundledPluginsDir(tempHome));
  setTestEnvValue("MINDCORE_DISABLE_BUNDLED_PLUGINS", "1");
  return { envSnapshot, tempHome, workspaceDir };
}
