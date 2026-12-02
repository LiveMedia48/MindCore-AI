import { executeExistingMindCoreStateRead } from "../state/mindcore-state-db-readonly.js";
import type { MindCoreStateDatabaseOptions } from "../state/mindcore-state-db.js";
import type { MindCoreStateReadOptions } from "../state/mindcore-state-read.types.js";
import type { TemplateInventory } from "./inventory-read.kernel.js";

export async function readTemplateInventory(
  options: MindCoreStateDatabaseOptions = {},
  readOptions?: MindCoreStateReadOptions,
): Promise<TemplateInventory> {
  const reply = await executeExistingMindCoreStateRead(
    options,
    { type: "templates.inventory" },
    readOptions,
  );
  if (!reply) {
    return { installs: [], packages: [], workspaceFiles: [], mcpServers: [], cronJobs: [] };
  }
  return reply.inventory;
}
