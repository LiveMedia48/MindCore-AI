import { describe, expect, it } from "vitest";
import { InMemoryWorkflowCheckpointStore, WorkflowApprovalDeniedError, WorkflowEngine } from "../../src/core/workflow-engine.js";
import type { WorkflowDefinition } from "../../src/core/workflow-engine.js";

describe("WorkflowEngine", () => {
  it("runs nodes and persists completed state", async () => {
    const store = new InMemoryWorkflowCheckpointStore();
    const engine = new WorkflowEngine(store);
    const result = await engine.run({ id: "hello-flow", entry: "first", nodes: [
      { id: "first", run: async () => ({ next: "second", patch: { count: 1 } }) },
      { id: "second", run: async (state) => ({ patch: { count: Number(state.count) + 1 }, output: "done" }) }
    ] }, {}, { runId: "run-1" });
    expect(result.status).toBe("completed");
    expect(result.state.count).toBe(2);
    expect(result.output).toBe("done");
  });
  it("resumes from the last durable checkpoint", async () => {
    const store = new InMemoryWorkflowCheckpointStore();
    const engine = new WorkflowEngine(store);
    const definition: WorkflowDefinition = { id: "resume-flow", entry: "one", nodes: [
      { id: "one", run: async () => ({ next: "two", patch: { first: true } }) },
      { id: "two", run: async () => ({ patch: { second: true } }) }
    ] };
    await expect(engine.run(definition, {}, { runId: "resume-1", maxSteps: 1 })).rejects.toThrow(/maximum step/);
    const resumed = await engine.resume(definition, "resume-1");
    expect(resumed.status).toBe("completed");
    expect(resumed.state).toMatchObject({ first: true, second: true });
  });
  it("blocks approval-required nodes unless approved", async () => {
    const engine = new WorkflowEngine(new InMemoryWorkflowCheckpointStore());
    const definition = { id: "approval-flow", entry: "danger", nodes: [{ id: "danger", requiresApproval: true, run: async () => ({}) }] };
    await expect(engine.run(definition, {}, { runId: "approval-1" })).rejects.toBeInstanceOf(WorkflowApprovalDeniedError);
  });
});
