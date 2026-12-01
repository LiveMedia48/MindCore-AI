import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FileWorkflowCheckpointStore } from "../../src/storage/workflow-checkpoint-store.js";

let directory = "";
afterEach(async () => { if (directory) await rm(directory, { recursive: true, force: true }); });

describe("FileWorkflowCheckpointStore", () => {
  it("persists and reloads workflow checkpoints", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-workflow-"));
    const store = new FileWorkflowCheckpointStore(directory);
    const checkpoint = { runId: "run-1", workflowId: "flow-1", status: "running" as const, nextNodeId: "next", state: { count: 2 }, stepCount: 1, updatedAt: new Date().toISOString() };
    await store.save(checkpoint);
    await expect(store.get("run-1")).resolves.toEqual(checkpoint);
  });
  it("rejects unsafe run identifiers", async () => {
    directory = await mkdtemp(join(tmpdir(), "mindcore-workflow-"));
    const store = new FileWorkflowCheckpointStore(directory);
    await expect(store.get("../outside")).rejects.toThrow(/Invalid workflow run id/);
  });
});
