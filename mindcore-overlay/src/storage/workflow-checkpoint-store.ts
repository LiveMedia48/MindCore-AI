import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { WorkflowCheckpoint, WorkflowCheckpointStore } from "../core/workflow-engine.js";

export class FileWorkflowCheckpointStore implements WorkflowCheckpointStore {
  readonly #directory: string;
  constructor(directory: string) { this.#directory = resolve(directory); }
  #file(runId: string): string {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(runId)) throw new Error("Invalid workflow run id");
    return join(this.#directory, `${runId}.json`);
  }
  async save(checkpoint: WorkflowCheckpoint): Promise<void> {
    const file = this.#file(checkpoint.runId);
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    const temporary = join(this.#directory, `${checkpoint.runId}.${randomUUID()}.tmp`);
    await writeFile(temporary, JSON.stringify(checkpoint, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    await rename(temporary, file);
  }
  async get(runId: string): Promise<WorkflowCheckpoint | undefined> {
    const file = this.#file(runId);
    try {
      const value: unknown = JSON.parse(await readFile(file, "utf8"));
      if (typeof value !== "object" || value === null || !("runId" in value) || !("workflowId" in value) || !("status" in value) || !("state" in value) || !("stepCount" in value)) throw new Error("Invalid workflow checkpoint file");
      const checkpoint = value as WorkflowCheckpoint;
      if (checkpoint.runId !== runId || !["running", "completed"].includes(checkpoint.status) || typeof checkpoint.state !== "object" || checkpoint.state === null || !Number.isInteger(checkpoint.stepCount)) throw new Error("Invalid workflow checkpoint data");
      return checkpoint;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  }
}
