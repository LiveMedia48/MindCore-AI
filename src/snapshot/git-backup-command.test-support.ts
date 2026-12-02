import { backupGitCreateCommand } from "../commands/backup-git.js";
import { defaultRuntime } from "../runtime.js";
import { closeMindCoreAgentDatabasesAsync } from "../state/mindcore-agent-db.js";
import { closeMindCoreStateDatabaseAsync } from "../state/mindcore-state-db.js";

try {
  const agentId = process.argv[3];
  await backupGitCreateCommand(defaultRuntime, {
    repository: process.argv[2],
    ...(agentId ? { agents: [agentId] } : { all: true }),
    json: true,
  });
} finally {
  await closeMindCoreAgentDatabasesAsync();
  await closeMindCoreStateDatabaseAsync();
}
