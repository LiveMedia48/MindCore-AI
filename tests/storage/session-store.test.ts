import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FileSessionStore } from "../../src/storage/session-store.js";

let directory = "";
afterEach(async () => { if (directory) await rm(directory, { recursive: true, force: true }); });

describe("FileSessionStore", () => {
  it("persists and reloads messages", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-session-"));
    const store = new FileSessionStore(directory);
    const message = { role: "user" as const, content: "hello" };
    await store.append("session-1", message);
    await expect(store.read("session-1")).resolves.toEqual([message]);
  });
  it("serializes concurrent appends without corrupting JSONL records", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-session-concurrent-"));
    const store = new FileSessionStore(directory);
    await Promise.all(Array.from({ length: 30 }, (_, index) => store.append("session-concurrent", { role: "user", content: "message-" + index })));
    const messages = await store.read("session-concurrent");
    expect(messages).toHaveLength(30);
    expect(messages.map((message) => message.content).sort()).toEqual(Array.from({ length: 30 }, (_, index) => "message-" + index).sort());
  });
  it("returns bounded recent history by message count and character budget", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-session-recent-"));
    const store = new FileSessionStore(directory);
    for (const content of ["first", "second", "third", "fourth"]) await store.append("session-recent", { role: "user", content });
    await expect(store.readRecent("session-recent", 2)).resolves.toEqual([
      { role: "user", content: "third" },
      { role: "user", content: "fourth" }
    ]);
    await store.append("session-recent", { role: "user", content: "a".repeat(150) });
    await store.append("session-recent", { role: "user", content: "b".repeat(150) });
    await expect(store.readRecent("session-recent", 10, 256)).resolves.toEqual([{ role: "user", content: "b".repeat(150) }]);
  });
  it("rejects path traversal session identifiers", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-session-"));
    const store = new FileSessionStore(directory);
    await expect(store.read("../outside")).rejects.toThrow(/Invalid session id/);
  });
});
