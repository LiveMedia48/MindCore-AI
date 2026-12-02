import { createPluginRuntimeProcessEntrypoint } from "mindcore/plugin-sdk/process-runtime";

export const codexStdioWorkerEntrypoint = createPluginRuntimeProcessEntrypoint(
  "codexStdio",
  import.meta.url,
);
