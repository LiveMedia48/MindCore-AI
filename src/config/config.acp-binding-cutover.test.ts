import { expect, it } from "vitest";
import { MindCoreSchema } from "./zod-schema.js";

it("rejects legacy channel-local ACP bindings", () => {
  const result = MindCoreSchema.safeParse({
    channels: {
      discord: {
        guilds: {
          guild: { channels: { channel: { bindings: { acp: { agentId: "coding" } } } } },
        },
      },
    },
  });
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues).toContainEqual(
      expect.objectContaining({
        path: ["channels", "discord", "guilds", "guild", "channels", "channel", "bindings", "acp"],
      }),
    );
  }
});

it("rejects ACP bindings without a concrete peer conversation", () => {
  const result = MindCoreSchema.safeParse({
    bindings: [{ type: "acp", agentId: "coding", match: { channel: "chat-a" } }],
  });
  expect(result.success).toBe(false);
});
