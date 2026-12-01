import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutomationScheduler, FileScheduledJobStore } from "../../src/automation/scheduler.js";

const directories: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function createScheduler() {
  const directory = await mkdtemp(join(tmpdir(), "mindcore-scheduler-"));
  directories.push(directory);
  const store = new FileScheduledJobStore(join(directory, "jobs.json"));
  return { scheduler: new AutomationScheduler(store, { tickIntervalMs: 100, retryDelayMs: 500 }), store };
}

describe("AutomationScheduler", () => {
  it("persists and executes one-shot jobs", async () => {
    vi.useFakeTimers();
    const { scheduler } = await createScheduler();
    const handler = vi.fn(async () => undefined);
    await scheduler.schedule({ id: "once-1", runAt: Date.now() + 1000, payload: { action: "notify" } });
    await scheduler.start(handler);
    await vi.advanceTimersByTimeAsync(1100);
    expect(handler).toHaveBeenCalledOnce();
    expect(await scheduler.list()).toEqual([]);
    await scheduler.stop();
  });

  it("reschedules recurring jobs after successful execution", async () => {
    vi.useFakeTimers();
    const { scheduler } = await createScheduler();
    const handler = vi.fn(async () => undefined);
    await scheduler.schedule({ id: "repeat-1", runAt: Date.now() + 1000, intervalMs: 5000, payload: "repeat" });
    await scheduler.start(handler);
    await vi.advanceTimersByTimeAsync(1100);
    expect(handler).toHaveBeenCalledOnce();
    const jobs = await scheduler.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.runAt).toBe(Date.now() + 5000);
    await scheduler.stop();
  });

  it("retries failed jobs after the configured delay", async () => {
    vi.useFakeTimers();
    const { scheduler } = await createScheduler();
    const handler = vi.fn(async () => { throw new Error("temporary failure"); });
    await scheduler.schedule({ id: "retry-1", runAt: Date.now() + 1000, payload: null });
    await scheduler.start(handler);
    await vi.advanceTimersByTimeAsync(1100);
    expect(handler).toHaveBeenCalledOnce();
    expect((await scheduler.list())[0]?.runAt).toBe(Date.now() + 500);
    await scheduler.stop();
  });

  it("cancels jobs and rejects invalid intervals", async () => {
    const { scheduler } = await createScheduler();
    await scheduler.schedule({ id: "cancel-1", runAt: Date.now() + 10_000, payload: null });
    await expect(scheduler.cancel("cancel-1")).resolves.toBe(true);
    await expect(scheduler.cancel("cancel-1")).resolves.toBe(false);
    await expect(scheduler.schedule({ id: "bad", runAt: Date.now(), intervalMs: 1, payload: null })).rejects.toThrow(/intervalMs/);
  });
});
