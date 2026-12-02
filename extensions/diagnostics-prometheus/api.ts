export type {
  DiagnosticEventMetadata,
  DiagnosticEventPayload,
} from "mindcore/plugin-sdk/diagnostic-runtime";
export { isInternalDiagnosticEventMetadata } from "mindcore/plugin-sdk/diagnostic-runtime";
export {
  emptyPluginConfigSchema,
  type MindCorePluginApi,
  type MindCorePluginHttpRouteHandler,
  type MindCorePluginService,
  type MindCorePluginServiceContext,
} from "mindcore/plugin-sdk/plugin-entry";
export { redactSensitiveText } from "mindcore/plugin-sdk/security-runtime";

type PluginMetricsListener = Parameters<
  NonNullable<
    NonNullable<
      import("mindcore/plugin-sdk/plugin-entry").MindCorePluginServiceContext["internalDiagnostics"]
    >["onPluginMetrics"]
  >
>[0];
/** Host-admitted plugin metric family delivered through `internalDiagnostics.onPluginMetrics`. */
export type PluginMetricFamily = Parameters<PluginMetricsListener["record"]>[0];
