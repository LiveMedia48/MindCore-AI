import { openMindCoreAgentDatabase } from "../../state/mindcore-agent-db.js";
import { withMindCoreTestState } from "../../test-utils/mindcore-test-state.js";
import type { MindCoreTestState } from "../../test-utils/mindcore-test-state.js";

export function transcriptScope(env: NodeJS.ProcessEnv, sessionId: string, storePath: string) {
  return { agentId: "main", env, sessionId, sessionKey: `agent:main:${sessionId}`, storePath };
}

export function withTranscriptDatabase<T>(
  sessionId: string,
  run: (fixture: {
    state: MindCoreTestState;
    database: ReturnType<typeof openMindCoreAgentDatabase>;
    scope: ReturnType<typeof transcriptScope>;
  }) => Promise<T>,
) {
  return withMindCoreTestState({ scenario: "minimal" }, (state) => {
    const database = openMindCoreAgentDatabase({ agentId: "main", env: state.env });
    return run({ state, database, scope: transcriptScope(state.env, sessionId, database.path) });
  });
}
