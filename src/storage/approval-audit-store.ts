import { constants } from "node:fs";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type { ApprovalRecord } from "../gateway/approval-broker.js";

export class FileApprovalAuditStore {
  readonly #path: string;
  readonly #maxBytes: number;
  readonly #maxRecords: number;
  #queue: Promise<void> = Promise.resolve();

  constructor(path: string, options: { maxBytes?: number; maxRecords?: number } = {}) {
    this.#path = resolve(path);
    this.#maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
    this.#maxRecords = options.maxRecords ?? 10_000;
    if (!Number.isInteger(this.#maxBytes) || this.#maxBytes < 1024) throw new Error("maxBytes must be at least 1024");
    if (!Number.isInteger(this.#maxRecords) || this.#maxRecords < 1 || this.#maxRecords > 100_000) throw new Error("maxRecords must be between 1 and 100000");
  }

  async #exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.#queue;
    let release!: () => void;
    this.#queue = new Promise<void>((resolveQueue) => { release = resolveQueue; });
    await previous;
    try { return await operation(); } finally { release(); }
  }

  async #readAll(): Promise<ApprovalRecord[]> {
    try {
      const handle = await open(this.#path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const text = await handle.readFile("utf8");
        return text.split("\n").filter(Boolean).map((line) => JSON.parse(line) as ApprovalRecord);
      } finally { await handle.close(); }
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
  }

  async append(record: ApprovalRecord): Promise<void> {
    await this.#exclusive(async () => {
      await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
      const line = JSON.stringify(record) + "\n";
      let size = 0;
      try {
        const handle = await open(this.#path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
        try { size = (await handle.stat()).size; } finally { await handle.close(); }
      } catch (error) {
        if (!(typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")) throw error;
      }
      if (size + Buffer.byteLength(line) <= this.#maxBytes) {
        const handle = await open(this.#path, constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0), 0o600);
        try { await handle.writeFile(line, "utf8"); await handle.sync(); } finally { await handle.close(); }
        return;
      }
      const records = await this.#readAll();
      records.push(record);
      let retained = records.slice(-this.#maxRecords);
      while (retained.length > 1 && Buffer.byteLength(retained.map((item) => JSON.stringify(item)).join("\n") + "\n") > this.#maxBytes) retained = retained.slice(1);
      const temporary = this.#path + "." + randomUUID() + ".tmp";
      const handle = await open(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
      try { await handle.writeFile(retained.map((item) => JSON.stringify(item)).join("\n") + "\n", "utf8"); await handle.sync(); }
      finally { await handle.close(); }
      try { await rename(temporary, this.#path); }
      catch (error) { await unlink(temporary).catch(() => undefined); throw error; }
    });
  }

  async readRecent(limit = 100): Promise<ApprovalRecord[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("limit must be between 1 and 1000");
    return this.#exclusive(async () => (await this.#readAll()).slice(-limit).reverse());
  }

  async flush(): Promise<void> { await this.#queue; }
}
