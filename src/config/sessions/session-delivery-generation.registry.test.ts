import { expect, it } from "vitest";
import { registerMindCoreAgentDatabase } from "../../state/mindcore-agent-db-registry.js";
import { openMindCoreAgentDatabase } from "../../state/mindcore-agent-db.js";
import { resolveMindCoreAgentSqlitePath } from "../../state/mindcore-agent-db.paths.js";
import { withMindCoreTestState } from "../../test-utils/mindcore-test-state.js";
import { replaceSessionEntrySync } from "./session-accessor.sqlite-entry.js";
import { prepareLeaseFacts } from "./session-delivery-generation.js";

it.each([
  ...(["same", "unrelated"] as const).map((change) => ({
    change,
    location: "shared",
  })),
  ...(["same", "unrelated"] as const).map((change) => ({
    change,
    location: "canonical",
  })),
])(
  "retains only unchanged $location sharing sources after a $change registry publication",
  async ({ change, location }) => {
    await withMindCoreTestState({ scenario: "minimal" }, async (state) => {
      const canonical = location === "canonical";
      const storePath = canonical
        ? resolveMindCoreAgentSqlitePath({ agentId: "main", env: state.env })
        : state.statePath("shared.sqlite");
      const registration = { agentId: "main", path: storePath, env: state.env };
      openMindCoreAgentDatabase(registration);
      const agentId = canonical ? "main" : "ops";
      const target = { agentId, sessionKey: `agent:${agentId}:registry-sharing` };
      replaceSessionEntrySync(
        { ...target, storePath },
        { sessionId: "registry-sharing", lifecycleRevision: "first", updatedAt: 1 },
      );
      const prepared = await prepareLeaseFacts({
        ...target,
        storePath,
        sessionId: "registry-sharing",
        lifecycleRevision: "first",
      });
      try {
        if (change === "unrelated") {
          openMindCoreAgentDatabase({ agentId: "neighbor", env: state.env });
        } else {
          registerMindCoreAgentDatabase(registration);
        }
        prepared.assertCurrent();
        expect(prepared.prepareRead()).toBeUndefined();
      } finally {
        prepared.release();
      }
    });
  },
);
