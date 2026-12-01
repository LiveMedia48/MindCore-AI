import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export interface MemoryRecord { id: string; content: string; tags: string[]; createdAt: string; expiresAt?: string; }
export interface AddMemoryInput { content: string; tags?: string[]; expiresAt?: string; }

export class FileMemoryStore {
  readonly #directory: string;
  readonly #file: string;
  #queue: Promise<void> = Promise.resolve();
  constructor(directory: string) { this.#directory = resolve(directory); this.#file = join(this.#directory, "memories.json"); }
  async #read(): Promise<MemoryRecord[]> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.#file, "utf8"));
      if (!Array.isArray(parsed)) throw new Error("Memory store is corrupt");
      return parsed as MemoryRecord[];
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
  }
  async #write(records: MemoryRecord[]): Promise<void> {
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const temporary = join(this.#directory, `memories.${randomUUID()}.tmp`);
    await writeFile(temporary, JSON.stringify(records, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    await rename(temporary, this.#file);
  }
  async #exclusive<T>(operation: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.#queue;
    this.#queue = new Promise<void>((resolveQueue) => { release = resolveQueue; });
    await previous;
    try { return await operation(); } finally { release(); }
  }
  async add(input: AddMemoryInput): Promise<MemoryRecord> {
    if (!input.content.trim()) throw new Error("Memory content cannot be empty");
    if (input.expiresAt && Number.isNaN(Date.parse(input.expiresAt))) throw new Error("Invalid memory expiry date");
    return this.#exclusive(async () => {
      const record: MemoryRecord = { id: randomUUID(), content: input.content.trim(), tags: [...new Set(input.tags ?? [])], createdAt: new Date().toISOString(), ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}) };
      const records = (await this.#read()).filter((item) => !item.expiresAt || Date.parse(item.expiresAt) > Date.now());
      records.push(record); await this.#write(records); return record;
    });
  }
  async list(): Promise<MemoryRecord[]> {
    return this.#exclusive(async () => {
      const records = await this.#read();
      const active = records.filter((item) => !item.expiresAt || Date.parse(item.expiresAt) > Date.now());
      if (active.length !== records.length) await this.#write(active);
      return active;
    });
  }
  async search(query: string, limit = 10): Promise<MemoryRecord[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Memory search limit must be between 1 and 100");
    const terms = [...new Set(query.toLowerCase().split(/\s+/).map((term) => term.trim()).filter((term) => term.length >= 2))];
    if (!terms.length) return [];
    const records = await this.list();
    return records.map((record) => {
      const haystack = `${record.content} ${record.tags.join(" ")}`.toLowerCase();
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
      return { record, score };
    }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || b.record.createdAt.localeCompare(a.record.createdAt)).slice(0, limit).map((item) => item.record);
  }
  async forget(id: string): Promise<boolean> {
    return this.#exclusive(async () => {
      const records = await this.#read();
      const remaining = records.filter((record) => record.id !== id);
      if (remaining.length === records.length) return false;
      await this.#write(remaining); return true;
    });
  }
}
