import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FileMemoryStore } from "../../src/storage/memory-store.js";

let directory = "";
afterEach(async () => { if (directory) await rm(directory, { recursive: true, force: true }); });

describe("FileMemoryStore", () => {
  it("persists, searches, and forgets a memory", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-memory-"));
    const store = new FileMemoryStore(directory);
    const record = await store.add({ content: "The user prefers concise project instructions", tags: ["preferences"] });
    expect(await store.search("concise")).toHaveLength(1);
    expect(await store.forget(record.id)).toBe(true);
    expect(await store.list()).toHaveLength(0);
  });
  it("rejects empty memory content", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-memory-"));
    const store = new FileMemoryStore(directory);
    await expect(store.add({ content: "   " })).rejects.toThrow(/cannot be empty/);
  });
});
