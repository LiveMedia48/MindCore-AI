import { isIrohEndpointKey } from "../../../packages/mindcore-id-protocol/src/index.js";
import type { MindCoreIdAuthority } from "./authority.js";
import {
  clawOriginOfRecord,
  setMindCoreIdClawOriginResolver,
  setMindCoreIdLinkOriginResolver,
} from "./claw-origin.js";
import { setMindCoreIdOwnerAccountResolver } from "./owner-account.js";
import type { PublishOutcome } from "./publisher.js";
import type { MindCoreIdStatus } from "./service-status.js";
import {
  setMindCoreIdTunnelPrincipalLookup,
  setMindCoreIdMemberAccountLookup,
  setMindCoreIdNodeDescriptionLookup,
  setMindCoreIdTunnelActivityRecorder,
  setMindCoreIdTunnelPrincipalResolver,
} from "./tunnel-principal.js";

const LINK_REFUSALS = new Set(["binding_superseded", "keys_missing", "key_mismatch"]);

/** Publishes local device authority independently of relay or Discovery availability. */
export function createTunnelPrincipalPublisher(params: {
  authority: () => Promise<MindCoreIdAuthority>;
  current: () => MindCoreIdAuthority | undefined;
  enabled: () => boolean;
  /** The service's current status; links need remote access on. */
  status: () => MindCoreIdStatus;
  warn: (message: string) => void;
}) {
  // Known from Discovery or the key file: stays until a publication succeeds again.
  let linkRefused = false;
  const serving = () => {
    const status = params.status();
    return (
      !linkRefused &&
      status.state === "on" &&
      status.tunnel.state !== "stopped" &&
      status.tunnel.state !== "unavailable"
    );
  };
  return {
    /**
     * Records a publication outcome for the link origin and returns it. A superseded binding or
     * a refused Gateway key withholds the claw origin until a later publication succeeds; other
     * failures leave the last known state.
     */
    observePublication(outcome: PublishOutcome): PublishOutcome {
      if (outcome.state === "published") {
        linkRefused = false;
      } else if (outcome.state === "failed" && LINK_REFUSALS.has(outcome.code)) {
        linkRefused = true;
      }
      return outcome;
    },
    publish(): void {
      if (!params.enabled()) {
        return;
      }
      setMindCoreIdMemberAccountLookup(
        (accountId) =>
          params.enabled() &&
          Object.hasOwn(params.current()?.current()?.authority?.members ?? {}, accountId),
      );
      setMindCoreIdTunnelPrincipalResolver(async (peerKey) => {
        const owner = await params.authority();
        if (!params.enabled()) {
          return undefined;
        }
        const principal = await owner.resolvePeer(peerKey);
        if (principal) {
          void owner
            .recordSeen(peerKey)
            .catch((error: unknown) =>
              params.warn(`mindcore-id: could not record device activity: ${String(error)}`),
            );
        }
        return principal;
      });
      setMindCoreIdTunnelPrincipalLookup(
        (peerKey) => (params.enabled() ? params.current()?.currentPeer(peerKey) : undefined),
        async () => {
          if (params.enabled()) {
            await params.authority();
          }
        },
      );
      setMindCoreIdNodeDescriptionLookup((peerKey) =>
        params.enabled() && isIrohEndpointKey(peerKey)
          ? params.current()?.current()?.authority?.nodes[peerKey]?.description
          : undefined,
      );
      setMindCoreIdTunnelActivityRecorder((peerKey) => {
        if (params.enabled()) {
          void params
            .current()
            ?.recordSeen(peerKey)
            .catch((error: unknown) =>
              params.warn(`mindcore-id: could not record device activity: ${String(error)}`),
            );
        }
      });
      setMindCoreIdClawOriginResolver(() =>
        params.enabled() ? clawOriginOfRecord(params.current()?.current()) : undefined,
      );
      // Links need Discovery to hold the current binding: until then the loader still resolves
      // the claw's name to its previous endpoint, or to nothing.
      setMindCoreIdLinkOriginResolver(() => {
        const record = params.current()?.current();
        return params.enabled() &&
          serving() &&
          record?.binding &&
          record.discovery.published_binding_seq >= record.binding.body.binding_seq
          ? clawOriginOfRecord(record)
          : undefined;
      });
      setMindCoreIdOwnerAccountResolver(() =>
        params.enabled()
          ? (params.current()?.current()?.discovery.owner_account_id ?? undefined)
          : undefined,
      );
    },
    stop(): void {
      setMindCoreIdMemberAccountLookup(undefined);
      setMindCoreIdNodeDescriptionLookup(undefined);
      setMindCoreIdTunnelActivityRecorder(undefined);
      setMindCoreIdTunnelPrincipalResolver(undefined);
      setMindCoreIdTunnelPrincipalLookup(undefined);
      setMindCoreIdClawOriginResolver(undefined);
      setMindCoreIdLinkOriginResolver(undefined);
      setMindCoreIdOwnerAccountResolver(undefined);
    },
  };
}
