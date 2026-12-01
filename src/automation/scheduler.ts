import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { nextCronOccurrence, parseCronExpression } from "./cron.js";

export interface ScheduledJob {
  id: string;
  runAt: number;
  intervalMs?: number;
  cron?: string;
  timezone?: string;
  payload: unknown;
  createdAt: number;
}

export type ScheduledJobHandler = (job: ScheduledJob) => void | Promise<void>;

export class FileScheduledJobStore {
  readonly #file: string;
  constructor(filePath: string) { this.#file = resolve(filePath); }

  async list(): Promise<ScheduledJob[]> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.#file, "utf8"));
      if (!Array.isArray(parsed)) throw new Error("Scheduled job store must contain an array");
      return parsed.map((value) => {
        if (!value || typeof value !== "object") throw new Error("Invalid scheduled job record");
        const job = value as Partial<ScheduledJob>;
        if (typeof job.id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(job.id) ||
            typeof job.runAt !== "number" || !Number.isFinite(job.runAt) || job.runAt <= 0 ||
            typeof job.createdAt !== "number" || !Number.isFinite(job.createdAt) || !("payload" in job)) {
          throw new Error("Invalid scheduled job record");
        }
        if (job.intervalMs !== undefined && (!Number.isInteger(job.intervalMs) || job.intervalMs < 1000 || job.intervalMs > 31_536_000_000)) {
          throw new Error("Invalid scheduled interval");
        }
        if (job.timezone !== undefined && job.cron === undefined) throw new Error("Timezone requires a cron schedule");
        if (job.cron !== undefined) {
          if (typeof job.cron !== "string" || job.intervalMs !== undefined) throw new Error("Invalid cron schedule");
          parseCronExpression(job.cron);
          new Intl.DateTimeFormat("en-US", { timeZone: job.timezone ?? "UTC" });
        }
        return job as ScheduledJob;
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
  }

  async save(jobs: ScheduledJob[]): Promise<void> {
    await mkdir(dirname(this.#file), { recursive: true, mode: 0o700 });
    const temporary = `${this.#file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(jobs, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
      await rename(temporary, this.#file);
    } catch (error) {
      const { unlink } = await import("node:fs/promises");
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
}

export interface AutomationSchedulerOptions {
  tickIntervalMs?: number;
  retryDelayMs?: number;
  onError?: (job: ScheduledJob, error: unknown) => void;
}

export class AutomationScheduler {
  readonly #store: FileScheduledJobStore;
  readonly #tickIntervalMs: number;
  readonly #retryDelayMs: number;
  readonly #onError: ((job: ScheduledJob, error: unknown) => void) | undefined;
  #handler: ScheduledJobHandler | undefined;
  #timer: ReturnType<typeof setInterval> | undefined;
  #running = false;
  #ticking = false;
  #lastTick: Promise<void> = Promise.resolve();

  constructor(store: FileScheduledJobStore, options: AutomationSchedulerOptions = {}) {
    this.#store = store;
    this.#tickIntervalMs = options.tickIntervalMs ?? 1000;
    this.#retryDelayMs = options.retryDelayMs ?? 30_000;
    this.#onError = options.onError;
    if (!Number.isInteger(this.#tickIntervalMs) || this.#tickIntervalMs < 100 || this.#tickIntervalMs > 60_000) throw new Error("tickIntervalMs must be between 100 and 60000");
    if (!Number.isInteger(this.#retryDelayMs) || this.#retryDelayMs < 100 || this.#retryDelayMs > 3_600_000) throw new Error("retryDelayMs must be between 100 and 3600000");
  }

  async start(handler: ScheduledJobHandler): Promise<void> {
    if (this.#running) throw new Error("Automation scheduler is already running");
    this.#handler = handler;
    this.#running = true;
    try {
      await this.#store.list();
      this.#timer = setInterval(() => { void this.#tick(); }, this.#tickIntervalMs);
      await this.#tick();
    } catch (error) {
      this.#running = false;
      if (this.#timer) clearInterval(this.#timer);
      this.#timer = undefined;
      this.#handler = undefined;
      throw error;
    }
  }

  async stop(): Promise<void> {
    this.#running = false;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    await this.#lastTick;
    this.#handler = undefined;
  }

  async schedule(input: Omit<ScheduledJob, "createdAt"> & { createdAt?: number }): Promise<void> {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(input.id)) throw new Error("Invalid scheduled job id");
    if (!Number.isFinite(input.runAt) || input.runAt <= 0) throw new Error("runAt must be a positive timestamp in milliseconds");
    if (input.intervalMs !== undefined && (!Number.isInteger(input.intervalMs) || input.intervalMs < 1000 || input.intervalMs > 31_536_000_000)) {
      throw new Error("intervalMs must be between 1000 and 31536000000");
    }
    if (input.cron !== undefined) {
      if (input.intervalMs !== undefined) throw new Error("cron and intervalMs cannot be used together");
      parseCronExpression(input.cron);
      new Intl.DateTimeFormat("en-US", { timeZone: input.timezone ?? "UTC" });
    } else if (input.timezone !== undefined) throw new Error("timezone requires a cron schedule");
    try {
      if (JSON.stringify(input.payload) === undefined) throw new Error("undefined payload");
    } catch { throw new Error("Scheduled job payload must be JSON serializable"); }
    const jobs = await this.#store.list();
    const job: ScheduledJob = { ...input, ...(input.cron ? { timezone: input.timezone ?? "UTC" } : {}), createdAt: input.createdAt ?? Date.now() };
    const index = jobs.findIndex((item) => item.id === job.id);
    if (index >= 0) jobs[index] = job;
    else jobs.push(job);
    await this.#store.save(jobs);
    if (this.#running) void this.#tick();
  }

  async cancel(id: string): Promise<boolean> {
    const jobs = await this.#store.list();
    const remaining = jobs.filter((job) => job.id !== id);
    if (remaining.length === jobs.length) return false;
    await this.#store.save(remaining);
    return true;
  }

  async list(): Promise<ScheduledJob[]> { return this.#store.list(); }

  async #tick(): Promise<void> {
    if (!this.#running || this.#ticking || !this.#handler) return;
    this.#ticking = true;
    this.#lastTick = (async () => {
      try {
        const now = Date.now();
        const jobs = await this.#store.list();
        for (const job of jobs.filter((item) => item.runAt <= now).sort((a, b) => a.runAt - b.runAt)) {
          if (!this.#running || !this.#handler) break;
          try {
            await this.#handler(job);
            if (job.cron) {
              await this.schedule({ ...job, runAt: nextCronOccurrence(job.cron, job.timezone ?? "UTC", Date.now()) });
            } else if (job.intervalMs) {
              await this.schedule({ ...job, runAt: Date.now() + job.intervalMs });
            } else {
              await this.cancel(job.id);
            }
          } catch (error) {
            this.#onError?.(job, error);
            await this.schedule({ ...job, runAt: Date.now() + this.#retryDelayMs });
          }
        }
      } finally {
        this.#ticking = false;
      }
    })();
    await this.#lastTick;
  }
}
