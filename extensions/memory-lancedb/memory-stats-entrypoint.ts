import { createPluginRuntimeProcessEntrypoint } from "mindcore/plugin-sdk/process-runtime";

export const memoryStatsRuntimeEntrypoint = createPluginRuntimeProcessEntrypoint(
  "memoryStatsRuntime",
  import.meta.url,
);
