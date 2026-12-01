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
  it("rejects path traversal session identifiers", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-session-"));
    const store = new FileSessionStore(directory);
    await expect(store.read("../outside")).rejects.toThrow(/Invalid session id/);
  });
});
