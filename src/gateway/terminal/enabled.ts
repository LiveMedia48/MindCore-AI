// HTTP/CSP paths need the setting without loading the terminal launch policy.
import type { MindCoreConfig } from "../../config/types.mindcore.js";

export function isTerminalConfigEnabled(config: MindCoreConfig | undefined): boolean {
  return config?.gateway?.terminal?.enabled !== false;
}
