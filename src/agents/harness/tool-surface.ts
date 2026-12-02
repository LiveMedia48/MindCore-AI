/** Whether a plugin harness constructs MindCore tools inside its runtime. */
export function agentHarnessBuildsMindCoreTools(harnessId: string): boolean {
  return harnessId === "codex" || harnessId === "copilot";
}

export function agentHarnessExposesMindCoreTools(harnessId: string): boolean {
  return harnessId === "mindcore" || agentHarnessBuildsMindCoreTools(harnessId);
}
