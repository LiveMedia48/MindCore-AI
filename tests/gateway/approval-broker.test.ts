import { describe, expect, it } from "vitest";
import { ApprovalBroker } from "../../src/gateway/approval-broker.js";
import type { ToolDefinition } from "../../src/core/types.js";
import { z } from "zod";

const tool: ToolDefinition<unknown> = {
  name: "file.write",
  description: "Write a file in the approved workspace",
  inputSchema: z.object({ path: z.string(), content: z.string() }),
  execute: async () => "ok"
};

describe("ApprovalBroker", () => {
  it("exposes pending tool details and resolves an explicit approval", async () => {
    const broker = new ApprovalBroker(5_000);
    const decision = broker.request(tool, { path: "notes.txt", content: "review me" }, "session-1");
    const pending = broker.list();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ sessionId: "session-1", toolName: "file.write", input: { path: "notes.txt", content: "review me" } });
    expect(broker.decide(pending[0]!.id, true)).toBe(true);
    await expect(decision).resolves.toBe(true);
    expect(broker.list()).toEqual([]);
    expect(broker.decide(pending[0]!.id, true)).toBe(false);
    const denied = broker.request(tool, { path: "denied.txt", content: "no" }, "session-denied");
    const deniedId = broker.list()[0]!.id;
    expect(broker.decide(deniedId, false)).toBe(true);
    await expect(denied).resolves.toBe(false);
  });

  it("fails closed when the run is aborted or the broker closes", async () => {
    const broker = new ApprovalBroker(5_000);
    const controller = new AbortController();
    const aborted = broker.request(tool, { path: "x", content: "y" }, "session-2", controller.signal);
    controller.abort(new Error("client disconnected"));
    await expect(aborted).resolves.toBe(false);
    const pending = broker.request(tool, { path: "x", content: "y" }, "session-3");
    broker.close();
    await expect(pending).resolves.toBe(false);
    expect(broker.list()).toEqual([]);
  });

  it("caps pending approvals to a bounded queue", async () => {
    const broker = new ApprovalBroker(5_000);
    const pending = Array.from({ length: 256 }, (_, index) => broker.request(tool, { path: String(index), content: "x" }, "session-cap"));
    expect(broker.list()).toHaveLength(256);
    await expect(broker.request(tool, { path: "overflow", content: "x" }, "session-cap")).resolves.toBe(false);
    broker.close();
    expect((await Promise.all(pending)).every((approved) => approved === false)).toBe(true);
  });

  it("denies expired approvals", async () => {
    const broker = new ApprovalBroker(1_000);
    const decision = broker.request(tool, { path: "expired.txt", content: "x" }, "session-expired");
    await expect(decision).resolves.toBe(false);
    expect(broker.list()).toEqual([]);
  });

  it("validates approval timeout bounds", () => {
    expect(() => new ApprovalBroker(999)).toThrow(/between 1000 and 600000ms/);
    expect(() => new ApprovalBroker(600_001)).toThrow(/between 1000 and 600000ms/);
  });
});
