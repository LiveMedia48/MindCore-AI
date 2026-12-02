import { randomUUID } from "node:crypto";
import type { ToolDefinition } from "../core/types.js";

export interface PendingApproval {
  id: string;
  sessionId: string;
  toolName: string;
  description: string;
  input: unknown;
  createdAt: string;
}

export type ApprovalOutcome = "approved" | "denied" | "expired" | "cancelled";
export interface ApprovalRecord extends PendingApproval {
  outcome: ApprovalOutcome;
  decidedAt: string;
}

interface ApprovalEntry extends PendingApproval {
  resolve: (approved: boolean) => void;
  timer: ReturnType<typeof setTimeout>;
  onAbort?: () => void;
  signal?: AbortSignal;
}

export class ApprovalBroker {
  readonly #pending = new Map<string, ApprovalEntry>();
  readonly #history: ApprovalRecord[] = [];
  readonly #timeoutMs: number;
  readonly #maxPending = 256;
  readonly #maxHistory = 100;
  readonly #persist: ((record: ApprovalRecord) => Promise<void>) | undefined;
  #persistence: Promise<void> = Promise.resolve();
  #persistenceError: unknown;

  constructor(timeoutMs = 120_000, persist?: (record: ApprovalRecord) => Promise<void>) {
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) {
      throw new Error("Approval timeout must be an integer between 1000 and 600000ms");
    }
    this.#timeoutMs = timeoutMs;
    this.#persist = persist;
  }

  request(tool: ToolDefinition<unknown>, input: unknown, sessionId: string, signal?: AbortSignal): Promise<boolean> {
    const id = randomUUID();
    const approval: PendingApproval = {
      id,
      sessionId,
      toolName: tool.name,
      description: tool.description,
      input,
      createdAt: new Date().toISOString()
    };
    return new Promise<boolean>((resolveApproval) => {
      if (signal?.aborted || this.#pending.size >= this.#maxPending) { resolveApproval(false); return; }
      const timer = setTimeout(() => { this.decide(id, false, "expired"); }, this.#timeoutMs);
      const onAbort = () => { this.decide(id, false, "cancelled"); };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.#pending.set(id, { ...approval, resolve: resolveApproval, timer, ...(signal ? { onAbort, signal } : {}) });
      if (signal?.aborted) onAbort();
    });
  }

  list(): PendingApproval[] {
    return [...this.#pending.values()].map(({ resolve: _resolve, timer: _timer, onAbort: _onAbort, signal: _signal, ...approval }) => approval);
  }

  history(limit = this.#maxHistory): ApprovalRecord[] {
    const boundedLimit = Math.max(0, Math.min(this.#maxHistory, Math.floor(limit)));
    return boundedLimit === 0 ? [] : this.#history.slice(-boundedLimit).reverse().map((record) => ({ ...record }));
  }

  decide(id: string, approved: boolean, outcome: ApprovalOutcome = approved ? "approved" : "denied"): boolean {
    const entry = this.#pending.get(id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    this.#pending.delete(id);
    if (entry.signal && entry.onAbort) entry.signal.removeEventListener("abort", entry.onAbort);
    const { resolve: _resolve, timer: _timer, onAbort: _onAbort, signal: _signal, ...approval } = entry;
    const record: ApprovalRecord = { ...approval, outcome, decidedAt: new Date().toISOString() };
    this.#history.push(record);
    if (this.#persist) this.#persistence = this.#persistence.then(() => this.#persist!(record)).catch((error: unknown) => { this.#persistenceError = error; });
    if (this.#history.length > this.#maxHistory) this.#history.splice(0, this.#history.length - this.#maxHistory);
    entry.resolve(approved);
    return true;
  }

  async flush(): Promise<void> {
    await this.#persistence;
    if (this.#persistenceError) throw this.#persistenceError;
  }

  close(): void {
    for (const entry of [...this.#pending.values()]) this.decide(entry.id, false, "cancelled");
  }
}
