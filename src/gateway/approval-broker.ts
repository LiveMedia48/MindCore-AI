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

interface ApprovalEntry extends PendingApproval {
  resolve: (approved: boolean) => void;
  timer: ReturnType<typeof setTimeout>;
  onAbort?: () => void;
  signal?: AbortSignal;
}

export class ApprovalBroker {
  readonly #pending = new Map<string, ApprovalEntry>();
  readonly #timeoutMs: number;
  readonly #maxPending = 256;

  constructor(timeoutMs = 120_000) {
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) {
      throw new Error("Approval timeout must be an integer between 1000 and 600000ms");
    }
    this.#timeoutMs = timeoutMs;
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
      const timer = setTimeout(() => { this.decide(id, false); }, this.#timeoutMs);
      const onAbort = () => { this.decide(id, false); };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.#pending.set(id, { ...approval, resolve: resolveApproval, timer, ...(signal ? { onAbort, signal } : {}) });
      if (signal?.aborted) onAbort();
    });
  }

  list(): PendingApproval[] {
    return [...this.#pending.values()].map(({ resolve: _resolve, timer: _timer, onAbort: _onAbort, signal: _signal, ...approval }) => approval);
  }

  decide(id: string, approved: boolean): boolean {
    const entry = this.#pending.get(id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    this.#pending.delete(id);
    if (entry.signal && entry.onAbort) entry.signal.removeEventListener("abort", entry.onAbort);
    entry.resolve(approved);
    return true;
  }

  close(): void {
    for (const entry of this.#pending.values()) {
      clearTimeout(entry.timer);
      if (entry.signal && entry.onAbort) entry.signal.removeEventListener("abort", entry.onAbort);
      entry.resolve(false);
    }
    this.#pending.clear();
  }
}
