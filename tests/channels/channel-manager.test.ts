import { describe, expect, it, vi } from "vitest";
import { ChannelManager } from "../../src/channels/channel-manager.js";
import type { ChannelAdapter } from "../../src/channels/types.js";

function mockChannel(id: string, failStart = false): ChannelAdapter {
  return {
    id,
    start: vi.fn(async () => { if (failStart) throw new Error("start failed"); }),
    stop: vi.fn(async () => undefined),
    send: vi.fn(async () => undefined)
  };
}

describe("ChannelManager", () => {
  it("starts, sends through, and stops registered channels", async () => {
    const manager = new ChannelManager();
    const telegram = mockChannel("telegram");
    manager.register(telegram);
    await manager.startAll(async () => undefined);
    await manager.send("telegram", "123", "hello");
    await manager.stopAll();
    expect(telegram.start).toHaveBeenCalledOnce();
    expect(telegram.send).toHaveBeenCalledWith("123", "hello");
    expect(telegram.stop).toHaveBeenCalledOnce();
  });

  it("rolls back already-started channels when startup fails", async () => {
    const manager = new ChannelManager();
    const first = mockChannel("first");
    const second = mockChannel("second", true);
    manager.register(first);
    manager.register(second);
    await expect(manager.startAll(async () => undefined)).rejects.toThrow(/start failed/);
    expect(first.stop).toHaveBeenCalledOnce();
  });

  it("rejects sending through a stopped or unknown channel", async () => {
    const manager = new ChannelManager();
    manager.register(mockChannel("telegram"));
    await expect(manager.send("telegram", "123", "hello")).rejects.toThrow(/not running/);
    await expect(manager.send("missing", "123", "hello")).rejects.toThrow(/Unknown channel/);
  });
});
