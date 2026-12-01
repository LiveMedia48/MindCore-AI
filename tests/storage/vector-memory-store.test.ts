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
