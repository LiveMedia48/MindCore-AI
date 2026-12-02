import { resolveGlobalMap } from "../../shared/global-singleton.js";
import {
  registerMindCoreStateDatabaseAsyncResource,
  registerMindCoreStatePathCacheInvalidation,
} from "../../state/mindcore-state-db-cache.js";
import type { MindCoreStateWorkerContext } from "../../state/mindcore-state-worker-context.types.js";
import type {
  ChannelIngressFailedHealth,
  ChannelIngressPressureSnapshot,
} from "./ingress-queue-read-contract.js";

type HealthCache = {
  path: string;
  failed?: ChannelIngressFailedHealth[];
  pressure?: ChannelIngressPressureSnapshot & { readAtMs: number };
};

const caches = resolveGlobalMap<string, HealthCache>(
  Symbol.for("mindcore.channelIngressHealth"),
  "close-and-restart",
);

registerMindCoreStateDatabaseAsyncResource({
  async close() {
    caches.clear();
  },
});

registerMindCoreStatePathCacheInvalidation(caches);

export function channelIngressHealthCache(context: MindCoreStateWorkerContext): HealthCache {
  const { coordinationKey, identity } = context.admission;
  let cache = caches.get(coordinationKey);
  if (!cache) {
    cache = { path: identity.canonicalPath };
    caches.set(coordinationKey, cache);
  }
  return cache;
}

/** A settling queue mutation retires even a snapshot whose read is still in flight. */
export function invalidateChannelIngressHealth(context: MindCoreStateWorkerContext): void {
  caches.delete(context.admission.coordinationKey);
}
