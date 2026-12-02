import type { MindCorePluginApi } from "./plugin-api.types.js";
import type { MindCorePluginConfigSchema } from "./plugin-config-schema.types.js";
import type { PluginKind } from "./plugin-kind.types.js";
import type {
  MindCorePluginReloadRegistration,
  MindCorePluginSecurityAuditCollector,
} from "./plugin-registration.types.js";
import type { MindCorePluginNodeHostCommand } from "./types.node-host.js";

/** Module-level plugin definition loaded from a native plugin entry file. */
export type MindCorePluginDefinition = {
  id?: string;
  name?: string;
  description?: string;
  version?: string;
  /**
   * @deprecated Declare exclusive plugin kind in `mindcore.plugin.json` via
   * manifest `kind`. Runtime-exported `kind` is kept as a compatibility
   * fallback for older plugins and may require loading plugin runtime on
   * metadata-only command paths.
   */
  kind?: PluginKind | PluginKind[];
  configSchema?: MindCorePluginConfigSchema;
  reload?: MindCorePluginReloadRegistration;
  nodeHostCommands?: MindCorePluginNodeHostCommand[];
  securityAuditCollectors?: MindCorePluginSecurityAuditCollector[];
  register?: (api: MindCorePluginApi) => void;
};

export type MindCorePluginModule = MindCorePluginDefinition | ((api: MindCorePluginApi) => void);
