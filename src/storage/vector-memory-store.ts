import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type { EmbeddingAdapter } from "../memory/embedding-adapter.js";
import { chunkText } from "../memory/chunker.js";

export interface VectorMemoryRecord {
  id: string;
  content: string;
  embedding: number[];
  createdAt: string;
  expiresAt?: string;
  metadata?: Record<string, unknown>;
}

export interface VectorMemorySearchOptions { topK?: number; minScore?: number; }
export interface VectorMemoryChunkOptions { chunkSize?: number; overlap?: number; metadata?: Record<string, unknown>; expiresAt?: string; }

function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length !== right.length || !left.length) throw new Error("Embedding dimensions do not match");
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index]!;
    const b = right[index]!;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (!leftNorm || !rightNorm) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

export class FileVectorMemoryStore {
  readonly #file: string;
  readonly #embeddings: EmbeddingAdapter;
  #queue: Promise<void> = Promise.resolve();

  constructor(filePath: string, embeddings: EmbeddingAdapter) {
    this.#file = resolve(filePath);
    this.#embeddings = embeddings;
  }

  async add(content: string, metadata?: Record<string, unknown>, expiresAt?: string): Promise<VectorMemoryRecord> {
    if (!content.trim()) throw new Error("Memory content cannot be empty");
    if (expiresAt !== undefined && (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now())) throw new Error("expiresAt must be a valid future date");
    const normalizedContent = content.trim();
    const embedding = await this.#embeddings.embed(normalizedContent);
    return this.#exclusive(async () => {
      const records = (await this.#read()).filter((record) => !this.#isExpired(record));
      if (records.length && records[0]!.embedding.length !== embedding.length) throw new Error("Embedding dimension mismatch with existing memories");
      const record: VectorMemoryRecord = { id: randomUUID(), content: normalizedContent, embedding, createdAt: new Date().toISOString(), ...(expiresAt ? { expiresAt } : {}), ...(metadata ? { metadata } : {}) };
      records.push(record);
      await this.#save(records);
      return record;
    });
  }

  async addChunks(content: string, options: VectorMemoryChunkOptions = {}): Promise<VectorMemoryRecord[]> {
    const chunks = chunkText(content, options.chunkSize, options.overlap);
    if (!chunks.length) throw new Error("Memory content cannot be empty");
    if (options.expiresAt !== undefined && (!Number.isFinite(Date.parse(options.expiresAt)) || Date.parse(options.expiresAt) <= Date.now())) throw new Error("expiresAt must be a valid future date");
    const embeddings = await Promise.all(chunks.map((chunk) => this.#embeddings.embed(chunk.content)));
    const dimension = embeddings[0]?.length ?? 0;
    if (!dimension || embeddings.some((embedding) => embedding.length !== dimension)) throw new Error("Chunk embedding dimensions do not match");
    const parentId = randomUUID();
    return this.#exclusive(async () => {
      const existing = (await this.#read()).filter((record) => !this.#isExpired(record));
      if (existing.length && existing[0]!.embedding.length !== dimension) throw new Error("Embedding dimension mismatch with existing memories");
      const createdAt = new Date().toISOString();
      const records = chunks.map((chunk, index): VectorMemoryRecord => ({
        id: randomUUID(),
        content: chunk.content,
        embedding: embeddings[index]!,
        createdAt,
        ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}),
        metadata: { ...(options.metadata ?? {}), parentId, chunkIndex: chunk.index, chunkCount: chunks.length }
      }));
      await this.#save([...existing, ...records]);
      return records;
    });
  }

  async list(): Promise<VectorMemoryRecord[]> { return (await this.#read()).filter((record) => !this.#isExpired(record)); }

  async search(query: string, options: VectorMemorySearchOptions = {}): Promise<Array<VectorMemoryRecord & { score: number }>> {
    if (!query.trim()) return [];
    const topK = options.topK ?? 5;
    const minScore = options.minScore ?? -1;
    if (!Number.isInteger(topK) || topK < 1 || topK > 100) throw new Error("topK must be between 1 and 100");
    if (!Number.isFinite(minScore) || minScore < -1 || minScore > 1) throw new Error("minScore must be between -1 and 1");
    const queryEmbedding = await this.#embeddings.embed(query);
    const records = await this.#read();
    const scored = records.filter((record) => !this.#isExpired(record)).map((record) => ({ ...record, score: cosineSimilarity(queryEmbedding, record.embedding) }));
    return scored.filter((record) => record.score >= minScore).sort((a, b) => b.score - a.score).slice(0, topK);
  }

  async purgeExpired(): Promise<number> {
    return this.#exclusive(async () => {
      const records = await this.#read();
      const remaining = records.filter((record) => !this.#isExpired(record));
      const removed = records.length - remaining.length;
      if (removed) await this.#save(remaining);
      return removed;
    });
  }

  async forget(id: string): Promise<boolean> {
    return this.#exclusive(async () => {
      const records = await this.#read();
      const remaining = records.filter((record) => record.id !== id && record.metadata?.parentId !== id);
      if (remaining.length === records.length) return false;
      await this.#save(remaining);
      return true;
    });
  }

  #isExpired(record: VectorMemoryRecord, now = Date.now()): boolean {
    return record.expiresAt !== undefined && Date.parse(record.expiresAt) <= now;
  }

  async #exclusive<T>(operation: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.#queue;
    this.#queue = new Promise<void>((resolveQueue) => { release = resolveQueue; });
    await previous;
    try { return await operation(); } finally { release(); }
  }

  async #read(): Promise<VectorMemoryRecord[]> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.#file, "utf8"));
      if (!Array.isArray(parsed)) throw new Error("Vector memory store must contain an array");
      return parsed.map((value) => {
        if (!value || typeof value !== "object") throw new Error("Invalid vector memory record");
        const record = value as Partial<VectorMemoryRecord>;
        if (typeof record.id !== "string" || typeof record.content !== "string" || typeof record.createdAt !== "string" ||
            (record.expiresAt !== undefined && (typeof record.expiresAt !== "string" || !Number.isFinite(Date.parse(record.expiresAt)))) ||
            !Array.isArray(record.embedding) || !record.embedding.length ||
            record.embedding.some((item) => typeof item !== "number" || !Number.isFinite(item))) {
          throw new Error("Invalid vector memory record");
        }
        return record as VectorMemoryRecord;
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
  }

  async #save(records: VectorMemoryRecord[]): Promise<void> {
    await mkdir(dirname(this.#file), { recursive: true, mode: 0o700 });
    const temporary = `${this.#file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(records, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
      await rename(temporary, this.#file);
    } catch (error) {
      const { unlink } = await import("node:fs/promises");
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
}
