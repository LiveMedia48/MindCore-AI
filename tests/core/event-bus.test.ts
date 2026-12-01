import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../../src/core/event-bus.js";

describe("EventBus", () => {
  it("publishes and unsubscribes handlers", async () => {
    const bus = new EventBus<number>(); const handler = vi.fn();
    const unsubscribe = bus.subscribe(handler); await bus.publish(3); unsubscribe(); await bus.publish(4);
    expect(handler).toHaveBeenCalledTimes(1); expect(handler).toHaveBeenCalledWith(3);
  });
  it("surfaces subscriber failures after notifying all subscribers", async () => {
    const bus = new EventBus<string>(); const second = vi.fn();
    bus.subscribe(() => { throw new Error("failure"); }); bus.subscribe(second);
    await expect(bus.publish("x")).rejects.toThrow(AggregateError); expect(second).toHaveBeenCalledWith("x");
  });
});
