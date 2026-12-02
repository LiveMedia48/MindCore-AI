import { createPluginRuntimeProcessEntrypoint } from "mindcore/plugin-sdk/process-runtime";

export const documentExtractorWorkerEntrypoint = createPluginRuntimeProcessEntrypoint(
  "documentExtractor",
  import.meta.url,
);
