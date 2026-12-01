import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FileVectorMemoryStore } from "../../src/storage/vector-memory-store.js";
import type { EmbeddingAdapter } from "../../src/memory/embedding-adapter.js";

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });

function embedder(): EmbeddingAdapter {
  return {
    provider: "test",
    async embed(text) {
      const normalized = text.toLowerCase();
      if (normalized.includes("cat")) return [1, 0, 0];
      if (normalized.includes("dog")) return [0.8, 0.2, 0];
      return [0, 0, 1];
    }
  };
}

describe("FileVectorMemoryStore", () => {
  it("persists records and ranks semantic matches by cosine similarity", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-vector-"));
    directories.push(directory);
    const store = new FileVectorMemoryStore(join(directory, "vectors.json"), embedder());
    await store.add("A cat sleeps on the sofa");
    await store.add("A dog plays in the park");
    await store.add("A boat crosses the sea");
    const results = await store.search("cat", { topK: 2 });
    expect(results[0]?.content).toContain("cat");
    expect(results[0]?.score).toBeCloseTo(1);
    expect(await store.list()).toHaveLength(3);
  });

  it("serializes concurrent additions without losing records", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-vector-concurrent-"));
    directories.push(directory);
    const store = new FileVectorMemoryStore(join(directory, "vectors.json"), embedder());
    await Promise.all([store.add("cat memory one"), store.add("cat memory two"), store.add("cat memory three")]);
    expect((await store.list()).map((record) => record.content).sort()).toEqual(["cat memory one", "cat memory three", "cat memory two"]);
  });

  it("indexes long memory as chunks and forgets the whole chunk group", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-vector-chunks-"));
    directories.push(directory);
    const store = new FileVectorMemoryStore(join(directory, "vectors.json"), embedder());
    const source = Array.from({ length: 50 }, (_, index) => "cat memory sentence " + index + " includes useful semantic context.").join(" ");
    const records = await store.addChunks(source, { chunkSize: 300, overlap: 50, metadata: { origin: "test" } });
    expect(records.length).toBeGreaterThan(1);
    const parentId = records[0]?.metadata?.parentId;
    expect(typeof parentId).toBe("string");
    expect(records.every((record) => record.metadata?.parentId === parentId)).toBe(true);
    expect(records.every((record) => record.content.length <= 300)).toBe(true);
    expect(await store.list()).toHaveLength(records.length);
    await expect(store.forget(String(parentId))).resolves.toBe(true);
    expect(await store.list()).toEqual([]);
  });

  it("does not persist a partial chunk group when an embedding fails", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-vector-atomic-chunks-"));
    directories.push(directory);
    const failing: EmbeddingAdapter = {
      provider: "failing-test",
      embed: async (text) => {
        if (text.includes("Sentence 12")) throw new Error("embedding failed");
        return [1, 0, 0];
      }
    };
    const store = new FileVectorMemoryStore(join(directory, "vectors.json"), failing);
    const source = Array.from({ length: 40 }, (_, index) => "Sentence " + index + " contains enough information for chunk indexing.").join(" ");
    await expect(store.addChunks(source, { chunkSize: 300, overlap: 50 })).rejects.toThrow("embedding failed");
    expect(await store.list()).toEqual([]);
  });

  it("filters and purges expired semantic memories", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-vector-expiry-"));
    directories.push(directory);
    const store = new FileVectorMemoryStore(join(directory, "vectors.json"), embedder());
    await expect(store.add("already expired cat", {}, new Date(Date.now() - 1_000).toISOString())).rejects.toThrow(/future date/);
    await store.add("short lived cat memory", {}, new Date(Date.now() + 100).toISOString());
    expect(await store.list()).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 130));
    expect(await store.list()).toEqual([]);
    expect(await store.search("cat")).toEqual([]);
    expect(await store.purgeExpired()).toBe(1);
    expect(await store.purgeExpired()).toBe(0);
  });

  it("supports forgetting records and validates embedding dimensions", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mindcore-vector-"));
    directories.push(directory);
    const store = new FileVectorMemoryStore(join(directory, "vectors.json"), embedder());
    const record = await store.add("cat memory");
    await expect(store.forget(record.id)).resolves.toBe(true);
    await expect(store.forget(record.id)).resolves.toBe(false);
    await store.add("keep a cat memory for the dimension check");
    const mismatched: EmbeddingAdapter = { provider: "bad", embed: async () => [1, 2] };
    const other = new FileVectorMemoryStore(join(directory, "vectors.json"), mismatched);
    await expect(other.add("new memory")).rejects.toThrow(/dimension mismatch/);
  });
});
