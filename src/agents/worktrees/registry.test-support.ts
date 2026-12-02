import { openMindCoreStateDatabase } from "../../state/mindcore-state-db.js";
import {
  findLiveRegistryWorktreeByOwnerInDatabase,
  getRegistryWorktreeInDatabase,
  listRegistryWorktreesInDatabase,
  worktreeReadOperations,
} from "./registry-read.kernel.js";
import type { ManagedWorktreeOwnerKind, ManagedWorktreeRecord } from "./types.js";

export function getRegistryWorktree(
  env: NodeJS.ProcessEnv,
  id: string,
): ManagedWorktreeRecord | undefined {
  return getRegistryWorktreeInDatabase(openMindCoreStateDatabase({ env }).db, id);
}

export function findLiveRegistryWorktreeByOwner(
  env: NodeJS.ProcessEnv,
  ownerKind: ManagedWorktreeOwnerKind,
  ownerId: string,
): ManagedWorktreeRecord | undefined {
  return findLiveRegistryWorktreeByOwnerInDatabase(
    openMindCoreStateDatabase({ env }).db,
    ownerKind,
    ownerId,
  );
}

export function findLiveRegistryWorktreeByPath(
  env: NodeJS.ProcessEnv,
  worktreePath: string,
): ManagedWorktreeRecord | undefined {
  return worktreeReadOperations["worktrees.findLiveByPath"](
    { path: worktreePath },
    openMindCoreStateDatabase({ env }).db,
  ).value;
}

export function listRegistryWorktrees(env: NodeJS.ProcessEnv): ManagedWorktreeRecord[] {
  return listRegistryWorktreesInDatabase(openMindCoreStateDatabase({ env }).db);
}
