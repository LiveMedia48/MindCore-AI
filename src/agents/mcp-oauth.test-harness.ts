import path from "node:path";
import { withTempHome as withBaseTempHome } from "mindcore/plugin-sdk/test-env";
import {
  closeMindCoreStateDatabaseAsync,
  closeMindCoreStateDatabaseForTest,
} from "../state/mindcore-state-db.js";
import { requesterMcpOAuthIdentity } from "./mcp-oauth-identity.js";

const REQUESTER_SCOPE = { messageChannel: "telegram", agentAccountId: "bot" } as const;

export function requesterIdentity(
  serverName: string,
  serverUrl: string,
  requesterSenderId: string,
) {
  return requesterMcpOAuthIdentity(serverName, serverUrl, {
    ...REQUESTER_SCOPE,
    requesterSenderId,
  });
}

export async function withTempHome<T>(
  run: (home: string) => T | Promise<T>,
  options: Parameters<typeof withBaseTempHome>[1],
): Promise<T> {
  return withBaseTempHome(async (home) => {
    const previousStateDir = process.env.MINDCORE_STATE_DIR;
    process.env.MINDCORE_STATE_DIR = path.join(home, ".mindcore");
    await closeMindCoreStateDatabaseAsync();
    closeMindCoreStateDatabaseForTest();
    try {
      return await run(home);
    } finally {
      await closeMindCoreStateDatabaseAsync();
      closeMindCoreStateDatabaseForTest();
      if (previousStateDir === undefined) {
        delete process.env.MINDCORE_STATE_DIR;
      } else {
        process.env.MINDCORE_STATE_DIR = previousStateDir;
      }
    }
  }, options);
}

export function withMcpOAuthTempHome<T>(run: (home: string) => T | Promise<T>, prefix: string) {
  return withTempHome(run, {
    prefix,
    skipSessionCleanup: true,
    env: { MINDCORE_CONFIG_PATH: undefined, MINDCORE_STATE_DIR: undefined },
  });
}
