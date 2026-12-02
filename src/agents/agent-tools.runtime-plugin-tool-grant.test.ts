import { expectDefined } from "@openclaw/normalization-core";
import { expect, it, vi } from "vitest";
import type { MindCoreConfig } from "../config/types.mindcore.js";
import { createPluginToolAllowlist } from "../plugins/tool-grant-allowlist.js";
import "./test-helpers/fast-bash-tools.js";
import "./test-helpers/fast-coding-tools.js";
import "./test-helpers/fast-mindcore-tools.js";
import { createMindCoreCodingTools } from "./agent-tools.js";
import { prepareConversationCapabilityProfile } from "./conversation-capability-profile.js";
import { createMindCoreTools } from "./mindcore-tools.js";

it("materializes additive runtime tools while preserving normal deny policy", async () => {
  const createMindCoreToolsMock = vi.mocked(createMindCoreTools);
  createMindCoreToolsMock.mockClear();
  const config: MindCoreConfig = { tools: { profile: "coding", deny: ["workboard_block"] } };

  createMindCoreCodingTools({
    config,
    conversationCapabilityProfile: await prepareConversationCapabilityProfile({
      config,
      runtimePluginToolGrant: {
        pluginId: "workboard",
        toolNames: ["workboard_heartbeat", "workboard_complete"],
      },
    }),
  });

  expect(createMindCoreToolsMock).toHaveBeenCalledTimes(1);
  const options = expectDefined(createMindCoreToolsMock.mock.lastCall?.[0], "tool options");
  expect(options.pluginToolAllowlist).not.toContain("workboard_heartbeat");
  expect(
    createPluginToolAllowlist(options.pluginToolAllowlist).allowsTool(
      "workboard",
      "workboard_heartbeat",
    ),
  ).toBe(true);
  // The grant stays encoded in the allowlist; tool construction learns only its owner.
  expect(options).not.toHaveProperty("runtimePluginToolGrant");
  expect(options).toHaveProperty("runtimePluginToolOwnerId", "workboard");
  expect(options.pluginToolDenylist).toContain("workboard_block");
});
