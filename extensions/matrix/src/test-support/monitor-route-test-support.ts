// Matrix plugin module implements monitor route test support behavior.
export {
  registerSessionBindingAdapter,
  testing,
} from "mindcore/plugin-sdk/session-binding-runtime";
export { resolveAgentRoute } from "mindcore/plugin-sdk/routing";
export {
  createTestRegistry,
  setActivePluginRegistry,
} from "mindcore/plugin-sdk/plugin-test-runtime";
export type { MindCoreConfig } from "mindcore/plugin-sdk/config-contracts";
