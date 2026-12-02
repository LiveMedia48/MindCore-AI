export interface WorkflowContext { runId: string; signal?: AbortSignal; }
export interface WorkflowNodeResult { next?: string | null; patch?: Record<string, unknown>; output?: unknown; }
export interface WorkflowNode { id: string; requiresApproval?: boolean; run(state: Record<string, unknown>, context: WorkflowContext): Promise<WorkflowNodeResult>; }
export interface WorkflowDefinition { id: string; entry: string; nodes: WorkflowNode[]; }
export interface WorkflowCheckpoint { runId: string; workflowId: string; status: "running" | "completed"; nextNodeId: string | null; state: Record<string, unknown>; stepCount: number; output?: unknown; updatedAt: string; }
export interface WorkflowCheckpointStore { save(checkpoint: WorkflowCheckpoint): Promise<void>; get(runId: string): Promise<WorkflowCheckpoint | undefined>; }
export interface WorkflowRunOptions { runId: string; signal?: AbortSignal; maxSteps?: number; approveNode?: (node: WorkflowNode, state: Record<string, unknown>) => Promise<boolean>; onStep?: (nodeId: string, state: Record<string, unknown>) => void | Promise<void>; }

export class InMemoryWorkflowCheckpointStore implements WorkflowCheckpointStore {
  readonly #checkpoints = new Map<string, WorkflowCheckpoint>();
  async save(checkpoint: WorkflowCheckpoint): Promise<void> { this.#checkpoints.set(checkpoint.runId, structuredClone(checkpoint)); }
  async get(runId: string): Promise<WorkflowCheckpoint | undefined> { const item = this.#checkpoints.get(runId); return item ? structuredClone(item) : undefined; }
}

export class WorkflowApprovalDeniedError extends Error {
  constructor(nodeId: string) { super(`Workflow approval denied for node: ${nodeId}`); this.name = "WorkflowApprovalDeniedError"; }
}

export class WorkflowEngine {
  constructor(private readonly checkpoints: WorkflowCheckpointStore) {}
  async run(definition: WorkflowDefinition, initialState: Record<string, unknown>, options: WorkflowRunOptions): Promise<WorkflowCheckpoint> {
    this.#validate(definition);
    return this.#execute(definition, definition.entry, initialState, 0, options);
  }
  async resume(definition: WorkflowDefinition, runId: string, options: Omit<WorkflowRunOptions, "runId"> = {}): Promise<WorkflowCheckpoint> {
    this.#validate(definition);
    const checkpoint = await this.checkpoints.get(runId);
    if (!checkpoint || checkpoint.workflowId !== definition.id) throw new Error("Workflow checkpoint not found");
    if (checkpoint.status !== "running" || !checkpoint.nextNodeId) throw new Error("Workflow is not resumable");
    return this.#execute(definition, checkpoint.nextNodeId, checkpoint.state, checkpoint.stepCount, { ...options, runId });
  }
  #validate(definition: WorkflowDefinition): void {
    if (!/^[a-z][a-z0-9-]{1,63}$/.test(definition.id)) throw new Error("Invalid workflow id");
    const ids = new Set(definition.nodes.map((node) => node.id));
    if (ids.size !== definition.nodes.length) throw new Error("Duplicate workflow node id");
    if (!ids.has(definition.entry)) throw new Error("Workflow entry node does not exist");
    for (const node of definition.nodes) if (!/^[a-z][a-z0-9-]{1,63}$/.test(node.id)) throw new Error(`Invalid workflow node id: ${node.id}`);
  }
  async #execute(definition: WorkflowDefinition, start: string, initialState: Record<string, unknown>, initialSteps: number, options: WorkflowRunOptions): Promise<WorkflowCheckpoint> {
    const nodes = new Map(definition.nodes.map((node) => [node.id, node]));
    const maxSteps = options.maxSteps ?? 100;
    if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 10000) throw new Error("maxSteps must be between 1 and 10000");
    let state = { ...initialState };
    let current: string | null = start;
    let steps = initialSteps;
    let output: unknown;
    while (current) {
      if (options.signal?.aborted) throw options.signal.reason ?? new Error("Workflow aborted");
      if (steps >= maxSteps) throw new Error("Workflow exceeded maximum step count");
      const node = nodes.get(current);
      if (!node) throw new Error(`Workflow transition targets unknown node: ${current}`);
      if (node.requiresApproval && (!options.approveNode || !(await options.approveNode(node, state)))) throw new WorkflowApprovalDeniedError(node.id);
      if (options.signal?.aborted) throw options.signal.reason ?? new Error("Workflow aborted");
      const result = await node.run(state, { runId: options.runId, ...(options.signal ? { signal: options.signal } : {}) });
      state = { ...state, ...(result.patch ?? {}) };
      output = result.output;
      steps += 1;
      current = result.next ?? null;
      await options.onStep?.(node.id, state);
      await this.checkpoints.save({ runId: options.runId, workflowId: definition.id, status: current ? "running" : "completed", nextNodeId: current, state, stepCount: steps, ...(output !== undefined ? { output } : {}), updatedAt: new Date().toISOString() });
    }
    const final = await this.checkpoints.get(options.runId);
    if (!final) throw new Error("Workflow checkpoint could not be persisted");
    return final;
  }
}
