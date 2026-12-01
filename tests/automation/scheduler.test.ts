import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AutomationScheduler, FileScheduledJobStore } from "../../src/automation/scheduler.js";

const directories: string[] = [];
afterEach(async () => {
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
    const { scheduler } = await createScheduler();
    const handler = vi.fn(async () => undefined);
    await scheduler.schedule({ id: "once-1", runAt: Date.now() - 1, payload: { action: "notify" } });
    await scheduler.start(handler);
    expect(handler).toHaveBeenCalledOnce();
    expect(await scheduler.list()).toEqual([]);
    await scheduler.stop();
  });

  it("reschedules recurring jobs after successful execution", async () => {
    const { scheduler } = await createScheduler();
    const handler = vi.fn(async () => undefined);
    await scheduler.schedule({ id: "repeat-1", runAt: Date.now() - 1, intervalMs: 5000, payload: "repeat" });
    await scheduler.start(handler);
    expect(handler).toHaveBeenCalledOnce();
    const jobs = await scheduler.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.runAt).toBeGreaterThan(Date.now() + 4500);
    await scheduler.stop();
  });

  it("reschedules recurring cron jobs at the next timezone-local occurrence", async () => {
    const { scheduler } = await createScheduler();
    const handler = vi.fn(async () => undefined);
    await scheduler.schedule({ id: "cron-1", runAt: Date.now() - 1, cron: "* * * * *", timezone: "UTC", payload: "cron" });
    await scheduler.start(handler);
    expect(handler).toHaveBeenCalledOnce();
    const jobs = await scheduler.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.cron).toBe("* * * * *");
    expect(jobs[0]?.runAt).toBeGreaterThan(Date.now());
    expect(jobs[0]?.runAt! % 60_000).toBe(0);
    await scheduler.stop();
  });

  it("retries failed jobs after the configured delay", async () => {
    const { scheduler } = await createScheduler();
    const handler = vi.fn(async () => { throw new Error("temporary failure"); });
    await scheduler.schedule({ id: "retry-1", runAt: Date.now() - 1, payload: null });
    await scheduler.start(handler);
    expect(handler).toHaveBeenCalledOnce();
    expect((await scheduler.list())[0]?.runAt).toBeGreaterThan(Date.now());
    await scheduler.stop();
  });

  it("cancels jobs and rejects invalid intervals", async () => {
    const { scheduler } = await createScheduler();
    await scheduler.schedule({ id: "cancel-1", runAt: Date.now() + 10_000, payload: null });
    await expect(scheduler.cancel("cancel-1")).resolves.toBe(true);
    await expect(scheduler.cancel("cancel-1")).resolves.toBe(false);
    await expect(scheduler.schedule({ id: "bad", runAt: Date.now(), intervalMs: 1, payload: null })).rejects.toThrow(/intervalMs/);
    await expect(scheduler.schedule({ id: "bad-cron", runAt: Date.now(), cron: "* * * * *", intervalMs: 5000, payload: null })).rejects.toThrow(/cannot be used together/);
    await expect(scheduler.schedule({ id: "bad-timezone", runAt: Date.now(), timezone: "UTC", payload: null })).rejects.toThrow(/requires a cron schedule/);
  });
});
