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
}

export class ApprovalBroker {
  readonly #pending = new Map<string, ApprovalEntry>();
  readonly #timeoutMs: number;

  constructor(timeoutMs = 120_000) {
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) {
      throw new Error("Approval timeout must be an integer between 1000 and 600000ms");
    }
    this.#timeoutMs = timeoutMs;
  }

  request(tool: ToolDefinition<unknown>, input: unknown, sessionId: string): Promise<boolean> {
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
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        resolveApproval(false);
      }, this.#timeoutMs);
      this.#pending.set(id, { ...approval, resolve: resolveApproval, timer });
    });
  }

  list(): PendingApproval[] {
    return [...this.#pending.values()].map(({ resolve: _resolve, timer: _timer, ...approval }) => approval);
  }

  decide(id: string, approved: boolean): boolean {
    const entry = this.#pending.get(id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    this.#pending.delete(id);
    entry.resolve(approved);
    return true;
  }

  close(): void {
    for (const entry of this.#pending.values()) {
      clearTimeout(entry.timer);
      entry.resolve(false);
    }
    this.#pending.clear();
  }
}
