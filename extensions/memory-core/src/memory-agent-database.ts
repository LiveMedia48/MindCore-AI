import { resolveMindCoreAgentSqlitePath } from "mindcore/plugin-sdk/sqlite-runtime";
import { resolveStateDir } from "mindcore/plugin-sdk/state-paths";

export function captureMemoryAgentDatabaseOptions(agentId: string) {
  const env = { ...process.env, MINDCORE_STATE_DIR: resolveStateDir() };
  return { agentId, env, path: resolveMindCoreAgentSqlitePath({ agentId, env }) };
}

export function captureMemoryAgentReadTarget(
  options: Parameters<typeof resolveMindCoreAgentSqlitePath>[0],
) {
  return {
    agentId: options.agentId,
    databasePath: resolveMindCoreAgentSqlitePath(options),
    stateDir: resolveStateDir(options.env),
  };
}
