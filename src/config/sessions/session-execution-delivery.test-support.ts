import type {
  AgentDatabaseExecutionScope,
  MindCoreAgentDatabaseExecution,
} from "../../state/mindcore-agent-execution-contract.js";

type ExecutionModule = typeof import("../../state/mindcore-agent-execution.js");

/** Keep native execution real while each fixture owns its delivery hooks. */
export function decorateSessionExecutionCaptures(
  actual: ExecutionModule,
  decorateWorker: (worker: AgentDatabaseExecutionScope) => AgentDatabaseExecutionScope,
  release?: (owner: MindCoreAgentDatabaseExecution) => Promise<void>,
): Pick<
  ExecutionModule,
  "captureMindCoreAgentDatabaseExecution" | "captureMindCoreAgentDatabaseExecutionAsync"
> {
  const decorate = <Execution extends MindCoreAgentDatabaseExecution>(
    owner: Execution,
  ): Execution => ({
    ...owner,
    get fileIdentity() {
      return owner.fileIdentity;
    },
    runExisting: (source, operation, options) =>
      owner.runExisting(source, (worker) => operation(decorateWorker(worker)), options),
    ...(release ? { release: () => release(owner) } : {}),
  });
  return {
    captureMindCoreAgentDatabaseExecution: (
      ...args: Parameters<typeof actual.captureMindCoreAgentDatabaseExecution>
    ) => decorate(actual.captureMindCoreAgentDatabaseExecution(...args)),
    captureMindCoreAgentDatabaseExecutionAsync: async (
      ...args: Parameters<typeof actual.captureMindCoreAgentDatabaseExecutionAsync>
    ) => decorate(await actual.captureMindCoreAgentDatabaseExecutionAsync(...args)),
  };
}
