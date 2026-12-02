import type {
  createMindCoreCodingTools,
  createMindCoreCodingToolsAsync,
} from "mindcore/plugin-sdk/agent-harness";
import type {
  AgentHarnessAttemptParamsV2,
  AnyAgentTool,
} from "mindcore/plugin-sdk/agent-harness-runtime";
import { expectTypeOf } from "vitest";

// Retains synchronous harness factories from v2026.9.8 with awaited replacements.
type Host = AgentHarnessAttemptParamsV2["hostCapabilities"];
type SyncHostFactory = NonNullable<Host["createToolSurface"]>;
type AsyncHostFactory = NonNullable<Host["createToolSurfaceAsync"]>;
type PublicOptions = NonNullable<Parameters<typeof createMindCoreCodingTools>[0]>;
type ReleasedHostFactory = (
  options: Omit<PublicOptions, "operationalRunInstance">,
  bindingOptions?: Readonly<{ cwd?: string }>,
) => AnyAgentTool[];
expectTypeOf<SyncHostFactory>().toExtend<ReleasedHostFactory>();
expectTypeOf<ReleasedHostFactory>().toExtend<SyncHostFactory>();
expectTypeOf<Parameters<AsyncHostFactory>>().toEqualTypeOf<Parameters<SyncHostFactory>>();
expectTypeOf<ReturnType<AsyncHostFactory>>().toEqualTypeOf<Promise<AnyAgentTool[]>>();
expectTypeOf<ReturnType<typeof createMindCoreCodingTools>>().toEqualTypeOf<AnyAgentTool[]>();
expectTypeOf<Parameters<typeof createMindCoreCodingToolsAsync>>().toEqualTypeOf<
  Parameters<typeof createMindCoreCodingTools>
>();
expectTypeOf<ReturnType<typeof createMindCoreCodingToolsAsync>>().toEqualTypeOf<
  Promise<AnyAgentTool[]>
>();
