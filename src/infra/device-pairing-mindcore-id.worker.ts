// The pairing transaction owns both the per-listing receipt and the node-role grant.
import { createHash } from "node:crypto";
import { readConfigMachineStateRowInDatabase } from "../state/config-machine-state-row.js";
import { writeConfigMachineStateInDatabase } from "../state/config-machine-state-write.js";
import { approveDevicePairingInWorker } from "./device-pairing-approval.kernel.js";
import { removePairedDeviceRoleInWorker } from "./device-pairing-core.kernel.js";
import type {
  ApproveDevicePairingResult,
  DevicePairingAccessMetadata,
} from "./device-pairing-core.types.js";
import { resolveMemberOperatorGrantChange } from "./device-pairing-identity.js";
import {
  loadDevicePairingStateForMutation,
  resolveRequestedDeviceRoles,
} from "./device-pairing-state.kernel.js";
import { persistDevicePairingStoreState } from "./device-pairing-store.js";
import { createDeviceAuthToken } from "./device-pairing-token-utils.js";
import type { MindCoreIdNodePairingProvenance } from "./device-pairing.types.js";
import type { EngineConnection } from "./sql-connection.js";

type NodeListing = Pick<MindCoreIdNodePairingProvenance, "peerKey" | "authority">;

// One receipt per owner-approved listing: removal and re-approval list W under a new seq, while
// re-approving a still-listed W keeps its seq. Peer-only receipts from unreleased builds are not read.
const receiptKey = ({ peerKey, authority }: NodeListing) =>
  `devicePairing.mindcoreIdNode.${peerKey}.${createHash("sha256")
    .update(JSON.stringify([authority.clawId, authority.rootPub, authority.listedSeq]))
    .digest("hex")}`;

/** A node grant under this listing consumes its automatic pairing, even when approved manually. */
export function consumeMindCoreIdNodePairingInWorker(
  db: EngineConnection,
  listing: NodeListing,
): boolean {
  const key = receiptKey(listing);
  if (readConfigMachineStateRowInDatabase(db, key)) {
    return false;
  }
  writeConfigMachineStateInDatabase(db, key, true);
  return true;
}

type MindCoreIdNodePairingInput = {
  requestId: string;
  peerKey: string;
  authority: MindCoreIdNodePairingProvenance["authority"];
  deviceId: string;
  publicKey: string;
  commands: string[];
  caps: string[];
  permissions?: Record<string, boolean>;
  displayName: string;
  accessMetadata?: DevicePairingAccessMetadata;
  nowMs: number;
};

/** Consume this listing's automatic approval and install its bounded surface in one transaction. */
export function approveMindCoreIdNodeInWorker(
  db: EngineConnection,
  input: MindCoreIdNodePairingInput,
): ApproveDevicePairingResult {
  const state = loadDevicePairingStateForMutation(input.nowMs);
  const pending = state.pendingById[input.requestId];
  // Never consume a pending operator request, repair, or previously granted role.
  if (
    !pending ||
    pending.deviceId !== input.deviceId ||
    pending.publicKey !== input.publicKey ||
    pending.clientMode !== "node" ||
    pending.isRepair ||
    state.pairedByDeviceId[pending.deviceId] ||
    pending.scopes?.length ||
    resolveRequestedDeviceRoles(pending).some((role) => role !== "node") ||
    pending.role !== "node"
  ) {
    return null;
  }
  const claimed = consumeMindCoreIdNodePairingInWorker(db, input);
  if (!claimed) {
    return null;
  }
  const result = approveDevicePairingInWorker(
    input.requestId,
    {
      approvedVia: "mindcore-id-node",
      accessMetadata: input.accessMetadata,
    },
    input.nowMs,
  );
  if (result?.status !== "approved") {
    throw new Error("Node pairing approval changed inside its transaction");
  }
  result.device.tokens!.node!.approval = {
    approvedVia: "mindcore-id-node",
    peerKey: input.peerKey,
    authority: input.authority,
  };
  result.device.nodeSurface = {
    displayName: input.displayName,
    commands: input.commands,
    caps: input.caps,
    ...(input.permissions ? { permissions: input.permissions } : {}),
    createdAtMs: input.nowMs,
    approvedAtMs: input.nowMs,
  };
  const approvedState = loadDevicePairingStateForMutation(input.nowMs);
  approvedState.pairedByDeviceId[input.deviceId] = result.device;
  persistDevicePairingStoreState(approvedState, undefined, "paired");
  // The receipt survives manual removal under this listing; token provenance identifies live grants.
  return result;
}

/** Remove every peer-bound node role, including manual re-pairings; suppression receipts stay. */
export function removeMindCoreIdNodePairingsInWorker(input: {
  peerKeys: readonly string[];
  sources?: readonly MindCoreIdNodePairingProvenance[];
  nowMs: number;
}): string[] {
  const peers = new Set(input.peerKeys);
  const removed: string[] = [];
  const state = loadDevicePairingStateForMutation(input.nowMs);
  for (const device of Object.values(state.pairedByDeviceId)) {
    const provenance = device.tokens?.node?.approval;
    if (
      !provenance ||
      !peers.has(provenance.peerKey) ||
      (input.sources &&
        !input.sources.some(
          (source) =>
            source.peerKey === provenance.peerKey &&
            source.authority.clawId === provenance.authority.clawId &&
            source.authority.rootPub === provenance.authority.rootPub &&
            source.authority.listedSeq === provenance.authority.listedSeq,
        ))
    ) {
      continue;
    }
    if (
      removePairedDeviceRoleInWorker({
        deviceId: device.deviceId,
        role: "node",
        nowMs: input.nowMs,
      })
    ) {
      removed.push(device.deviceId);
    }
  }
  return removed;
}

/**
 * Sets an MindCore ID member device's operator grant to exactly its role's scopes. An active
 * token is replaced; a revoked one keeps its revocation, so the member lane still reissues it.
 */
export function setMindCoreIdMemberOperatorGrantInWorker(input: {
  deviceId: string;
  publicKey: string;
  scopes: string[];
  nowMs: number;
}): boolean {
  const state = loadDevicePairingStateForMutation(input.nowMs);
  const device = state.pairedByDeviceId[input.deviceId];
  const token = device?.tokens?.operator;
  const change = resolveMemberOperatorGrantChange(device, input.publicKey, input.scopes);
  if (!device || !token || !change) {
    return false;
  }
  state.pairedByDeviceId[input.deviceId] = {
    ...device,
    scopes: change.approvedScopes,
    approvedScopes: change.approvedScopes,
    tokens: {
      ...device.tokens,
      operator:
        token.revokedAtMs === undefined
          ? createDeviceAuthToken({
              role: "operator",
              scopes: change.tokenScopes,
              existing: token,
              preserveExistingIssuer: true,
              now: input.nowMs,
              rotatedAtMs: input.nowMs,
            })
          : { ...token, scopes: change.tokenScopes },
    },
  };
  persistDevicePairingStoreState(state, undefined, "paired");
  return true;
}
