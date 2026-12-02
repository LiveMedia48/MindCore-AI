import path from "node:path";
import {
  resolveIncognitoMindCoreAgentSqlitePath,
  resolveMindCoreAgentSqlitePath,
} from "./mindcore-agent-db.paths.js";

/** Recovery also inventories disk collisions at the reserved incognito filename. */
export function resolveMindCoreAgentDatabaseDiscoveryPaths(params: {
  agentDir: string;
  agentId: string;
  env: NodeJS.ProcessEnv;
}): string[] {
  return [
    resolveMindCoreAgentSqlitePath(params),
    resolveIncognitoMindCoreAgentSqlitePath(params),
  ].map((pathname) => path.join(params.agentDir, path.basename(pathname)));
}
